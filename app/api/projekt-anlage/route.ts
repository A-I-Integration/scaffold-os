import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ANLAGE_MIGRATION, MAX_ANLAGEN, MAX_ANLAGEN_GESAMT_BYTE, UUID, leseAnlagen, pfadVon, pruefeAnlage, sauberDateiname, spalteFehlt } from '@/lib/projekt-anlage'
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Anlagen zum Angebot bei Projekten / Anfragen & Angebote (Admin + Disposition)
// Mehrere PDFs je Projekt (höchstens 8, zusammen höchstens 10 MB), z. B. Fremdangebote von Partnern.
// GET    ?id=…                   → { anlagen: [{ id, name, groesse }] }
// GET    ?id=…&anlage=…          → die PDF selbst (zum Ansehen im Browser)
// POST   { id, name, pdfBase64 } → eine weitere Anlage ablegen
// DELETE ?id=…&anlage=…          → eine Anlage entfernen
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const ausgabe = (liste: ReturnType<typeof leseAnlagen>) => liste.map(({ id, name, groesse }) => ({ id, name, groesse }))

/** Liste des Projekts; null = Projekt nicht gefunden; spalteFehlt = SQL fehlt noch. */
async function liesListe(id: string): Promise<{ liste: ReturnType<typeof leseAnlagen> } | 'nicht-gefunden' | 'spalte-fehlt'> {
  const r = await fetch(`${url}/rest/v1/projects?id=eq.${filterWert(id)}&select=anlagen`, { headers, cache: 'no-store' })
  if (!r.ok) { const t = await r.text(); if (spalteFehlt(t)) return 'spalte-fehlt'; throw new Error(t) }
  const zeile = ((await r.json()) as { anlagen?: unknown }[])[0]
  return zeile ? { liste: leseAnlagen(zeile.anlagen) } : 'nicht-gefunden'
}
async function schreibeListe(id: string, liste: ReturnType<typeof leseAnlagen>) {
  const p = await fetch(`${url}/rest/v1/projects?id=eq.${filterWert(id)}`, { method: 'PATCH', headers, body: JSON.stringify({ anlagen: liste }) })
  if (!p.ok) { const t = await p.text(); if (spalteFehlt(t)) return false; throw new Error(t) }
  return true
}

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return fehler('Projekt ungültig.')
  try {
    const anlageId = new URL(req.url).searchParams.get('anlage') || ''
    if (anlageId) {
      if (!UUID.test(anlageId)) return fehler('Anlage ungültig.')
      const gl = await liesListe(id)
      if (gl === 'spalte-fehlt' || gl === 'nicht-gefunden') return fehler('Anlage nicht gefunden.', 404)
      const a = gl.liste.find((x) => x.id === anlageId)
      if (!a) return fehler('Anlage nicht gefunden.', 404)
      const dl = await fetch(`${url}/storage/v1/object/project-media/${a.pfad}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' })
      if (!dl.ok) return fehler('Die Anlage konnte nicht geladen werden.', 502)
      return new NextResponse(new Uint8Array(await dl.arrayBuffer()), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${encodeURIComponent(a.name)}"`, 'Cache-Control': 'private, no-store' } })
    }
    const g = await liesListe(id)
    if (g === 'spalte-fehlt') return NextResponse.json({ success: true, anlagen: [], bereit: false })
    if (g === 'nicht-gefunden') return fehler('Projekt nicht gefunden.', 404)
    return NextResponse.json({ success: true, anlagen: ausgabe(g.liste), bereit: true })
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
    const g = await liesListe(id)
    if (g === 'spalte-fehlt') return fehler(ANLAGE_MIGRATION, 503)
    if (g === 'nicht-gefunden') return fehler('Projekt nicht gefunden.', 404)
    if (g.liste.length >= MAX_ANLAGEN) return fehler(`Es sind höchstens ${MAX_ANLAGEN} Anlagen je Anfrage möglich.`)
    if (g.liste.reduce((s, a) => s + a.groesse, 0) + pdf.daten.length > MAX_ANLAGEN_GESAMT_BYTE) return fehler('Die Anlagen sind zusammen zu groß (höchstens 10 MB). Bitte eine andere entfernen.')
    const anlageId = crypto.randomUUID()
    const pfad = pfadVon(id, anlageId)
    const up = await fetch(`${url}/storage/v1/object/project-media/${pfad}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/pdf', 'x-upsert': 'true' }, body: new Uint8Array(pdf.daten) })
    if (!up.ok) throw new Error(`Speichern der Anlage fehlgeschlagen: ${await up.text()}`)
    const neu = [...g.liste, { id: anlageId, pfad, name, groesse: pdf.daten.length }]
    if (!(await schreibeListe(id, neu))) return fehler(ANLAGE_MIGRATION, 503)
    return NextResponse.json({ success: true, anlagen: ausgabe(neu) })
  } catch (err) { return serverErrorResponse(err, 'projekt-anlage') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const q = new URL(req.url).searchParams
  const id = q.get('id') || ''
  const anlageId = q.get('anlage') || ''
  if (!UUID.test(id) || !UUID.test(anlageId)) return fehler('Anlage ungültig.')
  try {
    const g = await liesListe(id)
    if (g === 'spalte-fehlt') return fehler(ANLAGE_MIGRATION, 503)
    if (g === 'nicht-gefunden') return fehler('Projekt nicht gefunden.', 404)
    const weg = g.liste.find((a) => a.id === anlageId)
    const rest = g.liste.filter((a) => a.id !== anlageId)
    if (!(await schreibeListe(id, rest))) return fehler(ANLAGE_MIGRATION, 503)
    if (weg) await fetch(`${url}/storage/v1/object/project-media/${weg.pfad}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } }).catch(() => null)
    return NextResponse.json({ success: true, anlagen: ausgabe(rest) })
  } catch (err) { return serverErrorResponse(err, 'projekt-anlage') }
}
