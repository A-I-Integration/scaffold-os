import { NextRequest, NextResponse } from 'next/server'
import { oeffentlichRateLimitPruefen } from '@/lib/rate-limit'
import { istUuid } from '@/lib/newsletter'

// ============================================================
// SCAFFOLD OS – Newsletter-Abmeldung (ÖFFENTLICH, ohne Login; nur der Schlüssel aus dem Link zählt)
// GET  ?t=<token>  → { success, gueltig } prüft nur, ob der Link passt (ändert nichts, damit Vorab-Prüfungen von Mailprogrammen nicht abmelden)
// POST { t }       → meldet ab (setzt customers.newsletter_abgemeldet_am); mehrfaches Abmelden ist unschädlich
// Gibt nie Kundendaten zurück.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const nein = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })

export async function GET(req: NextRequest) {
  const rl = oeffentlichRateLimitPruefen(req, 'newsletter-abmeldung-get', { max: 30, fensterMs: 10 * 60_000 })
  if (!rl.ok) return rl.response
  const t = req.nextUrl.searchParams.get('t') || ''
  if (!istUuid(t)) return NextResponse.json({ success: true, gueltig: false })
  try {
    const res = await fetch(`${url}/rest/v1/customers?newsletter_token=eq.${t}&select=id&limit=1`, { headers })
    if (!res.ok) return NextResponse.json({ success: true, gueltig: false })
    return NextResponse.json({ success: true, gueltig: ((await res.json()) as unknown[]).length > 0 })
  } catch {
    return NextResponse.json({ success: true, gueltig: false })
  }
}

export async function POST(req: NextRequest) {
  const rl = oeffentlichRateLimitPruefen(req, 'newsletter-abmeldung', { max: 10, fensterMs: 10 * 60_000 })
  if (!rl.ok) return rl.response
  try {
    const body = (await req.json().catch(() => null)) as { t?: unknown } | null
    const t = String(body?.t ?? '')
    if (!istUuid(t)) return nein('Der Abmelde-Link ist ungültig.')
    // nur setzen, wenn noch nicht abgemeldet (das erste Abmeldedatum bleibt erhalten)
    const res = await fetch(`${url}/rest/v1/customers?newsletter_token=eq.${t}&newsletter_abgemeldet_am=is.null`, {
      method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ newsletter_abgemeldet_am: new Date().toISOString() }),
    })
    if (!res.ok) return nein('Die Abmeldung war gerade nicht möglich. Bitte später erneut versuchen.', 502)
    // Auch wenn der Link zu niemandem passt oder schon abgemeldet war, gleiche Antwort (verrät nichts über Kunden)
    return NextResponse.json({ success: true })
  } catch {
    return nein('Die Abmeldung war gerade nicht möglich. Bitte später erneut versuchen.', 500)
  }
}
