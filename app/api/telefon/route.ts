import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { sbHeaders, sbUrl } from '@/lib/anfragen-server'
import { pruefeAnruf } from '@/lib/telefon-anruf'
import { leseRegeln, pruefeRegeln } from '@/lib/telefon-regeln'
import { firmenName, TELEFON_MIGRATION, telefonTabelleFehlt, verarbeiteAnruf } from '@/lib/telefon-server'

// ============================================================
// SCAFFOLD OS – Reiter „Telefon“ (Admin und Disposition)
// GET                                        → Anrufe, Einstellung, Personenliste
// POST  { aktion:'testanruf', … }            → Testanruf verarbeiten (nur Admin)
// POST  { aktion:'einstellung', rueckruf_an } → wer die Rückrufe bekommt (nur Admin)
// POST  { aktion:'regeln', regeln }          → Gesprächsregeln speichern (nur Admin)
// PATCH { id, status:'offen'|'erledigt' }    → Anruf und seine Rückrufaufgabe abhaken bzw. öffnen
// ============================================================

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const rest = (p: string) => `${sbUrl()}/rest/v1/${p}`
const fehler = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status })
const REGELN_MIGRATION = 'Die Datenbank-Erweiterung für die Gesprächsregeln fehlt noch (SQL phase-241-telefon-regeln.sql im Supabase SQL-Editor ausführen).'
const ab = (err: unknown) => (telefonTabelleFehlt(String((err as Error)?.message)) ? fehler(TELEFON_MIGRATION, 503) : serverErrorResponse(err, 'telefon'))
async function lies(p: string) {
  const r = await fetch(rest(p), { headers: sbHeaders(), cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function GET() {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const anrufe = await lies('telefon_anrufe?select=*,customers(name),projects(name,adresse)&order=begonnen_am.desc&limit=300')
    const einstellung = (await lies('telefon_einstellungen?select=*'))[0]
    const personen = (await lies('profiles?role=in.(admin,disponent)&select=id,full_name,email&order=full_name.asc')) as { id: string; full_name: string | null; email: string | null }[]
    return NextResponse.json({
      success: true, anrufe, rueckruf_an: einstellung?.rueckruf_an ?? '', admin: rolle.role === 'admin', regeln: leseRegeln(einstellung?.regeln), firma: await firmenName(),
      personen: personen.map((p) => ({ id: p.id, name: p.full_name?.trim() || p.email || 'Ohne Namen' })),
    })
  } catch (err) { return ab(err) }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  if (rolle.role !== 'admin') return fehler('Nur Admin.', 403)
  try {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
    if (b?.aktion === 'einstellung') {
      const an = String(b.rueckruf_an ?? '')
      if (an && !UUID.test(an)) return fehler('Ungültige Person.')
      const r = await fetch(rest('telefon_einstellungen?on_conflict=id'), { method: 'POST', headers: { ...sbHeaders(), Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ id: true, rueckruf_an: an || null, updated_at: new Date().toISOString() }) })
      if (!r.ok) throw new Error(await r.text())
      return NextResponse.json({ success: true })
    }
    if (b?.aktion === 'regeln') {
      const p = pruefeRegeln(b.regeln)
      if ('fehler' in p) return fehler(p.fehler)
      const r = await fetch(rest('telefon_einstellungen?on_conflict=id'), { method: 'POST', headers: { ...sbHeaders(), Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ id: true, regeln: p.wert, updated_at: new Date().toISOString() }) })
      if (!r.ok) {
        const t = await r.text()
        if (/regeln/.test(t) && /(column|schema cache|PGRST204|42703)/i.test(t)) return fehler(REGELN_MIGRATION, 503)
        throw new Error(t)
      }
      return NextResponse.json({ success: true })
    }
    if (b?.aktion === 'testanruf') {
      const p = pruefeAnruf({ ...b, extern_id: `test-${crypto.randomUUID()}` }, new Date().toISOString())
      if ('fehler' in p) return fehler(p.fehler)
      return NextResponse.json({ success: true, ...(await verarbeiteAnruf(p.wert)) })
    }
    return fehler('Unbekannte Aktion.')
  } catch (err) { return ab(err) }
}

export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const b = (await req.json().catch(() => null)) as { id?: unknown; status?: unknown } | null
    const id = String(b?.id ?? '')
    if (!UUID.test(id) || (b?.status !== 'offen' && b?.status !== 'erledigt')) return fehler('Ungültige Anfrage.')
    const erledigt = b.status === 'erledigt'
    const r = await fetch(rest(`telefon_anrufe?id=eq.${id}`), { method: 'PATCH', headers: { ...sbHeaders(), Prefer: 'return=representation' }, body: JSON.stringify({ status: b.status, updated_at: new Date().toISOString() }) })
    if (!r.ok) throw new Error(await r.text())
    const zeile = (await r.json())[0]
    if (!zeile) return fehler('Anruf nicht gefunden.', 404)
    if (zeile.aufgabe_id) {
      const a = await fetch(rest(`aufgaben?id=eq.${zeile.aufgabe_id}`), { method: 'PATCH', headers: sbHeaders(), body: JSON.stringify({ erledigt, erledigt_am: erledigt ? new Date().toISOString() : null, erledigt_von: erledigt ? rolle.userId : null }) })
      if (!a.ok) throw new Error(await a.text())
    }
    return NextResponse.json({ success: true })
  } catch (err) { return ab(err) }
}
