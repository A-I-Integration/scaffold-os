import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { sperreFuerBereich } from '@/lib/sichtbarkeit-server'
import { UUID_MUSTER } from '@/lib/baustellenmappe'
import { LEERE_VORKALKULATION, normalisiereVorkalkulation, pruefeVorkalkulation } from '@/lib/vorkalkulation'

// Vorkalkulation (Sollwerte) einer Baustelle – nur Admin/Disposition:
// GET ?project_id=…                                   → gespeicherte Sollwerte
// PUT { project_id, sollStunden, sollSatz, sollSpesen, sollFremdkosten } → speichern (leer = nicht eingetragen)
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const MIGRATION = 'Die Spalte für die Vorkalkulation fehlt. Bitte zuerst die SQL phase-239-vorkalkulation.sql in Supabase ausführen.'
const spalteFehlt = (t: string) => /vorkalkulation/.test(t) && /(does not exist|schema cache|PGRST|42703)/i.test(t)
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  const sperre = await sperreFuerBereich('loehne_kosten', r.role)
  if (sperre) return sperre
  try {
    const id = req.nextUrl.searchParams.get('project_id') || ''
    if (!UUID_MUSTER.test(id)) return fehler('project_id fehlt oder ist ungültig.')
    const res = await fetch(`${url}/rest/v1/projects?id=eq.${id}&select=vorkalkulation`, { headers, cache: 'no-store' })
    if (!res.ok) {
      const t = await res.text()
      if (spalteFehlt(t)) return NextResponse.json({ success: true, vorkalkulation: LEERE_VORKALKULATION, spalteFehlt: true, hinweis: MIGRATION }, { headers: { 'Cache-Control': 'no-store' } })
      throw new Error(t)
    }
    const zeile = ((await res.json()) as { vorkalkulation?: unknown }[])[0]
    if (!zeile) return fehler('Baustelle nicht gefunden.', 404)
    return NextResponse.json({ success: true, vorkalkulation: normalisiereVorkalkulation(zeile.vorkalkulation) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'vorkalkulation GET') }
}

export async function PUT(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  const sperre = await sperreFuerBereich('loehne_kosten', r.role)
  if (sperre) return sperre
  try {
    const body = await req.json().catch(() => ({}))
    const id = String(body?.project_id || '')
    if (!UUID_MUSTER.test(id)) return fehler('project_id fehlt oder ist ungültig.')
    const f = pruefeVorkalkulation(body)
    if (f) return fehler(f)
    const vk = normalisiereVorkalkulation(body)
    const res = await fetch(`${url}/rest/v1/projects?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ vorkalkulation: vk }) })
    if (!res.ok) {
      const t = await res.text()
      if (spalteFehlt(t)) return fehler(MIGRATION, 503)
      throw new Error(t)
    }
    if (((await res.json()) as unknown[]).length === 0) return fehler('Baustelle nicht gefunden.', 404)
    return NextResponse.json({ success: true, vorkalkulation: vk })
  } catch (err) { return serverErrorResponse(err, 'vorkalkulation PUT') }
}
