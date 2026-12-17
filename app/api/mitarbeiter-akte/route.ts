import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { pruefeAkteInfo, pruefeNotiz } from '@/lib/akte'
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Mitarbeiterakte (Chef und Disposition)
// GET    ?employee_id=…                                  → Notizen, Probezeit/Kündigung, Eintrittsdatum (Eintritt nur für den Chef: steht im Personalstamm)
// POST   { aktion: 'notiz', employee_id, text }          → Notiz anlegen
// POST   { aktion: 'info', employee_id, …Felder }        → Probezeit und Kündigung speichern (mit Ende → Austrittsdatum im Personalstamm, nur Chef)
// DELETE ?notiz_id=…                                     → Notiz löschen
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const MIGRATION = 'Die Datenbank-Erweiterung für die Mitarbeiterakte fehlt noch (SQL phase-mitarbeiterakte.sql im Supabase SQL Editor ausführen).'
const tabelleFehlt = (t: string) => /PGRST205|schema cache|relation .* does not exist/i.test(t)

async function rest(pfad: string, init?: RequestInit): Promise<unknown> {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) }, cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return r.status === 204 ? null : r.json().catch(() => null)
}
const antwort = (err: unknown, wo: string) => (tabelleFehlt(String((err as Error)?.message ?? err)) ? fehler(MIGRATION, 503) : serverErrorResponse(err, wo))

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('employee_id') || ''
  if (!UUID.test(id)) return fehler('employee_id ungültig')
  try {
    const [notizen, info] = await Promise.all([
      rest(`employee_notes?employee_id=eq.${filterWert(id)}&select=id,text,created_at&order=created_at.desc`),
      rest(`employee_akte_info?employee_id=eq.${filterWert(id)}&select=probezeit_monate,kuendigung_am,kuendigung_durch,beendigung_zum,kuendigung_notiz`),
    ]) as [unknown[], unknown[]]
    let eintritt: string | null = null
    if (rolle.role === 'admin') {
      const p = (await rest(`employee_personal?employee_id=eq.${filterWert(id)}&select=eintrittsdatum`).catch(() => [])) as { eintrittsdatum: string | null }[]
      eintritt = p?.[0]?.eintrittsdatum ?? null
    }
    return NextResponse.json({ success: true, notizen: notizen || [], info: info?.[0] ?? null, eintritt, rolle: rolle.role })
  } catch (err) { return antwort(err, 'mitarbeiter-akte/GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const body = await req.json().catch(() => ({}))
  if (!UUID.test(String(body.employee_id))) return fehler('employee_id ungültig')
  try {
    const ma = (await rest(`employees?id=eq.${body.employee_id}&select=id`)) as unknown[]
    if (!ma?.length) return fehler('Mitarbeiter nicht gefunden', 404)
    if (body.aktion === 'notiz') {
      const n = pruefeNotiz(body.text)
      if (!n.ok) return fehler(n.fehler)
      const neu = (await rest('employee_notes', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ employee_id: body.employee_id, text: n.text, created_by: rolle.userId }) })) as { id: string; text: string; created_at: string }[]
      return NextResponse.json({ success: true, notiz: { id: neu[0].id, text: neu[0].text, created_at: neu[0].created_at } })
    }
    if (body.aktion === 'info') {
      const p = pruefeAkteInfo(body)
      if (!p.ok) return fehler(p.fehler)
      await rest('employee_akte_info?on_conflict=employee_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ employee_id: body.employee_id, ...p.werte, updated_by: rolle.userId, updated_at: new Date().toISOString() }) })
      // Ende des Arbeitsverhältnisses auch in den Personalstamm (Lohn): nur der Chef darf den Stamm ändern
      let stammAktualisiert = false
      if (p.werte.beendigung_zum && rolle.role === 'admin') {
        await rest('employee_personal?on_conflict=employee_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ employee_id: body.employee_id, austrittsdatum: p.werte.beendigung_zum, updated_by: rolle.userId, updated_at: new Date().toISOString() }) })
        stammAktualisiert = true
      }
      return NextResponse.json({ success: true, info: p.werte, stammAktualisiert })
    }
    return fehler('Unbekannte Aktion.')
  } catch (err) { return antwort(err, 'mitarbeiter-akte/POST') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('notiz_id') || ''
  if (!UUID.test(id)) return fehler('notiz_id ungültig')
  try {
    await rest(`employee_notes?id=eq.${filterWert(id)}`, { method: 'DELETE' })
    return NextResponse.json({ success: true })
  } catch (err) { return antwort(err, 'mitarbeiter-akte/DELETE') }
}
