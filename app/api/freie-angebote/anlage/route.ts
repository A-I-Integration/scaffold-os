import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Anlage zum Freien Angebot (Admin + Disposition)
// Eine PDF je Angebot, z. B. ein Fremdangebot von einem Partner. Sie wird beim E-Mail-Versand des Angebots angehängt
// und hat keine Wirkung auf Positionen, Summen oder Abrechnung.
// POST   { id, name, pdfBase64 } → ablegen (ersetzt eine vorhandene Anlage)
// DELETE ?id=…                   → entfernen
// Die Datei liegt im Storage-Bucket project-media unter freie-angebote-anlagen/<id>.pdf.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
/** Obergrenze der PDF in Byte. Base64 macht daraus rund ein Drittel mehr; Vercel nimmt Anfragen bis etwa 4,5 MB an. */
export const MAX_ANLAGE_BYTE = 3 * 1024 * 1024
const MIGRATION = 'Die Datenbank-Erweiterung für Angebots-Anlagen fehlt noch (SQL phase-200-freie-angebote-anlage.sql im Supabase SQL Editor ausführen).'
const spalteFehlt = (t: string) => /PGRST204|42703|column .* does not exist|Could not find the '/i.test(t)
const pfadVon = (id: string) => `freie-angebote-anlagen/${id}.pdf`

/** Dateiname ohne Pfad und Sonderzeichen, immer mit .pdf am Ende. */
export function sauberDateiname(roh: unknown): string {
  const basis = String(roh ?? '').split(/[\\/]/).pop()!.replace(/\.pdf$/i, '').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80)
  return `${basis || 'Anlage'}.pdf`
}

const istPdfName = (n: string, typ: string) => /\.pdf$/i.test(n) || /pdf/i.test(typ)

/** PDFs aus den Dokumenten der Baustelle des Angebots (zum Auswählen als Anlage). Nur Dokumente dieser Baustelle, keine Vorlagen. */
export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return fehler('Angebot ungültig.')
  try {
    const g = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${filterWert(id)}&select=id,project_id`, { headers, cache: 'no-store' })
    if (!g.ok) throw new Error(await g.text())
    const ang = (await g.json())[0]
    if (!ang) return fehler('Angebot nicht gefunden.', 404)
    if (!ang.project_id) return NextResponse.json({ success: true, dokumente: [], ohneBaustelle: true })
    const m = await fetch(`${url}/rest/v1/project_media?project_id=eq.${ang.project_id}&select=id,file_name,file_type,created_at,metadata&order=created_at.desc&limit=500`, { headers, cache: 'no-store' })
    if (!m.ok) throw new Error(await m.text())
    const zeilen = (await m.json()) as { id: string; file_name: string; file_type: string; created_at: string; metadata: Record<string, unknown> | null }[]
    const dokumente = zeilen
      .filter((z) => istPdfName(String(z.file_name || ''), String(z.file_type || '')) && !z.metadata?.vorlage)
      .map((z) => ({ id: z.id, name: String(z.file_name), bezeichnung: typeof z.metadata?.bezeichnung === 'string' ? z.metadata.bezeichnung : '', am: z.created_at }))
    return NextResponse.json({ success: true, dokumente, ohneBaustelle: false })
  } catch (err) { return serverErrorResponse(err, 'freie-angebote/anlage GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return fehler('Ungültige Anfrage') }
  const id = String(b?.id || '')
  if (!UUID.test(id)) return fehler('Angebot ungültig.')
  if (b.mediaId !== undefined) return uebernehmeAusBaustelle(id, String(b.mediaId))
  const roh = String(b.pdfBase64 ?? '')
  const b64 = (roh.includes(',') ? roh.slice(roh.indexOf(',') + 1) : roh).replace(/\s/g, '')
  if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return fehler('Die Datei fehlt oder ist keine PDF.')
  const daten = Buffer.from(b64, 'base64')
  if (daten.length > MAX_ANLAGE_BYTE) return fehler('Die Anlage ist zu groß (höchstens 3 MB). Bitte die PDF verkleinern.')
  if (daten.subarray(0, 5).toString('latin1') !== '%PDF-') return fehler('Die Datei ist keine PDF.')
  const name = sauberDateiname(b.name)
  try {
    const g = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${filterWert(id)}&select=id`, { headers, cache: 'no-store' })
    if (!g.ok) throw new Error(await g.text())
    if (!(await g.json())[0]) return fehler('Angebot nicht gefunden.', 404)
    const pfad = pfadVon(id)
    const up = await fetch(`${url}/storage/v1/object/project-media/${pfad}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/pdf', 'x-upsert': 'true' }, body: daten })
    if (!up.ok) throw new Error(`Speichern der Anlage fehlgeschlagen: ${await up.text()}`)
    const p = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${filterWert(id)}`, { method: 'PATCH', headers, body: JSON.stringify({ anlage_pfad: pfad, anlage_name: name }) })
    if (!p.ok) { const t = await p.text(); if (spalteFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    return NextResponse.json({ success: true, anlage_name: name })
  } catch (err) { return serverErrorResponse(err, 'freie-angebote/anlage') }
}

