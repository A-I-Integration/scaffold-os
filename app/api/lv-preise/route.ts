import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { lvSchluessel } from '@/lib/lv-vorschlag'

// ============================================================
// SCAFFOLD OS – Preisgedächtnis für Leistungsverzeichnisse (nur Admin + Disposition)
// GET                         → alle gemerkten Preise { preise: { schluessel: { preis, aktualisiert } } }
// POST { positionen: [{ kurztext, einheit, preis }] } → merkt die Preise (gleicher Schlüssel wird überschrieben)
// Gemerkt wird, wenn ein Leistungsverzeichnis als fertig markiert wird. Der Schlüssel entsteht auf dem Server (lib/lv-vorschlag.ts).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const MIGRATION = 'Die Datenbank-Erweiterung für das Preisgedächtnis fehlt noch (SQL phase-240-lv-preisgedaechtnis.sql im Supabase SQL Editor ausführen).'
const tabelleFehlt = (t: string) => /lv_preisgedaechtnis/.test(t) && /(PGRST205|schema cache|does not exist|42P01)/i.test(t)
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
const MAX_POSITIONEN = 600

export async function GET() {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const res = await fetch(`${url}/rest/v1/lv_preisgedaechtnis?select=schluessel,preis,aktualisiert&limit=5000`, { headers, cache: 'no-store' })
    if (!res.ok) {
      const t = await res.text()
      if (tabelleFehlt(t)) return NextResponse.json({ success: true, preise: {}, tabelleFehlt: true, hinweis: MIGRATION }, { headers: { 'Cache-Control': 'no-store' } })
      throw new Error(t)
    }
    const zeilen = (await res.json()) as { schluessel: string; preis: number | string; aktualisiert: string }[]
    const preise: Record<string, { preis: number; aktualisiert: string }> = {}
    for (const z of zeilen) { const p = Number(z.preis); if (z.schluessel && Number.isFinite(p) && p > 0) preise[z.schluessel] = { preis: p, aktualisiert: z.aktualisiert } }
    return NextResponse.json({ success: true, preise }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'lv-preise GET') }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))
    const liste = Array.isArray(body?.positionen) ? body.positionen : null
    if (!liste) return fehler('Es wurden keine Positionen übergeben.')
    if (liste.length > MAX_POSITIONEN) return fehler(`Zu viele Positionen auf einmal (höchstens ${MAX_POSITIONEN}).`)
    const jetzt = new Date().toISOString()
    const nachSchluessel = new Map<string, { schluessel: string; einheit: string; bezeichnung: string; preis: number; aktualisiert: string }>()
    for (const p of liste) {
      const kurztext = String(p?.kurztext ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 500)
      const einheit = String(p?.einheit ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 20)
      const preis = Math.round(Number(p?.preis) * 100) / 100
      if (!kurztext || !Number.isFinite(preis) || preis <= 0 || preis >= 10_000_000) continue
      const schluessel = lvSchluessel(kurztext, einheit)
      nachSchluessel.set(schluessel, { schluessel, einheit, bezeichnung: kurztext, preis, aktualisiert: jetzt })
    }
    const zeilen = [...nachSchluessel.values()]
    if (zeilen.length === 0) return NextResponse.json({ success: true, gemerkt: 0 })
    const res = await fetch(`${url}/rest/v1/lv_preisgedaechtnis?on_conflict=schluessel`, {
      method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(zeilen), cache: 'no-store',
    })
    if (!res.ok) {
      const t = await res.text()
      if (tabelleFehlt(t)) return fehler(MIGRATION, 503)
      throw new Error(t)
    }
    return NextResponse.json({ success: true, gemerkt: zeilen.length })
  } catch (err) { return serverErrorResponse(err, 'lv-preise POST') }
}
