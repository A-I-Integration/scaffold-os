import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { heuteBerlin, zustimmungDatumPruefen, zustimmungSpalteFehlt } from '@/lib/e-rechnung-pflicht'

// ============================================================
// SCAFFOLD OS – E-Rechnung je Kunde: Zustimmung zum PDF-Versand (Spalte customers.pdf_zustimmung_am, SQL phase-246)
// GET  ?customer_id=…                        → { success, zustimmung_am: 'JJJJ-MM-TT' | null }
// POST { customer_id, zustimmung_am }        → Datum setzen; zustimmung_am null oder leer = Zustimmung entfernen
// Nur Administrator und Disposition.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MIGRATION = 'Die Datenbank-Erweiterung fehlt noch: bitte phase-246-pdf-zustimmung.sql in Supabase ausführen.'
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const id = new URL(req.url).searchParams.get('customer_id') || ''
    if (!UUID.test(id)) return fehler('customer_id ungültig')
    const res = await fetch(`${url}/rest/v1/customers?id=eq.${id}&select=pdf_zustimmung_am&limit=1`, { headers })
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      // Spalte fehlt noch: wie „keine Zustimmung“ behandeln, der Hinweis erscheint beim Speichern
      if (zustimmungSpalteFehlt(t)) return NextResponse.json({ success: true, zustimmung_am: null, spalte_fehlt: true })
      return fehler('Kunde konnte nicht gelesen werden.', 502)
    }
    const zeile = ((await res.json()) as { pdf_zustimmung_am: string | null }[])[0]
    if (!zeile) return fehler('Kunde nicht gefunden.', 404)
    return NextResponse.json({ success: true, zustimmung_am: zeile.pdf_zustimmung_am ?? null })
  } catch (err) {
    return serverErrorResponse(err, 'kunden-erechnung/GET')
  }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = (await req.json().catch(() => null)) as { customer_id?: unknown; zustimmung_am?: unknown } | null
    const id = String(body?.customer_id ?? '')
    if (!UUID.test(id)) return fehler('customer_id ungültig')
    const roh = body?.zustimmung_am
    const wert = roh === null || roh === undefined || String(roh).trim() === '' ? null : String(roh).trim()
    if (wert !== null) {
      const f = zustimmungDatumPruefen(wert, heuteBerlin())
      if (f) return fehler(f)
    }
    const res = await fetch(`${url}/rest/v1/customers?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ pdf_zustimmung_am: wert }) })
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      if (zustimmungSpalteFehlt(t)) return fehler(MIGRATION, 409)
      return fehler('Die Zustimmung konnte nicht gespeichert werden.', 502)
    }
    const zeilen = (await res.json()) as unknown[]
    if (!zeilen.length) return fehler('Kunde nicht gefunden.', 404)
    return NextResponse.json({ success: true, zustimmung_am: wert })
  } catch (err) {
    return serverErrorResponse(err, 'kunden-erechnung/POST')
  }
}
