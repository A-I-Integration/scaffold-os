import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { filterWert } from '@/lib/filter-wert'
import { UUID } from '@/lib/vermittler'

// ============================================================
// SCAFFOLD OS – Vermittler einer Anfrage / Baustelle
// GET ?project_id=  → { verbindung: { vermittler_id, kommunikation_ueber, vermittler: {…} } | null }
// PUT {project_id, vermittler_id | null, kommunikation_ueber?} → setzen oder (null) entfernen
// Lesen: Admin, Disposition, Bauleiter. Ändern: Admin und Disposition.
// ============================================================

const sbUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL!
const sbHeaders = () => ({ 'Content-Type': 'application/json', apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY!}` })
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const TABELLE_FEHLT = 'Die Datenbank ist noch nicht vorbereitet (SQL „phase-anfrage-vermittler“ fehlt).'

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO_BAULEITER)
  if (!r.ok) return r.response
  try {
    const projectId = new URL(req.url).searchParams.get('project_id') || ''
    if (!UUID.test(projectId)) return fehler('Ungültiges Projekt.')
    const res = await fetch(`${sbUrl()}/rest/v1/projekt_vermittler?project_id=eq.${filterWert(projectId)}&select=vermittler_id,kommunikation_ueber,vermittler(*)`, { headers: sbHeaders() })
    if (!res.ok) {
      const t = await res.text()
      // Ohne die SQL-Tabelle gibt es schlicht keinen Vermittler: die Seite bleibt benutzbar
      if (/does not exist|schema cache|relation/i.test(t)) return NextResponse.json({ success: true, verbindung: null, tabelleFehlt: true })
      throw new Error(t)
    }
    return NextResponse.json({ success: true, verbindung: (await res.json())[0] ?? null })
  } catch (e) { return serverErrorResponse(e) }
}

export async function PUT(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const b = await req.json().catch(() => ({})) as { project_id?: unknown; vermittler_id?: unknown; kommunikation_ueber?: unknown }
    const projectId = String(b.project_id ?? '')
    if (!UUID.test(projectId)) return fehler('Ungültiges Projekt.')
    if (b.vermittler_id === null || b.vermittler_id === '') {
      const res = await fetch(`${sbUrl()}/rest/v1/projekt_vermittler?project_id=eq.${filterWert(projectId)}`, { method: 'DELETE', headers: sbHeaders() })
      if (!res.ok) throw new Error(await res.text())
      return NextResponse.json({ success: true })
    }
    const vid = String(b.vermittler_id ?? '')
    if (!UUID.test(vid)) return fehler('Ungültiger Vermittler.')
    const zeile = { project_id: projectId, vermittler_id: vid, kommunikation_ueber: b.kommunikation_ueber !== false }
    const res = await fetch(`${sbUrl()}/rest/v1/projekt_vermittler?on_conflict=project_id`, { method: 'POST', headers: { ...sbHeaders(), Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(zeile) })
    if (!res.ok) { const t = await res.text(); return /does not exist|schema cache|relation/i.test(t) ? fehler(TABELLE_FEHLT, 409) : serverErrorResponse(new Error(t)) }
    return NextResponse.json({ success: true })
  } catch (e) { return serverErrorResponse(e) }
}
