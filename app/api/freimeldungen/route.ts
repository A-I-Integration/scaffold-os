import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { MIGRATION_FREIMELDUNG, statusWechsel } from '@/lib/freimeldung'

// ============================================================
// SCAFFOLD OS – Freimeldungen einer Baustelle (kommen über den QR-Code am Gerüst)
// GET   ?project_id=…                      → Liste, neueste zuerst (Chef, Disposition, Bauleitung)
// PATCH JSON: id, status ('bestaetigt' | 'abgelehnt') → nur neue Freimeldungen (Chef, Disposition)
// Bestätigen ändert hier nur den Status. Vorhaltung und Meldung am Gerüst setzt die Oberfläche über die vorhandenen Wege.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const tabelleFehlt = (t: string) => /project_freimeldungen|PGRST205|42P01|does not exist|schema cache/i.test(t)
const FELDER = 'id,project_id,name,bereich,frei_ab,bemerkung,status,created_at,bearbeitet_at'

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent', 'bauleiter'])
  if (!rolle.ok) return rolle.response
  const projectId = req.nextUrl.searchParams.get('project_id') || ''
  if (!UUID.test(projectId)) return fehler('project_id erforderlich')
  try {
    const r = await fetch(`${url}/rest/v1/project_freimeldungen?project_id=eq.${projectId}&select=${FELDER}&order=created_at.desc&limit=50`, { headers, cache: 'no-store' })
    if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return fehler(MIGRATION_FREIMELDUNG, 503); throw new Error(t) }
    return NextResponse.json({ success: true, freimeldungen: await r.json() }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'freimeldungen GET') }
}

export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return fehler('Ungültige Anfrage') }
  const id = String(b?.id || '')
  if (!UUID.test(id)) return fehler('id erforderlich')
  try {
    const r = await fetch(`${url}/rest/v1/project_freimeldungen?id=eq.${id}&select=${FELDER}`, { headers, cache: 'no-store' })
    if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return fehler(MIGRATION_FREIMELDUNG, 503); throw new Error(t) }
    const zeile = (await r.json())[0]
    if (!zeile) return fehler('Nicht gefunden.', 404)
    const w = statusWechsel(zeile.status, b.status)
    if (!w.ok) return fehler(w.fehler, 409)
    // status=eq.neu in der Bedingung: zwei gleichzeitige Klicks bearbeiten die Freimeldung nicht doppelt
    const u = await fetch(`${url}/rest/v1/project_freimeldungen?id=eq.${id}&status=eq.neu`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ status: b.status, bearbeitet_at: new Date().toISOString(), bearbeitet_von: rolle.userId }) })
    if (!u.ok) throw new Error(await u.text())
    const neu = (await u.json())[0]
    if (!neu) return fehler('Diese Freimeldung ist schon bearbeitet.', 409)
    return NextResponse.json({ success: true, freimeldung: neu })
  } catch (err) { return serverErrorResponse(err, 'freimeldungen PATCH') }
}
