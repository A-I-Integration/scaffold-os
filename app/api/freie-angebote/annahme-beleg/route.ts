import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Beleg zur Auftragserteilung (Admin + Disposition)
// Die Mail oder das Schreiben, mit dem der Kunde den Auftrag erteilt hat, wird beim freien Angebot abgelegt.
// POST { id, name, dateiBase64 } → ablegen (ersetzt einen vorhandenen Beleg); GET ?id=… → Datei laden; DELETE ?id=… → entfernen
// Erlaubt: PDF, E-Mail-Datei (.eml, .msg), Bild, Text; höchstens 3 MB. Ablage im Bucket project-media unter freie-angebote-annahme/<id>/…
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
export const MAX_BELEG_BYTE = 3 * 1024 * 1024
const MIGRATION = 'Die Datenbank-Erweiterung für die Auftragserteilung fehlt noch (SQL phase-212-freie-angebote-auftragserteilung.sql im Supabase SQL Editor ausführen).'
const spalteFehlt = (t: string) => /PGRST204|42703|column .* does not exist|Could not find the '/i.test(t)
const ERLAUBT: Record<string, string> = { pdf: 'application/pdf', eml: 'message/rfc822', msg: 'application/vnd.ms-outlook', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', txt: 'text/plain' }

/** Dateiname ohne Pfad und Sonderzeichen; nur erlaubte Endungen (sonst null). */
export function belegName(roh: unknown): { name: string; endung: string } | null {
  const teil = String(roh ?? '').split(/[\\/]/).pop()!.trim()
  const m = /^(.*)\.([A-Za-z0-9]{2,4})$/.exec(teil)
  if (!m) return null
  const endung = m[2].toLowerCase()
  if (!ERLAUBT[endung]) return null
  const basis = m[1].replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Auftrag'
  return { name: `${basis}.${endung}`, endung }
}

async function angebot(id: string) {
  const g = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${filterWert(id)}&select=id,annahme_beleg_pfad,annahme_beleg_name`, { headers, cache: 'no-store' })
  if (!g.ok) { const t = await g.text(); if (spalteFehlt(t)) return 'migration' as const; throw new Error(t) }
  return (await g.json())[0] as { id: string; annahme_beleg_pfad: string | null; annahme_beleg_name: string | null } | undefined
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return fehler('Ungültige Anfrage') }
  const id = String(b?.id || '')
  if (!UUID.test(id)) return fehler('Angebot ungültig.')
  const n = belegName(b.name)
  if (!n) return fehler('Erlaubt sind PDF, E-Mail-Dateien (.eml, .msg), Bilder (.png, .jpg) und Text (.txt).')
  const roh = String(b.dateiBase64 ?? '')
  const b64 = (roh.includes(',') ? roh.slice(roh.indexOf(',') + 1) : roh).replace(/\s/g, '')
  if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return fehler('Die Datei fehlt oder ist nicht lesbar.')
  const daten = Buffer.from(b64, 'base64')
  if (daten.length > MAX_BELEG_BYTE) return fehler('Die Datei ist zu groß (höchstens 3 MB).')
  try {
    const a = await angebot(id)
    if (a === 'migration') return fehler(MIGRATION, 503)
    if (!a) return fehler('Angebot nicht gefunden.', 404)
    const pfad = `freie-angebote-annahme/${id}/${n.name}`
    if (a.annahme_beleg_pfad && a.annahme_beleg_pfad !== pfad) await fetch(`${url}/storage/v1/object/project-media/${a.annahme_beleg_pfad}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } }).catch(() => null)
    const up = await fetch(`${url}/storage/v1/object/project-media/${pfad}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': ERLAUBT[n.endung], 'x-upsert': 'true' }, body: daten })
    if (!up.ok) throw new Error(`Speichern des Belegs fehlgeschlagen: ${await up.text()}`)
    const p = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${filterWert(id)}`, { method: 'PATCH', headers, body: JSON.stringify({ annahme_beleg_pfad: pfad, annahme_beleg_name: n.name }) })
    if (!p.ok) throw new Error(await p.text())
    return NextResponse.json({ success: true, name: n.name })
  } catch (err) { return serverErrorResponse(err, 'freie-angebote/annahme-beleg') }
}

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return fehler('Angebot ungültig.')
  try {
    const a = await angebot(id)
    if (a === 'migration') return fehler(MIGRATION, 503)
    if (!a?.annahme_beleg_pfad || !a.annahme_beleg_name) return fehler('Kein Beleg abgelegt.', 404)
    const d = await fetch(`${url}/storage/v1/object/project-media/${a.annahme_beleg_pfad}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' })
    if (!d.ok) return fehler('Der Beleg konnte nicht gelesen werden.', 502)
    const endung = a.annahme_beleg_name.split('.').pop()!.toLowerCase()
    return new NextResponse(await d.arrayBuffer(), { headers: { 'Content-Type': ERLAUBT[endung] || 'application/octet-stream', 'Content-Disposition': `inline; filename="${encodeURIComponent(a.annahme_beleg_name)}"`, 'X-Content-Type-Options': 'nosniff' } })
  } catch (err) { return serverErrorResponse(err, 'freie-angebote/annahme-beleg GET') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent'])
  if (!rolle.ok) return rolle.response
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return fehler('Angebot ungültig.')
  try {
    const a = await angebot(id)
    if (a === 'migration') return fehler(MIGRATION, 503)
    if (!a) return fehler('Angebot nicht gefunden.', 404)
    const p = await fetch(`${url}/rest/v1/freie_angebote?id=eq.${filterWert(id)}`, { method: 'PATCH', headers, body: JSON.stringify({ annahme_beleg_pfad: null, annahme_beleg_name: null }) })
    if (!p.ok) throw new Error(await p.text())
    if (a.annahme_beleg_pfad) await fetch(`${url}/storage/v1/object/project-media/${a.annahme_beleg_pfad}`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } }).catch(() => null)
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'freie-angebote/annahme-beleg DELETE') }
}
