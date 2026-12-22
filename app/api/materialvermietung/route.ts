import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { POST as rechnungAnlegen } from '@/app/api/invoices/route'
import { naechsteNummerServer } from '@/lib/nummernkreise-server'
import { faelligAm } from '@/lib/materialverkauf'
import { abrechnungsvorschau, naechsterBeginn, pruefeZeitraum, pruefeZuruecknehmen } from '@/lib/miet-abrechnung'
import { PHASEN, MAX_FOTOS, MAX_FOTO_BYTES, abschlussFehlt, bereinigePruefung, neuePruefung, bildArt, fotoPfadOk, type MietPruefungen, type PruefPhase } from '@/lib/miet-pruefung'
import { bereinigePositionen, centZuEuro, mietendeAusWochen, mietTage, pruefeVermietung, vermietungSummen, STATUS_LABEL, type VermietungStatus } from '@/lib/materialvermietung'

// ============================================================
// SCAFFOLD OS – Materialvermietung (Bundle 1: Datenmodell, Liste, Entwurf)
// GET    ?id=…                → eine Vermietung
// GET    ?kunde=…             → Liste je Kunde (neueste zuerst)
// POST   { aktion: 'speichern', id?, customer_id?, customer_name, …, positions }
// POST   { aktion: 'verwerfen', id }   (nur Entwürfe)
// GET    ?abrechnungen=<id>   → bisherige Mietrechnungen (Zeitraum, Rechnung)
// POST   { aktion: 'abrechnen', id, von, bis }   → Mietrechnung für den Zeitraum (Bis-Datum frei wählbar)
// POST   { aktion: 'pruefung_speichern', id, phase: 'uebergabe'|'rueckgabe', datum, zeilen, bemerkung, geprueft_von, abschliessen? }
// POST   { aktion: 'foto_hochladen', id, phase, name, daten }   /   { aktion: 'foto_loeschen', id, phase, pfad }
// POST   { aktion: 'zuruecknehmen', id, abrechnung_id }   → letzten Zeitraum wieder freigeben (nur wenn die Rechnung storniert ist)
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATUM = /^\d{4}-\d{2}-\d{2}$/
// alle Spalten (select=*): so läuft die Liste auch, bevor die SQL-Phase 231 (Beginn offen) ausgeführt ist
const SPALTEN = '*'
const fehler = (m: string, status = 400, extra: object = {}) => NextResponse.json({ success: false, error: m, ...extra }, { status })
const tabelleFehlt = (t: string) => /material_rentals|material_rental_abrechnungen|materialvermietung|PGRST205|42P01|does not exist|schema cache/i.test(t)
const MIGRATION_ABR = 'Die Datenbank-Erweiterung für die Mietrechnungen fehlt noch (supabase/phase-165-vermietung-abrechnung.sql im Supabase SQL-Editor ausführen).'
const MIGRATION = 'Die Datenbank-Erweiterung für die Materialvermietung fehlt noch (supabase/phase-164-materialvermietung.sql im Supabase SQL-Editor ausführen).'

const MIGRATION_PRUEFUNG = 'Die Datenbank-Erweiterung für Übergabe- und Rückgabeprüfung fehlt noch (supabase/phase-233-vermietung-pruefung.sql im Supabase SQL-Editor ausführen).'
const alsFehler = (err: unknown) => {
  const t = err instanceof Error ? err.message : String(err)
  if (/pruefung/.test(t) && /PGRST204|42703|does not exist|schema cache|Could not find/i.test(t)) return fehler(MIGRATION_PRUEFUNG, 503)
  if (/material_rental_abrechnungen/.test(t) && /PGRST205|42P01|does not exist|schema cache/i.test(t)) return fehler(MIGRATION_ABR, 503)
  if (tabelleFehlt(t)) return fehler(MIGRATION, 503)
  return null
}

const ABR_SPALTEN = 'id,created_at,rental_id,von,bis,wochen,netto,invoice_id,invoice_number'
async function abrechnungen(rentalId: string) {
  const r = await fetch(`${url}/rest/v1/material_rental_abrechnungen?rental_id=eq.${rentalId}&select=${ABR_SPALTEN}&order=bis.asc`, { headers, cache: 'no-store' })
  if (!r.ok) throw Object.assign(new Error(await r.text()), { roh: true })
  return (await r.json()) as { id: string; von: string; bis: string; wochen: number; netto: number; invoice_id: string | null; invoice_number: string | null }[]
}

