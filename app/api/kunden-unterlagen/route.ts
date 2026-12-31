import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { bereinigeDateiname, endungVon, pruefeUnterlage, UNTERLAGEN_ENDUNGEN, UNTERLAGEN_MAX_BYTES } from '@/lib/kunden-unterlagen'

// ============================================================
// SCAFFOLD OS – Unterlagen je Kunde (z. B. Arbeitssicherheits-Vorgaben des Auftraggebers)
// GET ?customer_id=…             → alle Unterlagen des Kunden mit kurzlebigem Link (Büro: Chef, Disposition)
// GET ?project_id=…              → nur die für Mitarbeiter freigegebenen Unterlagen des Kunden dieser Baustelle (alle Betriebsrollen)
// POST { aktion:'upload-url', customer_id, file_name, size }                    → Pfad + Token für den direkten Upload
// POST { aktion:'eintragen', customer_id, path, file_name, size, bezeichnung, fuer_mitarbeiter }
// PATCH { id, fuer_mitarbeiter?, bezeichnung? }
// DELETE ?id=…                   → Eintrag und Datei löschen
// Die Dateien liegen im privaten Bucket kunden-unterlagen; Links gelten eine Stunde.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const BUCKET = 'kunden-unterlagen'
const LINK_SEKUNDEN = 3600
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PFAD = new RegExp(`^unterlagen/[0-9a-f-]{36}/[A-Za-z0-9_-]{1,80}\\.(${UNTERLAGEN_ENDUNGEN.join('|')})$`)
const MIGRATION = 'Die Datenbank-Erweiterung für Kunden-Unterlagen fehlt noch (SQL phase-215-kunden-unterlagen.sql im Supabase SQL Editor ausführen).'
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const tabelleFehlt = (t: string) => /kunden_unterlagen|relation|does not exist|schema cache|Bucket not found/i.test(t)
const SPALTEN = 'id,customer_id,bezeichnung,file_name,storage_path,groesse_bytes,fuer_mitarbeiter,created_at'

type Zeile = { id: string; customer_id: string; bezeichnung: string; file_name: string; storage_path: string; groesse_bytes: number | null; fuer_mitarbeiter: boolean; created_at: string }

async function mitLinks(zeilen: Zeile[]) {
  if (!zeilen.length) return []
  const sb = createClient(url, key, { auth: { persistSession: false } })
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(zeilen.map((z) => z.storage_path), LINK_SEKUNDEN)
  if (error) throw new Error(error.message)
  const links = new Map((data ?? []).map((d) => [d.path, d.signedUrl]))
  return zeilen.map(({ storage_path, ...rest }) => ({ ...rest, url: links.get(storage_path) ?? null }))
}

