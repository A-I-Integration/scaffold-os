import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { filterWert } from '@/lib/filter-wert'
import { UUID, pruefeVermittler } from '@/lib/vermittler'

// ============================================================
// SCAFFOLD OS – Vermittler (Architekten, Behörden, Planer) verwalten
// GET             → alle aktiven Vermittler (Admin, Disposition, Bauleiter)
// POST   {art, name, ansprechpartner?, email?, phone?, street?, zip?, city?, notiz?} → neu anlegen
// PATCH  {id, …gleiche Felder} → ändern
// DELETE ?id=     → ausblenden (is_active=false); bei Anfragen bleibt der Vermittler erhalten
// Schreiben: Admin und Disposition.
// ============================================================

const sbUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL!
const sbHeaders = () => ({ 'Content-Type': 'application/json', apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY!}` })
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const TABELLE_FEHLT = 'Die Datenbank ist noch nicht vorbereitet (SQL „phase-anfrage-vermittler“ fehlt).'

export async function GET() {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO_BAULEITER)
  if (!r.ok) return r.response
  try {
    const res = await fetch(`${sbUrl()}/rest/v1/vermittler?is_active=eq.true&select=*&order=name.asc&limit=1000`, { headers: sbHeaders() })
    if (!res.ok) { const t = await res.text(); return /vermittler/.test(t) && /does not exist|schema cache|relation/i.test(t) ? fehler(TABELLE_FEHLT, 409) : serverErrorResponse(new Error(t)) }
    return NextResponse.json({ success: true, vermittler: await res.json() })
  } catch (e) { return serverErrorResponse(e) }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const p = pruefeVermittler(await req.json().catch(() => ({})))
    if (!p.ok) return fehler(p.fehler)
    // Gleichen Namen nicht doppelt anlegen: Gibt es schon einen aktiven Eintrag mit demselben Namen, wird dieser zurückgegeben
    const nameFilter = p.zeile.name.replace(/[%_*\\]/g, (c) => '\\' + c)
    const da = await fetch(`${sbUrl()}/rest/v1/vermittler?is_active=eq.true&name=ilike.${encodeURIComponent(nameFilter)}&select=*&limit=1`, { headers: sbHeaders() })
    if (da.ok) { const z = await da.json(); if (Array.isArray(z) && z.length) return NextResponse.json({ success: true, vermittler: z[0], vorhanden: true }) }
    const res = await fetch(`${sbUrl()}/rest/v1/vermittler`, { method: 'POST', headers: { ...sbHeaders(), Prefer: 'return=representation' }, body: JSON.stringify(p.zeile) })
    if (!res.ok) { const t = await res.text(); return /does not exist|schema cache|relation/i.test(t) ? fehler(TABELLE_FEHLT, 409) : serverErrorResponse(new Error(t)) }
    return NextResponse.json({ success: true, vermittler: (await res.json())[0] })
  } catch (e) { return serverErrorResponse(e) }
}

export async function PATCH(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const b = await req.json().catch(() => ({})) as Record<string, unknown>
    const id = String(b.id ?? '')
    if (!UUID.test(id)) return fehler('Ungültiger Vermittler.')
    const p = pruefeVermittler(b)
    if (!p.ok) return fehler(p.fehler)
    const res = await fetch(`${sbUrl()}/rest/v1/vermittler?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...sbHeaders(), Prefer: 'return=representation' }, body: JSON.stringify(p.zeile) })
    if (!res.ok) throw new Error(await res.text())
    const zeilen = await res.json()
    if (!zeilen.length) return fehler('Vermittler nicht gefunden.', 404)
    return NextResponse.json({ success: true, vermittler: zeilen[0] })
  } catch (e) { return serverErrorResponse(e) }
}

export async function DELETE(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!UUID.test(id)) return fehler('Ungültiger Vermittler.')
    const res = await fetch(`${sbUrl()}/rest/v1/vermittler?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: sbHeaders(), body: JSON.stringify({ is_active: false }) })
    if (!res.ok) throw new Error(await res.text())
    return NextResponse.json({ success: true })
  } catch (e) { return serverErrorResponse(e) }
}