async function lade(id: string) {
  const r = await fetch(`${url}/rest/v1/material_rentals?id=eq.${id}&select=${SPALTEN}`, { headers, cache: 'no-store' })
  if (!r.ok) throw Object.assign(new Error(await r.text()), { roh: true })
  return (await r.json())[0] ?? null
}

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const abrId = req.nextUrl.searchParams.get('abrechnungen')
    if (abrId) {
      if (!UUID.test(abrId)) return fehler('Vermietung ungültig.')
      return NextResponse.json({ success: true, abrechnungen: await abrechnungen(abrId) }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const id = req.nextUrl.searchParams.get('id')
    if (id) {
      if (!UUID.test(id)) return fehler('Vermietung ungültig.')
      const v = await lade(id)
      return v ? NextResponse.json({ success: true, vermietung: v, status_label: STATUS_LABEL }) : fehler('Vermietung nicht gefunden.', 404)
    }
    const kunde = req.nextUrl.searchParams.get('kunde')
    if (kunde && !UUID.test(kunde)) return fehler('Kunde ungültig.')
    const filter = kunde ? `&customer_id=eq.${kunde}` : ''
    const res = await fetch(`${url}/rest/v1/material_rentals?select=${SPALTEN}${filter}&order=created_at.desc&limit=200`, { headers })
    if (!res.ok) throw Object.assign(new Error(await res.text()), { roh: true })
    return NextResponse.json({ success: true, vermietungen: await res.json(), status_label: STATUS_LABEL }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return alsFehler(err) ?? serverErrorResponse(err, 'materialvermietung GET') }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = await req.json()
    const aktion = String(body?.aktion || '')
    if (aktion === 'speichern') {
      const positions = bereinigePositionen(body.positions)
      const taxRate = body.tax_rate === undefined ? 19 : Number(body.tax_rate)
      const lagerort = body.lagerort_id ? String(body.lagerort_id) : null
      const kunde = String(body.customer_name ?? '').trim().slice(0, 200)
      // Mietbeginn offen: nur die Wochen sind bekannt. Gespeichert wird heute als Platzhalter (für die Preisberechnung), gekennzeichnet über beginn_offen.
      const beginnOffen = body.beginn_offen === true
      const wochen = beginnOffen ? Number(body.mietdauer_wochen) : null
      const heuteIso = new Date().toISOString().slice(0, 10)
      const beginn = beginnOffen ? heuteIso : body.mietbeginn ? String(body.mietbeginn) : heuteIso
      const ende = beginnOffen ? mietendeAusWochen(beginn, wochen as number) : body.mietende_vorgesehen ? String(body.mietende_vorgesehen) : null
      const f = pruefeVermietung({ customer_name: kunde, mietbeginn: beginn, mietende_vorgesehen: ende, tax_rate: taxRate, positions }, false)
      if (lagerort && !UUID.test(lagerort)) f.push('Lagerort ungültig.')
      if (body.customer_id && !UUID.test(String(body.customer_id))) f.push('Kunde ungültig.')
      if (!DATUM.test(beginn)) f.push('Mietbeginn ungültig.')
      if (beginnOffen && (!Number.isInteger(wochen) || (wochen as number) < 1 || (wochen as number) > 520)) f.push('Bitte die Mietdauer in ganzen Wochen (1 bis 520) eintragen.')
      const ziel = body.zahlungsziel_tage === undefined ? 14 : Number(body.zahlungsziel_tage)
      if (!Number.isInteger(ziel) || ziel < 0 || ziel > 120) f.push('Das Zahlungsziel muss zwischen 0 und 120 Tagen liegen.')
      if (f.length) return fehler(f[0], 400, { fehler: f })
      const s = vermietungSummen(positions, mietTage(beginn, ende), taxRate)
      const werte = {
        customer_id: body.customer_id || null, customer_name: kunde, customer_address: String(body.customer_address ?? '').trim().slice(0, 400) || null,
        ansprechpartner: String(body.ansprechpartner ?? '').trim().slice(0, 120) || null,
        mietbeginn: beginn, mietende_vorgesehen: ende, lagerort_id: lagerort,
        uebergabe: body.uebergabe === 'lieferung' ? 'lieferung' : 'abholung', zahlungsziel_tage: ziel, bemerkung: String(body.bemerkung ?? '').trim().slice(0, 500) || null,
        tax_rate: taxRate, positions, netto_vorschau: centZuEuro(s.nettoCent),
        // Die neuen Spalten nur senden, wenn nötig – so läuft normales Speichern auch vor der SQL-Phase 231
        ...(beginnOffen ? { beginn_offen: true, mietdauer_wochen: wochen } : body.beginn_offen === false ? { beginn_offen: false, mietdauer_wochen: null } : {}),
      }
      if (body.id) {
        if (!UUID.test(String(body.id))) return fehler('Vermietung ungültig.')
        const vorher = await lade(String(body.id))
        if (!vorher) return fehler('Vermietung nicht gefunden.', 404)
        if ((vorher.status as VermietungStatus) !== 'entwurf') return fehler('Diese Vermietung ist kein Entwurf mehr und kann (in diesem Bundle) nicht geändert werden.', 409)
        const res = await fetch(`${url}/rest/v1/material_rentals?id=eq.${body.id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(werte) })
        if (!res.ok) throw Object.assign(new Error(await res.text()), { roh: true })
        return NextResponse.json({ success: true, vermietung: (await res.json())[0] })
      }
      const res = await fetch(`${url}/rest/v1/material_rentals`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ ...werte, created_by: r.userId }) })
      if (!res.ok) throw Object.assign(new Error(await res.text()), { roh: true })
      return NextResponse.json({ success: true, vermietung: (await res.json())[0] })
    }
    if (aktion === 'pruefung_speichern' || aktion === 'foto_hochladen' || aktion === 'foto_loeschen') {
      const id = String(body.id || '')
      const phase = String(body.phase || '') as PruefPhase
      if (!UUID.test(id)) return fehler('Vermietung ungültig.')
      if (!(PHASEN as readonly string[]).includes(phase)) return fehler('Phase ungültig (Übergabe oder Rückgabe).')
      const v = await lade(id)
      if (!v) return fehler('Vermietung nicht gefunden.', 404)
      const heuteIso = new Date().toISOString().slice(0, 10)
      const positions = bereinigePositionen(v.positions)
      const alle = ((v.pruefung && typeof v.pruefung === 'object' ? v.pruefung : {}) as MietPruefungen)
      const bisher = alle[phase]
      const speichere = async (neu: MietPruefungen, extra: object = {}) => {
        const res = await fetch(`${url}/rest/v1/material_rentals?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ pruefung: neu, ...extra }) })
        if (!res.ok) throw Object.assign(new Error(await res.text()), { roh: true })
        return (await res.json())[0]
      }
      if (aktion === 'pruefung_speichern') {
        const b = bereinigePruefung(body, positions, bisher, heuteIso)
        if (!b.ok) return fehler(b.fehler, 400)
        const abschliessen = body.abschliessen === true
        if (abschliessen) {
          const f = abschlussFehlt(b.pruefung)
          if (f.length) return fehler(`Zum Abschließen fehlt noch: ${f.join(', ')}.`, 422, { fehler: f })
          b.pruefung.abgeschlossen = true
        }
        // Rückgabe abgeschlossen: das Material ist zurück. Der Status wechselt nur aus Entwurf, Angeboten oder Aktiv; Abgerechnetes bleibt abgerechnet.
        const statusNeu = abschliessen && phase === 'rueckgabe' && ['entwurf', 'angeboten', 'aktiv'].includes(String(v.status))
        const neu = await speichere({ ...alle, [phase]: b.pruefung }, statusNeu ? { status: 'zurueckgegeben', zurueckgegeben_am: new Date().toISOString() } : {})
        return NextResponse.json({ success: true, vermietung: neu })
      }
      if (aktion === 'foto_hochladen') {
        const aktuell = bisher ?? neuePruefung(positions, heuteIso)
        if (aktuell.fotos.length >= MAX_FOTOS) return fehler(`Es sind höchstens ${MAX_FOTOS} Fotos je ${phase === 'uebergabe' ? 'Übergabe' : 'Rückgabe'} möglich.`, 422)
        const b64 = typeof body.daten === 'string' ? body.daten.replace(/^data:[^,]*,/, '') : ''
        const bytes = b64 ? new Uint8Array(Buffer.from(b64, 'base64')) : new Uint8Array(0)
        if (bytes.length === 0) return fehler('Die Datei ist leer.')
        if (bytes.length > MAX_FOTO_BYTES) return fehler(`Das Foto ist zu groß (höchstens ${(MAX_FOTO_BYTES / 1_000_000).toLocaleString('de-DE')} MB).`, 413)
        const art = bildArt(bytes)
        if (!art) return fehler('Bitte ein Foto als JPEG, PNG oder WebP hochladen.', 415)
        const pfad = `vermietung/${id}/${phase}-${Date.now()}.${art}`
        const up = await fetch(`${url}/storage/v1/object/project-media/${pfad}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': art === 'png' ? 'image/png' : art === 'webp' ? 'image/webp' : 'image/jpeg', 'x-upsert': 'false' }, body: Buffer.from(bytes) })
        if (!up.ok) throw new Error(await up.text())
        const foto = { pfad, name: String(body.name || 'Foto').replace(/[^\wäöüÄÖÜß .-]/g, '').slice(0, 80) || 'Foto', am: new Date().toISOString() }
        try {
          const neu = await speichere({ ...alle, [phase]: { ...aktuell, fotos: [...aktuell.fotos, foto] } })
          return NextResponse.json({ success: true, vermietung: neu, foto })
        } catch (e) {
          await fetch(`${url}/storage/v1/object/project-media/${pfad}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } }).catch(() => {})
          throw e
        }
      }
      // foto_loeschen
      const pfad = body.pfad
      if (!fotoPfadOk(pfad, id)) return fehler('Foto ungültig.')
      if (!bisher || !bisher.fotos.some((f) => f.pfad === pfad)) return fehler('Das Foto gehört nicht zu dieser Prüfung.', 404)
      const neu = await speichere({ ...alle, [phase]: { ...bisher, fotos: bisher.fotos.filter((f) => f.pfad !== pfad) } })
      await fetch(`${url}/storage/v1/object/project-media/${pfad}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } }).catch(() => {})
      return NextResponse.json({ success: true, vermietung: neu })
    }
    // Auftragsbestätigung: vergibt die Nummer aus dem Nummernkreis einmalig je Vermietung und liefert sie zurück
    if (aktion === 'ab_nummer') {
      const id = String(body.id || '')
      if (!UUID.test(id)) return fehler('Vermietung ungültig.')
      const v = await lade(id)
      if (!v) return fehler('Vermietung nicht gefunden.', 404)
      if (v.ab_nummer) return NextResponse.json({ success: true, ab_nummer: String(v.ab_nummer) })
      const nr = await naechsteNummerServer('order_confirm')
      if (!nr) return fehler('Für die Auftragsbestätigung ist keine Nummer vergeben. Bitte den Nummernkreis für Auftragsbestätigungen in den Einstellungen prüfen.', 422)
      const res = await fetch(`${url}/rest/v1/material_rentals?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ ab_nummer: nr }) })
      if (!res.ok) {
        const t = await res.text()
        if (/ab_nummer/.test(t) && /PGRST204|42703|does not exist|schema cache|Could not find/i.test(t)) return fehler('Die Auftragsbestätigung braucht noch eine Datenbank-Erweiterung (supabase/phase-236-vermietung-ab-nummer.sql im Supabase SQL-Editor ausführen).', 503)
        throw Object.assign(new Error(t), { roh: true })
      }
      return (await res.json()).length ? NextResponse.json({ success: true, ab_nummer: nr }) : fehler('Die Nummer konnte nicht gespeichert werden.', 409)
    }
    if (aktion === 'verwerfen') {
      const id = String(body.id || '')
      if (!UUID.test(id)) return fehler('Vermietung ungültig.')
      const vorher = await lade(id)
      if (!vorher) return fehler('Vermietung nicht gefunden.', 404)
      if ((vorher.status as VermietungStatus) !== 'entwurf') return fehler('Nur Entwürfe können verworfen werden.', 409)
      const res = await fetch(`${url}/rest/v1/material_rentals?id=eq.${id}`, { method: 'DELETE', headers })
      if (!res.ok) throw Object.assign(new Error(await res.text()), { roh: true })
      return NextResponse.json({ success: true })
    }
    if (aktion === 'abrechnen') {
      const id = String(body.id || '')
      if (!UUID.test(id)) return fehler('Vermietung ungültig.')
      const v = await lade(id)
      if (!v) return fehler('Vermietung nicht gefunden.', 404)
      if ((v.status as VermietungStatus) === 'abgerechnet') return fehler('Diese Vermietung ist schon abgerechnet.', 409)
      if (v.beginn_offen) return fehler('Der Mietbeginn ist noch offen. Bitte zuerst im Entwurf den Mietbeginn eintragen und speichern.', 422)
      if (!v.customer_id) return fehler('Die Vermietung hat keinen Kunden aus der Kundenakte – bitte aus der Kundenakte heraus anlegen.', 422)
      const bisheri = await abrechnungen(id)
      const letztesBis = bisheri.length ? bisheri[bisheri.length - 1].bis : null
      const von = body.von ? String(body.von) : naechsterBeginn(v.mietbeginn, letztesBis)
      const bis = String(body.bis || '')
      const f = pruefeZeitraum(von, bis, v.mietbeginn, letztesBis)
      if (f.length) return fehler(f[0], 400, { fehler: f })
      const positions = bereinigePositionen(v.positions)
      const vor = abrechnungsvorschau(positions, von, bis, bisheri.length === 0)
      if (vor.zeilen.length === 0 || vor.nettoCent <= 0) return fehler('Für diesen Zeitraum gibt es nichts abzurechnen.', 422)
      const heute = new Date().toISOString().slice(0, 10)
      const rechnungBody = {
        customer_id: v.customer_id, customer_name: v.customer_name, customer_address: v.customer_address ?? undefined,
        positions: vor.zeilen.map((z) => ({ bezeichnung: z.bezeichnung, menge: z.menge, einheit: z.einheit, einzelpreis: z.einzelpreis })),
        tax_rate: Number(v.tax_rate), invoice_date: heute, due_date: faelligAm(heute, Number(v.zahlungsziel_tage)), leistungsdatum: bis, leistung_von: von,
        notes: `Abschlag Miete ${v.nummer}, Zeitraum ${von.split('-').reverse().join('.')} – ${bis.split('-').reverse().join('.')}${v.bemerkung ? ` – ${v.bemerkung}` : ''}`,
        invoice_type: 'standard', grundstuecksbezug: false, steuerfall: 'regel',
      }
      const rq = new NextRequest(new URL('/api/invoices', req.url), {
        method: 'POST', body: JSON.stringify(rechnungBody),
        headers: { 'content-type': 'application/json', 'idempotency-key': `mietabrechnung-${v.id}-${von}-${bis}`, cookie: req.headers.get('cookie') ?? '' },
      })
      let rechnung: { success?: boolean; error?: string; invoice?: { id: string; invoice_number: string; gross_amount?: number } } = {}
      let st = 500
      try { const res = await rechnungAnlegen(rq); st = res.status; rechnung = await res.json() } catch { rechnung = {} }
      if (!rechnung.success || !rechnung.invoice?.id) return fehler(rechnung.error || 'Die Rechnung konnte nicht erstellt werden.', st >= 400 && st < 600 ? st : 500)
      const ins = await fetch(`${url}/rest/v1/material_rental_abrechnungen`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ rental_id: v.id, von, bis, wochen: vor.wochen, netto: vor.nettoCent / 100, invoice_id: rechnung.invoice.id, invoice_number: rechnung.invoice.invoice_number, created_by: r.userId }) })
      if (!ins.ok) return NextResponse.json({ success: true, rechnung: rechnung.invoice, warnung: `Rechnung ${rechnung.invoice.invoice_number} ist erstellt, der Zeitraum konnte aber nicht vermerkt werden: ${(await ins.text()).slice(0, 200)}` })
      // Ab der ersten Rechnung ist die Vermietung kein Entwurf mehr (Positionen und Preise bleiben unverändert)
      if ((v.status as VermietungStatus) === 'entwurf') await fetch(`${url}/rest/v1/material_rentals?id=eq.${v.id}`, { method: 'PATCH', headers, body: JSON.stringify({ status: 'aktiv', aktiviert_am: new Date().toISOString() }) }).catch(() => null)
      return NextResponse.json({ success: true, rechnung: rechnung.invoice, abrechnungen: await abrechnungen(id) })
    }
    if (aktion === 'zuruecknehmen') {
      const id = String(body.id || '')
      const abrId = String(body.abrechnung_id || '')
      if (!UUID.test(id) || !UUID.test(abrId)) return fehler('Angaben ungültig.')
      const v = await lade(id)
      if (!v) return fehler('Vermietung nicht gefunden.', 404)
      const liste = await abrechnungen(id)
      const ziel = liste.find((a: { id: string }) => a.id === abrId)
      let rechnungStatus = ''
      if (ziel?.invoice_id && UUID.test(String(ziel.invoice_id))) {
        const rs = await fetch(`${url}/rest/v1/invoices?id=eq.${ziel.invoice_id}&select=status`, { headers, cache: 'no-store' })
        if (!rs.ok) throw Object.assign(new Error(await rs.text()), { roh: true })
        const zeilen = await rs.json()
        rechnungStatus = Array.isArray(zeilen) && zeilen[0] ? String(zeilen[0].status || 'offen') : ''
      }
      const p = pruefeZuruecknehmen(liste, abrId, rechnungStatus)
      if (!p.ok) return fehler(p.fehler, 409)
      const del = await fetch(`${url}/rest/v1/material_rental_abrechnungen?id=eq.${abrId}`, { method: 'DELETE', headers })
      if (!del.ok) throw Object.assign(new Error(await del.text()), { roh: true })
      return NextResponse.json({ success: true, abrechnungen: await abrechnungen(id) })
    }
    return fehler('Aktion unbekannt.')
  } catch (err) { return alsFehler(err) ?? serverErrorResponse(err, 'materialvermietung POST') }
}
