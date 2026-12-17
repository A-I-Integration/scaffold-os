import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { aufschlagWert, bereinigeHinweise, bereinigePositionen } from '@/lib/fremdangebot'
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Angebote von Nachunternehmern je Baustelle (Admin + Disposition)
// Die PDF wird im Browser gelesen; hier wird das Ergebnis (Positionen, Hinweise, Aufschlag) und die Original-PDF gespeichert.
// Das Original liegt im privaten Bucket fremdangebote und ist nur intern abrufbar.
//
// GET ?project_id=…        → Angebote der Baustelle
// GET ?customer_id=…       → Kopfdaten aller Angebote an Baustellen des Kunden
// GET ?id=…&datei=1        → kurzlebige (60 s) Adresse zum Original
// POST multipart: project_id, bezeichnung, positionen (JSON), hinweise (JSON), aufschlag_prozent?, file? (PDF, max. 10 MB)
// PATCH JSON: id und die geänderten Felder (bezeichnung, positionen, hinweise, aufschlag_prozent, angebotsnummer, zahlungsbedingung, gueltig_bis)
// DELETE ?id=…             → Eintrag und Datei löschen
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const MIGRATION = 'Die Datenbank-Erweiterung für Nachunternehmer-Angebote fehlt noch (SQL phase-162-fremdangebote.sql im Supabase SQL Editor ausführen).'
const tabelleFehlt = (t: string) => /fremd_angebote|relation|does not exist|schema cache/i.test(t)
const FELDER = 'id,project_id,bezeichnung,positionen,hinweise,aufschlag_prozent,angebotsnummer,zahlungsbedingung,gueltig_bis,file_name,status,beauftragt_am,freigemeldet_am,created_at,updated_at'
const MAX_PDF = 10 * 1024 * 1024
const istDatum = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s
const kurz = (v: unknown, max: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, max)

