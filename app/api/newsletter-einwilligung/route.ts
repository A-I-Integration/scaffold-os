import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { heuteBerlin, zustimmungDatumPruefen } from '@/lib/e-rechnung-pflicht'

// ============================================================
// SCAFFOLD OS – Newsletter-Einwilligung je Kunde (Spalten customers.newsletter_*, SQL phase-248)
// GET  ?customer_id=…   → { success, einwilligung_am: 'JJJJ-MM-TT' | null, abgemeldet_am: ISO | null }
// POST { customer_id, einwilligung_am }                → Datum der Einwilligung setzen; null/leer = entfernen
//      { customer_id, einwilligung_am, wieder_anmelden: true } → nötig, wenn sich der Kunde abgemeldet hatte (neue Einwilligung des Kunden)
// Nur Administrator und Disposition.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MIGRATION = 'Die Datenbank-Erweiterung fehlt noch: bitte phase-248-newsletter.sql in Supabase ausführen.'
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const spalteFehlt = (t: string) => /newsletter_/.test(t) && /(does not exist|schema cache|column|42703|PGRST2)/i.test(t)

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const id = req.nextUrl.searchParams.get('customer_id') || ''
    if (!UUID.test(id)) return fehler('customer_id ungültig')
    const res = await fetch(`${url}/rest/v1/customers?id=eq.${id}&select=newsletter_einwilligung_am,newsletter_abgemeldet_am&limit=1`, { headers })
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      if (spalteFehlt(t)) return NextResponse.json({ success: true, einwilligung_am: null, abgemeldet_am: null, spalte_fehlt: true })
      return fehler('Kunde konnte nicht gelesen werden.', 502)
    }
    const z = ((await res.json()) as { newsletter_einwilligung_am: string | null; newsletter_abgemeldet_am: string | null }[])[0]
    if (!z) return fehler('Kunde nicht gefunden.', 404)
    return NextResponse.json({ success: true, einwilligung_am: z.newsletter_einwilligung_am, abgemeldet_am: z.newsletter_abgemeldet_am })
  } catch (err) {
    return serverErrorResponse(err, 'newsletter-einwilligung/GET')
  }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = (await req.json().catch(() => null)) as { customer_id?: unknown; einwilligung_am?: unknown; wieder_anmelden?: unknown } | null
    const id = String(body?.customer_id ?? '')
    if (!UUID.test(id)) return fehler('customer_id ungültig')
    const roh = body?.einwilligung_am
    const wert = roh === null || roh === undefined || String(roh).trim() === '' ? null : String(roh).trim()
    if (wert !== null) {
      const f = zustimmungDatumPruefen(wert, heuteBerlin())
      if (f) return fehler(f.replace('Die Zustimmung', 'Die Einwilligung'))
    }
    const ex = await fetch(`${url}/rest/v1/customers?id=eq.${id}&select=newsletter_abgemeldet_am&limit=1`, { headers })
    if (!ex.ok) {
      const t = await ex.text().catch(() => '')
      if (spalteFehlt(t)) return fehler(MIGRATION, 409)
      return fehler('Kunde konnte nicht gelesen werden.', 502)
    }
    const alt = ((await ex.json()) as { newsletter_abgemeldet_am: string | null }[])[0]
    if (!alt) return fehler('Kunde nicht gefunden.', 404)

    const patch: Record<string, unknown> = { newsletter_einwilligung_am: wert }
    if (alt.newsletter_abgemeldet_am && wert !== null) {
      if (body?.wieder_anmelden !== true) return fehler('Dieser Kunde hat sich abgemeldet. Bitte nur mit einer neuen Einwilligung des Kunden wieder anmelden.', 409)
      patch.newsletter_abgemeldet_am = null
    }
    const res = await fetch(`${url}/rest/v1/customers?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(patch) })
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      if (spalteFehlt(t)) return fehler(MIGRATION, 409)
      return fehler('Die Einwilligung konnte nicht gespeichert werden.', 502)
    }
    if (!((await res.json()) as unknown[]).length) return fehler('Kunde nicht gefunden.', 404)
    return NextResponse.json({ success: true, einwilligung_am: wert, abgemeldet_am: patch.newsletter_abgemeldet_am === null ? null : alt.newsletter_abgemeldet_am })
  } catch (err) {
    return serverErrorResponse(err, 'newsletter-einwilligung/POST')
  }
}