export async function GET(req: NextRequest) {
  const kundeId = new URL(req.url).searchParams.get('customer_id')
  const projektId = new URL(req.url).searchParams.get('project_id')
  try {
    if (kundeId) {
      const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
      if (!rolle.ok) return rolle.response
      if (!UUID.test(kundeId)) return fehler('Ungültige Kunden-ID.')
      const res = await fetch(`${url}/rest/v1/kunden_unterlagen?customer_id=eq.${kundeId}&select=${SPALTEN}&order=bezeichnung.asc&limit=500`, { headers })
      if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
      return NextResponse.json({ success: true, unterlagen: await mitLinks((await res.json()) as Zeile[]) })
    }
    if (projektId) {
      const rolle = await pruefeRolle(ROLLEN.ALLE)
      if (!rolle.ok) return rolle.response
      if (!UUID.test(projektId)) return fehler('Ungültige Baustellen-ID.')
      const p = await fetch(`${url}/rest/v1/projects?id=eq.${projektId}&select=customer_id`, { headers })
      if (!p.ok) throw new Error(await p.text())
      const kunde = ((await p.json()) as Array<{ customer_id: string | null }>)[0]?.customer_id
      if (!kunde) return NextResponse.json({ success: true, unterlagen: [] })
      const res = await fetch(`${url}/rest/v1/kunden_unterlagen?customer_id=eq.${kunde}&fuer_mitarbeiter=eq.true&select=${SPALTEN}&order=bezeichnung.asc&limit=200`, { headers })
      // Ohne das SQL gibt es noch keine Unterlagen: die Baustellenmappe bleibt dann einfach ohne diesen Block
      if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return NextResponse.json({ success: true, unterlagen: [] }); throw new Error(t) }
      return NextResponse.json({ success: true, unterlagen: await mitLinks((await res.json()) as Zeile[]) })
    }
    return fehler('customer_id oder project_id erforderlich.')
  } catch (err) { return serverErrorResponse(err, 'kunden-unterlagen/GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const b = await req.json().catch(() => null)
    if (!b || typeof b !== 'object') return fehler('Ungültige Anfrage')
    const kunde = String(b.customer_id ?? '')
    if (!UUID.test(kunde)) return fehler('Ungültige Kunden-ID.')
    const name = bereinigeDateiname(b.file_name)
    const size = Number(b.size)
    const problem = pruefeUnterlage(name, size)
    if (problem) return fehler(problem, size > UNTERLAGEN_MAX_BYTES ? 413 : 400)
    if (b.aktion === 'upload-url') {
      const pfad = `unterlagen/${kunde}/${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 8)}.${endungVon(name)}`
      const sb = createClient(url, key, { auth: { persistSession: false } })
      const { data, error } = await sb.storage.from(BUCKET).createSignedUploadUrl(pfad)
      if (error || !data?.token) { if (tabelleFehlt(error?.message ?? '')) return fehler(MIGRATION, 503); throw new Error(error?.message || 'Upload-Link konnte nicht erstellt werden.') }
      return NextResponse.json({ success: true, path: pfad, token: data.token })
    }
    if (b.aktion === 'eintragen') {
      const pfad = String(b.path ?? '')
      if (!PFAD.test(pfad) || !pfad.startsWith(`unterlagen/${kunde}/`)) return fehler('Ungültiger Dateipfad.')
      const bezeichnung = String(b.bezeichnung ?? '').trim().slice(0, 200) || name
      const zeile = { customer_id: kunde, bezeichnung, file_name: name, storage_path: pfad, groesse_bytes: Math.round(size), fuer_mitarbeiter: b.fuer_mitarbeiter === true, created_by: rolle.userId }
      const res = await fetch(`${url}/rest/v1/kunden_unterlagen`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(zeile) })
      if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
      return NextResponse.json({ success: true })
    }
    return fehler('Unbekannte Aktion.')
  } catch (err) { return serverErrorResponse(err, 'kunden-unterlagen/POST') }
}

export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const b = await req.json().catch(() => null)
    if (!b || typeof b !== 'object' || !UUID.test(String(b.id ?? ''))) return fehler('Ungültige ID.')
    const patch: Record<string, unknown> = {}
    if (b.fuer_mitarbeiter !== undefined) { if (typeof b.fuer_mitarbeiter !== 'boolean') return fehler('Ungültige Angabe.'); patch.fuer_mitarbeiter = b.fuer_mitarbeiter }
    if (b.bezeichnung !== undefined) { const t = String(b.bezeichnung).trim().slice(0, 200); if (!t) return fehler('Die Bezeichnung darf nicht leer sein.'); patch.bezeichnung = t }
    if (!Object.keys(patch).length) return fehler('Nichts zu ändern.')
    const res = await fetch(`${url}/rest/v1/kunden_unterlagen?id=eq.${b.id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(patch) })
    if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'kunden-unterlagen/PATCH') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const id = new URL(req.url).searchParams.get('id') ?? ''
    if (!UUID.test(id)) return fehler('Ungültige ID.')
    const r = await fetch(`${url}/rest/v1/kunden_unterlagen?id=eq.${id}&select=storage_path`, { headers })
    if (!r.ok) throw new Error(await r.text())
    const pfad = ((await r.json()) as Array<{ storage_path: string }>)[0]?.storage_path
    if (!pfad) return fehler('Unterlage nicht gefunden.', 404)
    const d = await fetch(`${url}/rest/v1/kunden_unterlagen?id=eq.${id}`, { method: 'DELETE', headers })
    if (!d.ok) throw new Error(await d.text())
    await fetch(`${url}/storage/v1/object/${BUCKET}/${pfad}`, { method: 'DELETE', headers }).catch(() => undefined)
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'kunden-unterlagen/DELETE') }
}
