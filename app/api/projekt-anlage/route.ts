import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ANLAGE_MIGRATION, UUID, pfadVon, pruefeAnlage, sauberDateiname, spalteFehlt } from '@/lib/projekt-anlage'

// ============================================================
// SCAFFOLD OS – Anlage zum Angebot bei Projekten / Anfragen & Angebote (Admin + Disposition)
// GET    ?id=…                  → { anlage_name } (null, wenn keine Anlage)
// POST   { id, name, pdfBase64 } → ablegen (ersetzt eine vorhandene Anlage)
// DELETE ?id=…                  → entfernen
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return fehler('Projekt ungültig.')
  try {
    const r = await fetch(`${url}/rest/v1/projects?id=eq.${id}&select=anlage_name`, { headers, cache: 'no-store' })
    if (!r.ok) { const t = await r.text(); if (spalteFehlt(t)) return NextResponse.json({ success: true, anlage_name: null, bereit: false }); throw new Error(t) }
    return NextResponse.json({ success: true, anlage_name: ((await r.json()) as { anlage_name?: string | null }[])[0]?.anlage_name ?? null, bereit: true })
  } catch (err) { return serverErrorResponse(err, 'projekt-anlage') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return fehler('Ungültige Anfrage') }
  const id = String(b?.id || '')
  if (!UUID.test(id)) return fehler('Projekt ungültig.')
  const pdf = pruefeAnlage(b.pdfBase64)
  if (!pdf.ok) return fehler(pdf.fehler)
  const name = sauberDateiname(b.name)
  try {
    const g = await fetch(`${url}/rest/v1/projects?id=eq.${id}&select=id`, { headers, cache: 'no-store' })
    if (!g.ok) throw new Error(await g.text())
    if (!(await g.json())[0]) return fehler('Projekt nicht gefunden.', 404)
    const pfad = pfadVon(id)
    const up = await fetch(`${url}/storage/v1/object/project-media/${pfad}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/pdf', 'x-upsert': 'true' }, body: new Uint8Array(pdf.daten) })
    if (!up.ok) throw new Error(`Speichern der Anlage fehlgeschlagen: ${await up.text()}`)
    const p = await fetch(`${url}/rest/v1/projects?id=eq.${id}`, { method: 'PATCH', headers, body: JSON.stringify({ anlage_pfad: pfad, anlage_name: name }) })
    if (!p.ok) { const t = await p.text(); if (spalteFehlt(t)) return fehler(ANLAGE_MIGRATION, 503); throw new Error(t) }
    return NextResponse.json({ success: true, anlage_name: name })
  } catch (err) { return serverErrorResponse(err, 'projekt-anlage') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return fehler('Projekt ungültig.')
  try {
    const p = await fetch(`${url}/rest/v1/projects?id=eq.${id}`, { method: 'PATCH', headers, body: JSON.stringify({ anlage_pfad: null, anlage_name: null }) })
    if (!p.ok) { const t = await p.text(); if (spalteFehlt(t)) return fehler(ANLAGE_MIGRATION, 503); throw new Error(t) }
    await fetch(`${url}/storage/v1/object/project-media/${pfadVon(id)}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } }).catch(() => null)
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'projekt-anlage') }
}
