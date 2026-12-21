import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { anzeigeNameVon } from '@/lib/anfrage-stand'
import { pruefeNotiz, type KundenNotiz } from '@/lib/kunden-notizen'

// ============================================================
// SCAFFOLD OS – Gesprächs- und Telefonnotizen je Kunde (Kundenakte → Reiter „Kunde“)
// GET    ?customer_id=…                       → alle Notizen des Kunden, neueste zuerst
// GET    ?customer_id=…&project_id=…          → nur die Notizen dieser Baustelle
// POST   { customer_id, art, datum?, text, project_id?, kontakt_id? } → anlegen (Verfasser = angemeldete Person)
// PATCH  { id, art?, datum?, text?, project_id?, kontakt_id? }         → ändern
// DELETE ?id=…                                → löschen
// Rollen: Admin und Disposition (wie /api/kunden). Daten nur über die Service-Rolle; RLS ohne Richtlinien.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MIGRATION = 'Die Datenbank-Erweiterung für Kundennotizen fehlt noch (SQL phase-225-kunden-notizen.sql im Supabase SQL Editor ausführen).'
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const tabelleFehlt = (t: string) => /kunden_notizen|relation|does not exist|schema cache/i.test(t)
const SPALTEN = 'id,customer_id,project_id,kontakt_id,art,datum,text,verfasser_id,verfasser_name,created_at,updated_at'

async function verfasserName(userId: string): Promise<string> {
  try {
    const r = await fetch(`${url}/rest/v1/profiles?id=eq.${userId}&select=full_name,email`, { headers })
    const p = r.ok ? (await r.json())?.[0] : null
    return anzeigeNameVon(p?.full_name, p?.email)
  } catch { return '' }
}

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const kundeId = req.nextUrl.searchParams.get('customer_id') ?? ''
    const projektId = req.nextUrl.searchParams.get('project_id')
    if (!UUID.test(kundeId)) return fehler('Ungültige Kunden-ID.')
    if (projektId && !UUID.test(projektId)) return fehler('Ungültige Baustellen-ID.')
    const filter = projektId ? `&project_id=eq.${projektId}` : ''
    const res = await fetch(`${url}/rest/v1/kunden_notizen?customer_id=eq.${kundeId}${filter}&select=${SPALTEN}&order=datum.desc,created_at.desc&limit=1000`, { headers })
    if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    return NextResponse.json({ success: true, notizen: (await res.json()) as KundenNotiz[] })
  } catch (err) { return serverErrorResponse(err, 'kunden-notizen/GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const b = await req.json().catch(() => null)
    if (!b || typeof b !== 'object') return fehler('Ungültige Anfrage.')
    const kunde = String((b as { customer_id?: unknown }).customer_id ?? '')
    if (!UUID.test(kunde)) return fehler('Ungültige Kunden-ID.')
    const p = pruefeNotiz(b, new Date().toISOString())
    if (!p.ok) return fehler(p.fehler)
    const zeile = { customer_id: kunde, ...p.wert, verfasser_id: rolle.userId, verfasser_name: await verfasserName(rolle.userId) }
    const res = await fetch(`${url}/rest/v1/kunden_notizen`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(zeile) })
    if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    const rows = (await res.json()) as KundenNotiz[]
    return NextResponse.json({ success: true, notiz: rows[0] })
  } catch (err) { return serverErrorResponse(err, 'kunden-notizen/POST') }
}

export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const b = await req.json().catch(() => null)
    if (!b || typeof b !== 'object' || !UUID.test(String((b as { id?: unknown }).id ?? ''))) return fehler('Ungültige ID.')
    const id = String((b as { id: string }).id)
    // Vorhandene Notiz laden, damit Felder, die nicht mitgeschickt werden, erhalten bleiben
    const cur = await fetch(`${url}/rest/v1/kunden_notizen?id=eq.${id}&select=${SPALTEN}`, { headers })
    if (!cur.ok) { const t = await cur.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    const alt = ((await cur.json()) as KundenNotiz[])[0]
    if (!alt) return fehler('Notiz nicht gefunden.', 404)
    const o = b as Record<string, unknown>
    const p = pruefeNotiz({ art: o.art ?? alt.art, datum: o.datum ?? alt.datum, text: o.text ?? alt.text, project_id: o.project_id !== undefined ? o.project_id : alt.project_id, kontakt_id: o.kontakt_id !== undefined ? o.kontakt_id : alt.kontakt_id }, alt.datum)
    if (!p.ok) return fehler(p.fehler)
    const res = await fetch(`${url}/rest/v1/kunden_notizen?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ ...p.wert, updated_at: new Date().toISOString() }) })
    if (!res.ok) throw new Error(await res.text())
    const rows = (await res.json()) as KundenNotiz[]
    return NextResponse.json({ success: true, notiz: rows[0] })
  } catch (err) { return serverErrorResponse(err, 'kunden-notizen/PATCH') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const id = req.nextUrl.searchParams.get('id') ?? ''
    if (!UUID.test(id)) return fehler('Ungültige ID.')
    const d = await fetch(`${url}/rest/v1/kunden_notizen?id=eq.${id}`, { method: 'DELETE', headers: { ...headers, Prefer: 'return=representation' } })
    if (!d.ok) { const t = await d.text(); if (tabelleFehlt(t)) return fehler(MIGRATION, 503); throw new Error(t) }
    const rows = (await d.json()) as unknown[]
    if (!rows.length) return fehler('Notiz nicht gefunden.', 404)
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'kunden-notizen/DELETE') }
}