async function loescheDatei(pfad: string | null | undefined) {
  if (pfad) await fetch(`${url}/storage/v1/object/fremdangebote/${pfad}`, { method: 'DELETE', headers }).catch(() => undefined)
}

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const p = new URL(req.url).searchParams
  try {
    const id = p.get('id') || ''
    if (id) {
      if (!UUID.test(id)) return fehler('id ungültig')
      const r = await fetch(`${url}/rest/v1/fremd_angebote?id=eq.${filterWert(id)}&select=file_path,file_name`, { headers })
      if (!r.ok) throw new Error(await r.text())
      const d = (await r.json())[0]
      if (!d?.file_path) return fehler('Zu diesem Angebot ist keine Datei gespeichert.', 404)
      const sign = await fetch(`${url}/storage/v1/object/sign/fremdangebote/${d.file_path}`, { method: 'POST', headers, body: JSON.stringify({ expiresIn: 60 }) })
      if (!sign.ok) throw new Error(await sign.text())
      return NextResponse.json({ success: true, url: `${url}/storage/v1${(await sign.json()).signedURL}`, file_name: d.file_name })
    }
    // Alle Sub-Angebote eines Kunden (für die Baustellenliste der Kundenseite): nur Kopfdaten, ohne Positionen
    const customerId = p.get('customer_id') || ''
    if (customerId) {
      if (!UUID.test(customerId)) return fehler('customer_id ungültig')
      const pr = await fetch(`${url}/rest/v1/projects?customer_id=eq.${customerId}&select=id&limit=5000`, { headers })
      if (!pr.ok) throw new Error(await pr.text())
      const ids = ((await pr.json()) as { id: string }[]).map((x) => x.id).filter((x) => UUID.test(x))
      if (ids.length === 0) return NextResponse.json({ success: true, angebote: [] })
      const res = await fetch(`${url}/rest/v1/fremd_angebote?project_id=in.(${ids.join(',')})&select=id,project_id,bezeichnung,angebotsnummer,status,created_at&order=created_at.desc`, { headers })
      if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
      return NextResponse.json({ success: true, angebote: await res.json() })
    }
    const projectId = p.get('project_id') || ''
    if (!UUID.test(projectId)) return fehler('project_id erforderlich')
    const res = await fetch(`${url}/rest/v1/fremd_angebote?project_id=eq.${projectId}&select=${FELDER}&order=created_at.desc`, { headers })
    if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    return NextResponse.json({ success: true, angebote: await res.json() })
  } catch (err) { return serverErrorResponse(err, 'fremdangebote/GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  let form: FormData
  try { form = await req.formData() } catch { return fehler('Ungültige Anfrage') }
  const projectId = String(form.get('project_id') || '')
  if (!UUID.test(projectId)) return fehler('project_id erforderlich')
  const bezeichnung = kurz(form.get('bezeichnung'), 150)
  if (!bezeichnung) return fehler('Bitte eine Bezeichnung angeben, z. B. „Personenauffangnetze“.')
  let positionenRoh: unknown, hinweiseRoh: unknown
  try { positionenRoh = JSON.parse(String(form.get('positionen') || '[]')); hinweiseRoh = JSON.parse(String(form.get('hinweise') || '[]')) } catch { return fehler('Positionen oder Hinweise ungültig') }
  const pos = bereinigePositionen(positionenRoh)
  if (!pos.ok) return fehler(pos.fehler)
  const datei = form.get('file')
  const file = datei instanceof File && datei.size > 0 ? datei : null
  if (file) {
    if (file.type !== 'application/pdf') return fehler('Nur PDF erlaubt.')
    if (file.size > MAX_PDF) return fehler('Datei zu groß (max. 10 MB).')
  }
  try {
    let filePath: string | null = null
    if (file) {
      filePath = `${crypto.randomUUID()}.pdf`
      const up = await fetch(`${url}/storage/v1/object/fremdangebote/${filePath}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/pdf' }, body: Buffer.from(await file.arrayBuffer()) })
      if (!up.ok) throw new Error(`Storage-Upload fehlgeschlagen: ${up.status} ${await up.text()}`)
    }
    const ins = await fetch(`${url}/rest/v1/fremd_angebote`, {
      method: 'POST', headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({ project_id: projectId, bezeichnung, positionen: pos.positionen, hinweise: bereinigeHinweise(hinweiseRoh), aufschlag_prozent: aufschlagWert(form.get('aufschlag_prozent')), file_path: filePath, file_name: file ? file.name.slice(0, 200) : null, created_by: rolle.userId }),
    })
    if (!ins.ok) {
      const t = await ins.text(); await loescheDatei(filePath)
      if (tabelleFehlt(t)) return fehler(MIGRATION, 503)
      if (/foreign key|23503/i.test(t)) return fehler('Die Baustelle wurde nicht gefunden.', 404)
      throw new Error(t)
    }
    return NextResponse.json({ success: true, angebot: (await ins.json())[0] })
  } catch (err) { return serverErrorResponse(err, 'fremdangebote/POST') }
}

export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return fehler('Ungültige Anfrage') }
  const id = String(b?.id || '')
  if (!UUID.test(id)) return fehler('id erforderlich')
  const upd: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if ('bezeichnung' in b) { const t = kurz(b.bezeichnung, 150); if (!t) return fehler('Bitte eine Bezeichnung angeben.'); upd.bezeichnung = t }
  if ('positionen' in b) { const p = bereinigePositionen(b.positionen); if (!p.ok) return fehler(p.fehler); upd.positionen = p.positionen }
  if ('hinweise' in b) upd.hinweise = bereinigeHinweise(b.hinweise)
  if ('aufschlag_prozent' in b) upd.aufschlag_prozent = aufschlagWert(b.aufschlag_prozent)
  if ('angebotsnummer' in b) upd.angebotsnummer = kurz(b.angebotsnummer, 60) || null
  if ('zahlungsbedingung' in b) upd.zahlungsbedingung = kurz(b.zahlungsbedingung, 500) || null
  if ('gueltig_bis' in b) { const g = kurz(b.gueltig_bis, 10); if (g && !istDatum(g)) return fehler('„Gültig bis“ ist kein gültiges Datum.'); upd.gueltig_bis = g || null }
  try {
    const r = await fetch(`${url}/rest/v1/fremd_angebote?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(upd) })
    if (!r.ok) { const t = await r.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    const zeile = (await r.json())[0]
    if (!zeile) return fehler('Nicht gefunden.', 404)
    return NextResponse.json({ success: true, angebot: zeile })
  } catch (err) { return serverErrorResponse(err, 'fremdangebote/PATCH') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return fehler('id erforderlich')
  try {
    const sel = await fetch(`${url}/rest/v1/fremd_angebote?id=eq.${filterWert(id)}&select=file_path`, { headers })
    if (!sel.ok) throw new Error(await sel.text())
    const zeile = (await sel.json())[0]
    if (!zeile) return fehler('Nicht gefunden.', 404)
    const del = await fetch(`${url}/rest/v1/fremd_angebote?id=eq.${filterWert(id)}`, { method: 'DELETE', headers })
    if (!del.ok) throw new Error(await del.text())
    await loescheDatei(zeile.file_path)
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'fremdangebote/DELETE') }
}