/** Anlage aus einem Baustellen-Dokument übernehmen (Kopie; das Original bleibt unverändert bei der Baustelle). */
async function uebernehmeAusBaustelle(id: string, mediaId: string) {
  if (!UUID.test(mediaId)) return fehler('Dokument ungültig.')
  try {
    const g = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${filterWert(id)}&select=id,project_id`, { headers, cache: 'no-store' })
    if (!g.ok) throw new Error(await g.text())
    const ang = (await g.json())[0]
    if (!ang) return fehler('Angebot nicht gefunden.', 404)
    if (!ang.project_id) return fehler('Das Angebot hat keine Baustelle. Bitte zuerst die Baustelle wählen und speichern.')
    const m = await fetch(`${url}/rest/v1/project_media?id=eq.${mediaId}&select=id,project_id,file_name,file_type,storage_path`, { headers, cache: 'no-store' })
    if (!m.ok) throw new Error(await m.text())
    const doc = (await m.json())[0]
    // Nur Dokumente genau dieser Baustelle
    if (!doc || String(doc.project_id) !== String(ang.project_id)) return fehler('Dokument nicht gefunden.', 404)
    if (!istPdfName(String(doc.file_name), String(doc.file_type)) || String(doc.storage_path).includes('..')) return fehler('Als Anlage ist nur eine PDF möglich.')
    const dl = await fetch(`${url}/storage/v1/object/project-media/${doc.storage_path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' })
    if (!dl.ok) return fehler('Das Dokument konnte nicht gelesen werden.', 502)
    const daten = Buffer.from(await dl.arrayBuffer())
    if (daten.length > MAX_ANLAGE_BYTE) return fehler('Das Dokument ist zu groß (höchstens 3 MB als Anlage). Bitte eine verkleinerte PDF von Hand hochladen.')
    if (daten.subarray(0, 5).toString('latin1') !== '%PDF-') return fehler('Die Datei ist keine PDF.')
    const name = sauberDateiname(doc.file_name)
    const pfad = pfadVon(id)
    const up = await fetch(`${url}/storage/v1/object/project-media/${pfad}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/pdf', 'x-upsert': 'true' }, body: daten })
    if (!up.ok) throw new Error(`Speichern der Anlage fehlgeschlagen: ${await up.text()}`)
    const p = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${filterWert(id)}`, { method: 'PATCH', headers, body: JSON.stringify({ anlage_pfad: pfad, anlage_name: name }) })
    if (!p.ok) { const t = await p.text(); if (spalteFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    return NextResponse.json({ success: true, anlage_name: name })
  } catch (err) { return serverErrorResponse(err, 'freie-angebote/anlage Baustelle') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return fehler('Angebot ungültig.')
  try {
    const p = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${filterWert(id)}`, { method: 'PATCH', headers, body: JSON.stringify({ anlage_pfad: null, anlage_name: null }) })
    if (!p.ok) { const t = await p.text(); if (spalteFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    await fetch(`${url}/storage/v1/object/project-media/${pfadVon(id)}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } }).catch(() => null)
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'freie-angebote/anlage') }
}
