import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { bereinige, vorbelegung } from '@/lib/personalfragebogen'
import { notifyFragebogenAngefordert } from '@/lib/notify'
import { aenderungen, type Stamm } from '@/lib/personalfragebogen-uebernahme'
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Personalfragebogen, Büro-Seite (nur Chef: enthält Personaldaten)
// GET  ?employee_id=…                          → Stand, Angaben des Mitarbeiters, Arbeitgeber-Felder, Vorschlag aus dem Personalstamm
// POST { aktion: 'anfordern', employee_id, mail }   → Mitarbeiter soll den Fragebogen ausfüllen (optional Mail)
// POST { aktion: 'zurueckgeben', employee_id }      → eingereichten Fragebogen zur Korrektur zurückgeben (Unterschrift entfällt)
// POST { aktion: 'buero', employee_id, buero }      → Arbeitgeber-Felder speichern
// POST { aktion: 'uebernehmen', employee_id, felder: [Schlüssel] } → gewählte Angaben in den Personalstamm übernehmen (Werte werden hier neu aus dem gespeicherten Fragebogen berechnet)
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const MIGRATION = 'Die Datenbank-Erweiterung für den Personalfragebogen fehlt noch (SQL phase-personalfragebogen.sql im Supabase SQL Editor ausführen).'
const tabelleFehlt = (t: string) => /PGRST205|schema cache|relation .* does not exist/i.test(t)

async function rest(pfad: string, init?: RequestInit): Promise<unknown> {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) }, cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return r.status === 204 ? null : r.json().catch(() => null)
}
const antwort = (err: unknown, wo: string) => (tabelleFehlt(String((err as Error)?.message ?? err)) ? fehler(MIGRATION, 503) : serverErrorResponse(err, wo))

async function ladeStamm(id: string): Promise<Stamm> {
  const e = (await rest(`employees?id=eq.${filterWert(id)}&select=*`).catch(() => [])) as Record<string, unknown>[]
  const p = (await rest(`employee_personal?employee_id=eq.${filterWert(id)}&select=*`).catch(() => [])) as Record<string, unknown>[]
  return { employees: e?.[0] ?? null, personal: p?.[0] ?? null }
}

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('employee_id') || ''
  if (!UUID.test(id)) return fehler('employee_id ungültig')
  try {
    const rec = ((await rest(`personalfragebogen?employee_id=eq.${filterWert(id)}&select=status,daten,buero,angefordert_am,eingereicht_am,unterschrift,unterschrift_hash`)) as Record<string, unknown>[])?.[0] ?? null
    const ma = ((await rest(`employees?id=eq.${filterWert(id)}&select=first_name,last_name,personalnummer`).catch(() => rest(`employees?id=eq.${filterWert(id)}&select=first_name,last_name`))) as { first_name: string; last_name: string }[])?.[0]
    if (!ma) return fehler('Mitarbeiter nicht gefunden', 404)
    const p = (await rest(`employee_personal?employee_id=eq.${filterWert(id)}&select=*`).catch(() => [])) as Record<string, string | null>[]
    const uebernahme = rec && rec.status === 'eingereicht' ? aenderungen((rec.daten || {}) as Record<string, string | boolean>, (rec.buero || {}) as Record<string, string | boolean>, await ladeStamm(id)) : []
    return NextResponse.json({ success: true, stand: rec, vorschlag: vorbelegung(ma, p?.[0] ?? null), name: `${ma.first_name} ${ma.last_name}`, uebernahme })
  } catch (err) { return antwort(err, 'personalfragebogen/GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin'])
  if (!rolle.ok) return rolle.response
  const b = await req.json().catch(() => null)
  if (!b || !UUID.test(String(b.employee_id))) return fehler('employee_id ungültig')
  const id = b.employee_id as string
  try {
    const rec = ((await rest(`personalfragebogen?employee_id=eq.${filterWert(id)}&select=status`)) as { status: string }[])?.[0]
    if (b.aktion === 'anfordern') {
      if (rec) return fehler(rec.status === 'eingereicht' ? 'Der Fragebogen wurde bereits eingereicht. Zum Ändern „Zur Korrektur zurückgeben“ wählen.' : 'Der Fragebogen ist schon angefordert.', 409)
      const ma = ((await rest(`employees?id=eq.${filterWert(id)}&select=first_name,email`)) as { first_name: string; email: string | null }[])?.[0]
      if (!ma) return fehler('Mitarbeiter nicht gefunden', 404)
      let mail: string = 'nicht_gewuenscht'
      if (b.mail === true) mail = ma.email ? await notifyFragebogenAngefordert(ma.email, ma.first_name) : 'keine_adresse'
      await rest('personalfragebogen', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ employee_id: id }) })
      return NextResponse.json({ success: true, mail })
    }
    if (!rec) return fehler('Der Fragebogen wurde noch nicht angefordert.', 409)
    if (b.aktion === 'zurueckgeben') {
      if (rec.status !== 'eingereicht') return fehler('Der Fragebogen ist nicht eingereicht.', 409)
      await rest(`personalfragebogen?employee_id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'angefordert', eingereicht_am: null, unterschrift: null, unterschrift_hash: null, unterschrieben_von: null, updated_at: new Date().toISOString() }) })
      return NextResponse.json({ success: true })
    }
    if (b.aktion === 'buero') {
      const p = bereinige(b.buero, 'buero')
      if (!p.ok) return fehler(p.fehler)
      await rest(`personalfragebogen?employee_id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ buero: p.daten, updated_at: new Date().toISOString() }) })
      return NextResponse.json({ success: true })
    }
    if (b.aktion === 'uebernehmen') {
      if (!Array.isArray(b.felder) || b.felder.length === 0) return fehler('Bitte mindestens ein Feld wählen.')
      const voll = ((await rest(`personalfragebogen?employee_id=eq.${filterWert(id)}&select=status,daten,buero`)) as { status: string; daten: Record<string, string | boolean>; buero: Record<string, string | boolean> }[])?.[0]
      if (!voll || voll.status !== 'eingereicht') return fehler('Übernommen werden können nur eingereichte Fragebogen.', 409)
      const gewaehlt = new Set(b.felder.map(String))
      const liste = aenderungen(voll.daten || {}, voll.buero || {}, await ladeStamm(id)).filter((a) => gewaehlt.has(a.key))
      const mitFehler = liste.filter((a) => a.fehler)
      if (mitFehler.length) return fehler(`Nicht übernehmbar: ${mitFehler.map((a) => `${a.label} (${a.fehler})`).join('; ')}`)
      if (!liste.length) return fehler('Es gibt nichts zu übernehmen.', 409)
      const emp: Record<string, unknown> = {}, pers: Record<string, unknown> = {}
      for (const a of liste) (a.tabelle === 'employees' ? emp : pers)[a.spalte] = a.wert
      if (Object.keys(emp).length) {
        try { await rest(`employees?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(emp) }) }
        catch (e) { return fehler(/duplicate|eindeutig|23505/i.test(String((e as Error).message)) ? 'Diese Personalnummer ist schon an einen anderen Mitarbeiter vergeben.' : 'Die Stammdaten konnten nicht gespeichert werden.', 409) }
      }
      if (Object.keys(pers).length) await rest('employee_personal?on_conflict=employee_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ employee_id: id, ...pers, updated_by: rolle.userId, updated_at: new Date().toISOString() }) })
      return NextResponse.json({ success: true, anzahl: liste.length })
    }
    return fehler('Unbekannte Aktion')
  } catch (err) { return antwort(err, 'personalfragebogen/POST') }
}
