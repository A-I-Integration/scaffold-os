import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'

// ============================================================
// SCAFFOLD OS – RWE: Anforderungen (PDF) am Projekt ablegen
// POST multipart: einsatz_id, datei (PDF), art = anforderung | unterschrieben  → legt die Datei in der Projektablage (project_media) ab
// GET ?einsatz_id=… → Liste der abgelegten RWE-Dateien dieses Einsatzes
// Voraussetzung: der Einsatz ist gespeichert und mit einem Projekt verknüpft.
// ============================================================

const ROLLEN = ['admin', 'disponent'] as const
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const nein = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
const MAX = 10 * 1024 * 1024
const ARTEN = ['anforderung', 'unterschrieben'] as const

/** Dateiname ohne Pfad- und Sonderzeichen */
const sauberDateiname = (n: string): string => {
  const s = n.replace(/[\\/]/g, '_').replace(/[^\p{L}\p{N} ._-]/gu, '_').replace(/\.{2,}/g, '.').trim().slice(0, 120)
  return s || 'anforderung.pdf'
}

async function einsatzProjekt(einsatzId: string): Promise<string | null> {
  const r = await fetch(`${url}/rest/v1/rwe_einsaetze?id=eq.${einsatzId}&select=projekt_id`, { headers, cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return ((await r.json()) as { projekt_id: string | null }[])[0]?.projekt_id ?? null
}

export async function GET(req: NextRequest) {
  const g = await pruefeRolle(ROLLEN); if (!g.ok) return g.response
  try {
    const id = req.nextUrl.searchParams.get('einsatz_id') || ''
    if (!UUID.test(id)) return nein('Ungültige Einsatz-ID.')
    const r = await fetch(`${url}/rest/v1/project_media?select=id,file_name,created_at,storage_path,metadata&metadata->>rwe_einsatz_id=eq.${id}&order=created_at.desc&limit=50`, { headers, cache: 'no-store' })
    if (!r.ok) throw new Error(await r.text())
    const rows = (await r.json()) as { id: string; file_name: string; created_at: string; storage_path: string; metadata?: { rwe_art?: string } }[]
    return NextResponse.json({ success: true, dateien: rows.map((x) => ({ id: x.id, name: x.file_name, am: x.created_at, art: x.metadata?.rwe_art || 'anforderung', url: `${url}/storage/v1/object/public/project-media/${x.storage_path}` })) })
  } catch (err) { return serverErrorResponse(err, 'rwe anforderung GET') }
}

export async function POST(req: NextRequest) {
  const g = await pruefeRolle(ROLLEN); if (!g.ok) return g.response
  try {
    const f = await req.formData()
    const einsatzId = String(f.get('einsatz_id') || '')
    const art = String(f.get('art') || 'anforderung') as (typeof ARTEN)[number]
    const datei = f.get('datei')
    if (!UUID.test(einsatzId)) return nein('Ungültige Einsatz-ID.')
    if (!ARTEN.includes(art)) return nein('Unbekannte Art.')
    if (!(datei instanceof File)) return nein('Datei fehlt.')
    if (datei.size === 0 || datei.size > MAX) return nein('Die Datei ist leer oder größer als 10 MB.')
    const bytes = Buffer.from(await datei.arrayBuffer())
    if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return nein('Das ist keine PDF-Datei.')
    const projektId = await einsatzProjekt(einsatzId)
    if (!projektId) return nein('Der Einsatz ist noch mit keinem Projekt verknüpft. Bitte zuerst ein Projekt wählen und speichern.')
    const name = sauberDateiname(datei.name)
    const pfad = `projects/${projektId}/rwe/${crypto.randomUUID()}-${name.replace(/ /g, '_')}`
    const up = await fetch(`${url}/storage/v1/object/project-media/${pfad}`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/pdf' }, body: bytes as unknown as BodyInit })
    if (!up.ok) throw new Error(await up.text())
    const ins = await fetch(`${url}/rest/v1/project_media`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({ project_id: projektId, storage_path: pfad, file_name: name, file_type: 'application/pdf', uploaded_by: g.userId, metadata: { kind: 'dokument', rwe_einsatz_id: einsatzId, rwe_art: art } }),
    })
    if (!ins.ok) throw new Error(await ins.text())
    return NextResponse.json({ success: true, id: (await ins.json())?.[0]?.id })
  } catch (err) { return serverErrorResponse(err, 'rwe anforderung POST') }
}
