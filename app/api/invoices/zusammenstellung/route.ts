import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { ergaenzeRechnungskopf } from '@/lib/rechnung-kopf-server'
import { erwarteteProjektnummer, SperreFehler } from '@/lib/cad/projektnummer-sperre'
import { zusammenstellungFuerRechnung, anlageDaten, feldmassAnlageDaten, feldmassAnlageFuerRechnung } from '@/lib/aufmass-anlage-server'

// ============================================================
// SCAFFOLD OS – Zusammenstellung zum Aufmaß als Anlage einer Rechnung (nur Admin/Disposition)
//
// GET ?invoice_id=…            → PDF (Querformat) der Zusammenstellung zum festgehaltenen Stand dieser Rechnung
// GET ?invoice_id=…&pruefen=1  → JSON { success, vorhanden, lfdNr, stichtag, seiten } ohne PDF
// GET ?invoice_id=…&daten=1    → JSON { success, vorhanden, aufmass, stichtag, kopf, feldmass? } – der Browser zeichnet die Anlage(n) selbst hinter die Rechnung
// Rechnungen aus einem Zwischenaufmaß nach Feldmaß haben statt der Zusammenstellung die Feldmaß-Anlage (PDF/pruefen liefern dann diese).
// 404 mit Klartext, wenn die Rechnung nicht aus dem Aufmaß stammt.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const q = new URL(req.url).searchParams
    const id = q.get('invoice_id') || ''
    if (!UUID.test(id)) return NextResponse.json({ success: false, error: 'invoice_id erforderlich' }, { status: 400 })
    const r = await fetch(`${url}/rest/v1/invoices?id=eq.${id}&select=id,invoice_number,invoice_date,project_id,customer_id`, { headers })
    if (!r.ok) throw new Error(await r.text())
    const inv = ((await r.json()) as { id: string; invoice_number: string; invoice_date: string | null; project_id: string | null; customer_id: string | null; projektnummer?: string | null }[])[0]
    if (!inv) return NextResponse.json({ success: false, error: 'Rechnung nicht gefunden.' }, { status: 404 })
    try { inv.projektnummer = await erwarteteProjektnummer(inv.project_id) }
    catch (e) { if (e instanceof SperreFehler) return NextResponse.json({ success: false, error: e.message }, { status: e.status }); throw e }
    Object.assign(inv, (await ergaenzeRechnungskopf([inv]))[0])
    if (q.get('daten') === '1') {
      const d = await anlageDaten({ url, headers }, inv)
      const f = await feldmassAnlageDaten({ url, headers }, inv)
      const feldmass = f ? { z: f.z, liste: f.liste, kopf: f.kopf } : undefined
      return NextResponse.json(d ? { success: true, vorhanden: true, aufmass: d.stand.aufmass, stichtag: d.anlage.abrechnung.stichtag, lfdNr: d.anlage.lfdNr, kopf: d.kopf, feldmass } : { success: true, vorhanden: false, feldmass })
    }
    const anlage = await zusammenstellungFuerRechnung({ url, headers }, inv)
    if (!anlage) {
      // Rechnung nach Feldmaß (Zwischenaufmaß mit Feldern): stattdessen die Feldmaß-Anlage zeigen
      const feld = await feldmassAnlageFuerRechnung({ url, headers }, inv)
      if (feld) {
        if (q.get('pruefen') === '1') return NextResponse.json({ success: true, vorhanden: true, lfdNr: feld.nr, stichtag: feld.stichtag, seiten: feld.seiten })
        return new NextResponse(Buffer.from(feld.pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="Feldmass_${inv.invoice_number}.pdf"` } })
      }
    }
    if (q.get('pruefen') === '1') return NextResponse.json({ success: true, vorhanden: !!anlage, lfdNr: anlage?.lfdNr ?? null, stichtag: anlage?.stichtag ?? null, seiten: anlage?.seiten ?? 0 })
    if (!anlage) return NextResponse.json({ success: false, error: 'Zu dieser Rechnung gibt es keine Zusammenstellung: Sie wurde nicht aus der Massenermittlung angelegt oder der Abrechnungsstand ist nicht festgehalten.' }, { status: 404 })
    return new NextResponse(Buffer.from(anlage.pdf), {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="Zusammenstellung_${inv.invoice_number}.pdf"` },
    })
  } catch (err) {
    return serverErrorResponse(err, 'invoices/zusammenstellung/GET')
  }
}
