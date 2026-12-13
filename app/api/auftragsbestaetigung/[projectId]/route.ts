import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { baueRechnungsPositionen, eingabeAusProjektData, summeNetto } from '@/lib/schlussrechnung'
import { bezahltAnteil, berechneForderung } from '@/lib/forderung'
import { abArt, vorlageFuer, waehleArt } from '@/lib/belegvorlage-maker'
import type { AbDaten } from '@/lib/ab-pdf'
import { setzeAbRuecklauf, type AbStand } from '@/lib/ab-ruecklauf'
import { bedingungenDerFirma, bedingungKurz, waehleBedingung } from '@/lib/zahlungsbedingungen'

// ============================================================
// SCAFFOLD OS – Auftragsbestätigung (Admin + Disposition)
//
// GET  → Daten der Auftragsbestätigung (Kunde, Nummern, Positionen aus dem Angebot, Rechnungen des Auftrags, Vorlage).
//        Das PDF entsteht im Browser (lib/ab-pdf.ts), damit Logo, Farbe, Kopf und Fußzeile aus dem Dokumenten-Maker gelten.
// POST → merkt sich, dass die Auftragsbestätigung erstellt wurde (projects.data.abErstelltAm);
//        mit { ruecklauf: 'erstellt' | 'versendet' | 'unterschrieben' } trägt es den Rücklauf ein (projects.data.abRuecklauf, lib/ab-ruecklauf.ts)
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SINGLETON = '00000000-0000-0000-0000-000000000001'
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const runde = (n: number) => Math.round(n * 100) / 100
const hole = async (pfad: string): Promise<any[]> => { const r = await fetch(`${url}/rest/v1/${pfad}`, { headers, cache: 'no-store' }); if (!r.ok) throw new Error(await r.text()); return r.json() }

export async function GET(_req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  try {
    const { projectId } = await params
    if (!UUID.test(projectId)) return fehler('Projekt ungültig.')
    const projekt = (await hole(`projects?id=eq.${projectId}&select=*`))[0]
    if (!projekt) return fehler('Projekt nicht gefunden.', 404)
    const data = projekt.data ?? {}
    if (data.angebotsStatus !== 'angenommen') return fehler('Die Auftragsbestätigung gibt es erst, wenn das Angebot angenommen ist.')
    const abNummer = String(data.auftragsbestaetigungNr || '').trim()
    if (!abNummer) return fehler('Für diesen Auftrag ist noch keine Nummer der Auftragsbestätigung vergeben (Nummernkreise in den Einstellungen prüfen).')

    const [firmaZeilen, kundeZeilen, rechnungen] = await Promise.all([
      hole(`company_settings?id=eq.${SINGLETON}&select=*`),
      projekt.customer_id ? hole(`customers?id=eq.${projekt.customer_id}&select=*`) : Promise.resolve([]),
      hole(`invoices?project_id=eq.${projectId}&status=neq.storniert&select=id,reference_invoice_number,invoice_number,invoice_date,net_amount,tax_amount,gross_amount,paid_amount,status,invoice_type&order=invoice_date.asc`).catch(() => []),
    ])
    const firma = firmaZeilen[0] ?? {}
    const kunde = kundeZeilen[0] ?? null

    const positionen = baueRechnungsPositionen({ eingabe: eingabeAusProjektData(data, Number(firma.calc_crane_day) || 0), basis: 'angebot' })
      .map((p) => ({ beschreibung: p.bezeichnung, menge: Number(p.menge) || 0, einheit: p.einheit, einzelpreisEur: Number(p.einzelpreis) || 0, gesamtpreisEur: runde((Number(p.menge) || 0) * (Number(p.einzelpreis) || 0)) }))
    if (!positionen.length) return fehler('Zu diesem Auftrag ist kein Angebot mit Positionen gespeichert.')
    const nettoEur = summeNetto(positionen.map((p) => ({ bezeichnung: p.beschreibung, menge: p.menge, einheit: p.einheit, einzelpreis: p.einzelpreisEur })))
    // Offener Betrag je Rechnung zentral (inkl. verrechneter Gutschriften), keine eigene „brutto − bezahlt“-Formel
    const forderung = berechneForderung(rechnungen)
    const ustSatz = 19
    const ustEur = runde(nettoEur * ustSatz / 100)
    const bestellnummer = String(projekt.bestellnummer ?? '').trim() || null
    const bedingung = waehleBedingung(bedingungenDerFirma(firma), kunde?.zahlungsbedingung_id)

    const daten: AbDaten = {
      abNummer, bestellnummer,
      kundenNr: kunde?.kundennummer ?? null,
      objekt: [projekt.name, projekt.adresse].filter(Boolean).join(', ') || null,
      datum: new Date().toISOString().slice(0, 10),
      kundenname: kunde?.name || String(data.step1?.kunde || data.auftraggeber || '').trim() || 'Kunde',
      ansprechpartner: kunde?.contact_person ?? null,
      anrede: kunde?.anrede ?? null,
      kundentyp: kunde?.kundentyp ?? null,
      kundenadresse: [kunde?.street, [kunde?.zip, kunde?.city].filter(Boolean).join(' ')].filter(Boolean),
      positionen, nettoEur, ustSatz, ustEur, bruttoEur: runde(nettoEur + ustEur),
      zahlungsziel: bedingung ? bedingungKurz(bedingung) : null,
      rechnungen: rechnungen.filter((r) => r.invoice_type !== 'gutschrift').map((r) => {
        const brutto = Number(r.gross_amount) || 0, bezahlt = runde(bezahltAnteil(r))
        return { nummer: r.invoice_number, datum: r.invoice_date, netto: Number(r.net_amount) || 0, ust: Number(r.tax_amount) || 0, brutto, bezahlt, offen: forderung.je.get(String(r.id ?? r.invoice_number ?? '')) ?? 0 }
      }),
      firma,
      vorlage: vorlageFuer(waehleArt(abArt(bestellnummer), firma), firma),
    }
    return NextResponse.json({ success: true, daten }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'auftragsbestaetigung GET') }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  try {
    const { projectId } = await params
    if (!UUID.test(projectId)) return fehler('Projekt ungültig.')
    const projekt = (await hole(`projects?id=eq.${projectId}&select=data`))[0]
    if (!projekt) return fehler('Projekt nicht gefunden.', 404)
    const body = await req.json().catch(() => ({})) as { ruecklauf?: unknown }
    const jetzt = new Date().toISOString()
    let neu: Record<string, unknown>
    if (body.ruecklauf === undefined) neu = { ...(projekt.data ?? {}), abErstelltAm: jetzt }
    else {
      const e = setzeAbRuecklauf(projekt.data, String(body.ruecklauf) as AbStand, jetzt)
      if ('fehler' in e) return fehler(e.fehler)
      neu = { ...(projekt.data ?? {}), abRuecklauf: e.abRuecklauf }
    }
    const r = await fetch(`${url}/rest/v1/projects?id=eq.${projectId}`, { method: 'PATCH', headers, body: JSON.stringify({ data: neu }) })
    if (!r.ok) throw new Error(await r.text())
    return NextResponse.json({ success: true, abRuecklauf: neu.abRuecklauf ?? null })
  } catch (err) { return serverErrorResponse(err, 'auftragsbestaetigung POST') }
}
