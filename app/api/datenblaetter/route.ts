import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'

// ============================================================
// SCAFFOLD OS – Datenblätter (Herstellerunterlagen): einmal ablegen, im Angebot als Download-Link mitschicken.
// GET                                   → Liste (mit Link)
// POST { aktion:'upload-url', file_name, size }  → Pfad + Token für den direkten Upload in den Bucket (große PDFs gehen nicht durch die Route)
// POST { aktion:'eintragen', path, file_name, size, bezeichnung, art }   art: 'datenblatt' (Angebot, Standard) oder 'anleitung' (Aufbau- und Verwendungsanleitung, Auftragsfall)
// DELETE ?id=…                          → Eintrag und Datei löschen
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const BUCKET = 'datenblaetter'
const MAX_BYTES = 50 * 1024 * 1024
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PFAD = /^blaetter\/[A-Za-z0-9_-]{1,80}\.pdf$/
const MIGRATION = 'Die Datenbank-Erweiterung für Datenblätter fehlt noch (SQL phase-194-datenblaetter.sql im Supabase SQL Editor ausführen).'
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const tabelleFehlt = (t: string) => /datenblaetter|relation|does not exist|schema cache|Bucket not found/i.test(t)
const datenblattBasis = () => `${url}/storage/v1/object/public/${BUCKET}/`

export async function GET() {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const spalten = 'id,bezeichnung,file_name,storage_path,groesse_bytes,created_at'
    let res = await fetch(`${url}/rest/v1/datenblaetter?select=${spalten},art&order=bezeichnung.asc&limit=500`, { headers })
    // Spalte „art“ fehlt noch (SQL phase-213): Liste läuft weiter, alles gilt dann als Datenblatt
    if (!res.ok) { const t = await res.text(); if (/\bart\b/.test(t) && !/relation/i.test(t)) res = await fetch(`${url}/rest/v1/datenblaetter?select=${spalten}&order=bezeichnung.asc&limit=500`, { headers }); else { if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) } }
    if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    const zeilen = (await res.json()) as Array<{ storage_path: string; art?: string }>
    return NextResponse.json({ success: true, datenblaetter: zeilen.map((z) => ({ ...z, art: z.art === 'anleitung' ? 'anleitung' : 'datenblatt', url: datenblattBasis() + z.storage_path })) })
  } catch (err) { return serverErrorResponse(err, 'datenblaetter/GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const b = await req.json().catch(() => null)
    if (!b || typeof b !== 'object') return fehler('Ungültige Anfrage')
    const name = String(b.file_name ?? '').split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(-200)
    if (!/\.pdf$/i.test(name)) return fehler('Datenblätter müssen PDF-Dateien sein.')
    const size = Number(b.size)
    if (b.aktion === 'upload-url') {
      if (!Number.isFinite(size) || size <= 0) return fehler('Dateigröße fehlt.')
      if (size > MAX_BYTES) return fehler('Die Datei ist zu groß (höchstens 50 MB).', 413)
      const pfad = `blaetter/${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 8)}.pdf`
      const sb = createClient(url, key, { auth: { persistSession: false } })
      const { data, error } = await sb.storage.from(BUCKET).createSignedUploadUrl(pfad)
      if (error || !data?.token) { if (tabelleFehlt(error?.message ?? '')) return fehler(MIGRATION, 503); throw new Error(error?.message || 'Upload-Link konnte nicht erstellt werden.') }
      return NextResponse.json({ success: true, path: pfad, token: data.token })
    }
    if (b.aktion === 'eintragen') {
      const pfad = String(b.path ?? '')
      if (!PFAD.test(pfad)) return fehler('Ungültiger Dateipfad.')
      if (b.art !== undefined && b.art !== 'datenblatt' && b.art !== 'anleitung') return fehler('Unbekannte Art der Unterlage.')
      const art = b.art === 'anleitung' ? 'anleitung' : 'datenblatt'
      const bezeichnung = String(b.bezeichnung ?? '').trim().slice(0, 200) || name.replace(/\.pdf$/i, '')
      const zeile = { bezeichnung, file_name: name, storage_path: pfad, groesse_bytes: Number.isFinite(size) && size > 0 ? Math.round(size) : null, created_by: rolle.userId }
      const schreibe = (daten: Record<string, unknown>) => fetch(`${url}/rest/v1/datenblaetter`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(daten) })
      const res = await schreibe(art === 'anleitung' ? { ...zeile, art } : zeile)
      if (!res.ok) {
        const t = await res.text()
        if (art === 'anleitung' && /\bart\b/.test(t) && !/relation/i.test(t)) return fehler('Für Aufbau- und Verwendungsanleitungen fehlt noch das SQL phase-213-datenblaetter-art.sql (im Supabase SQL Editor ausführen).', 503)
        if (tabelleFehlt(t)) return fehler(MIGRATION, 503)
        throw new Error(t)
      }
      return NextResponse.json({ success: true })
    }
    return fehler('Unbekannte Aktion.')
  } catch (err) { return serverErrorResponse(err, 'datenblaetter/POST') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const id = req.nextUrl.searchParams.get('id') ?? ''
    if (!UUID.test(id)) return fehler('Ungültige ID.')
    const r = await fetch(`${url}/rest/v1/datenblaetter?id=eq.${id}&select=storage_path`, { headers })
    if (!r.ok) throw new Error(await r.text())
    const pfad = ((await r.json()) as Array<{ storage_path: string }>)[0]?.storage_path
    if (!pfad) return fehler('Datenblatt nicht gefunden.', 404)
    const d = await fetch(`${url}/rest/v1/datenblaetter?id=eq.${id}`, { method: 'DELETE', headers })
    if (!d.ok) throw new Error(await d.text())
    // Nachrangig: ohne Eintrag ist die Datei nicht mehr auffindbar
    await fetch(`${url}/storage/v1/object/${BUCKET}/${pfad}`, { method: 'DELETE', headers }).catch(() => undefined)
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'datenblaetter/DELETE') }
}
