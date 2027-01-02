import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { istUuid, darfArt } from '@/lib/vertraege'
import { dateiLoeschen, dateiVorhanden, downloadLink, uploadToken } from '@/lib/anhang-storage'
import { ANHANG_BUCKET, pruefeAnhang, sichererName } from '@/lib/rechnung-anhang'

// ============================================================
// SCAFFOLD OS – Dokumente zu Verträgen (privater Speicher, Browser lädt direkt hoch)
//   GET    ?vertrag_id=… → Liste;  ?id=… → kurzlebiger Download-Link
//   POST   { vertrag_id, file_name, size } → Eintrag + Upload-Token
//   PATCH  { id }  → Upload bestätigen
//   DELETE ?id=…   → Dokument entfernen
// Gleiche Rechte wie /api/vertraege (Mitarbeiterverträge nur Administrator).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })

async function rest(pfad: string, init?: RequestInit) {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) } })
  if (!r.ok) throw new Error(await r.text())
  return r
}
const vertragArt = async (id: string): Promise<string | null> => ((await (await rest(`vertraege?id=eq.${id}&select=art`)).json()) as { art: string }[])[0]?.art ?? null
const dokument = async (id: string) => ((await (await rest(`vertrag_dokumente?id=eq.${id}&select=*`)).json()) as { id: string; vertrag_id: string; file_name: string; storage_path: string; bestaetigt_am: string | null }[])[0] ?? null

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO); if (!r.ok) return r.response
  const p = req.nextUrl.searchParams
  try {
    if (p.get('id')) {
      const id = p.get('id')!
      if (!istUuid(id)) return fehler('Ungültige ID.')
      const d = await dokument(id)
      if (!d || !d.bestaetigt_am) return fehler('Dokument nicht gefunden.', 404)
      const art = await vertragArt(d.vertrag_id)
      if (!art || !darfArt(r.role, art)) return fehler('Dokument nicht gefunden.', 404)
      return NextResponse.json({ success: true, url: await downloadLink(d.storage_path, d.file_name), file_name: d.file_name })
    }
    const vid = p.get('vertrag_id') || ''
    if (!istUuid(vid)) return fehler('Ungültige Vertrags-ID.')
    const art = await vertragArt(vid)
    if (!art || !darfArt(r.role, art)) return fehler('Vertrag nicht gefunden.', 404)
    const rows = await (await rest(`vertrag_dokumente?vertrag_id=eq.${vid}&bestaetigt_am=not.is.null&select=id,file_name,size_bytes,created_at&order=created_at.desc`)).json()
    return NextResponse.json({ success: true, dokumente: rows })
  } catch (e) { console.error('vertrag-dokumente GET:', e); return fehler('Laden fehlgeschlagen', 500) }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO); if (!r.ok) return r.response
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  try {
    const vid = String(b.vertrag_id || '')
    if (!istUuid(vid)) return fehler('Vertrag fehlt.')
    const art = await vertragArt(vid)
    if (!art || !darfArt(r.role, art)) return fehler('Vertrag nicht gefunden.', 404)
    const p = pruefeAnhang({ name: b.file_name, size: b.size })
    if (!p.ok) return fehler(p.fehler)
    const id = crypto.randomUUID()
    const pfad = `vertraege/${vid}/${id}-${sichererName(p.name)}`
    await rest('vertrag_dokumente', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ id, vertrag_id: vid, file_name: p.name, file_type: p.mime, size_bytes: Math.round(Number(b.size)), storage_path: pfad, uploaded_by: r.userId }) })
    return NextResponse.json({ success: true, id, path: pfad, token: await uploadToken(pfad), mime: p.mime, bucket: ANHANG_BUCKET })
  } catch (e) { console.error('vertrag-dokumente POST:', e); return fehler('Upload konnte nicht vorbereitet werden.', 500) }
}

export async function PATCH(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO); if (!r.ok) return r.response
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  const id = String(b.id || '')
  if (!istUuid(id)) return fehler('Ungültige ID.')
  try {
    const d = await dokument(id)
    if (!d) return fehler('Dokument nicht gefunden.', 404)
    const art = await vertragArt(d.vertrag_id)
    if (!art || !darfArt(r.role, art)) return fehler('Dokument nicht gefunden.', 404)
    if (!(await dateiVorhanden(d.storage_path))) return fehler('Die Datei ist nicht im Speicher angekommen.', 422)
    await rest(`vertrag_dokumente?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ bestaetigt_am: new Date().toISOString() }) })
    return NextResponse.json({ success: true })
  } catch (e) { console.error('vertrag-dokumente PATCH:', e); return fehler('Bestätigen fehlgeschlagen', 500) }
}

export async function DELETE(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO); if (!r.ok) return r.response
  const id = req.nextUrl.searchParams.get('id') || ''
  if (!istUuid(id)) return fehler('Ungültige ID.')
  try {
    const d = await dokument(id)
    if (!d) return NextResponse.json({ success: true })
    const art = await vertragArt(d.vertrag_id)
    if (!art || !darfArt(r.role, art)) return fehler('Dokument nicht gefunden.', 404)
    await dateiLoeschen(d.storage_path)
    await rest(`vertrag_dokumente?id=eq.${id}`, { method: 'DELETE' })
    return NextResponse.json({ success: true })
  } catch (e) { console.error('vertrag-dokumente DELETE:', e); return fehler('Löschen fehlgeschlagen', 500) }
}
