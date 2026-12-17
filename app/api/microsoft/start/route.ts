import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import { pruefeRolle } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { msKonfiguriert, msClientSecret, stateErzeugen, authUrl, hostErlaubt } from '@/lib/microsoft-mail'

// GET /api/microsoft/start?geteilt=1
// Büro (Admin/Disposition) verbindet das Firmenpostfach mit Microsoft.
// geteilt=1 → gemeinsames Postfach (z. B. info@) – nur Admin.
export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  const geteilt = new URL(req.url).searchParams.get('geteilt') === '1'
  const lesen = new URL(req.url).searchParams.get('lesen') === '1'
  if (geteilt && rolle.role !== 'admin') {
    return NextResponse.json({ success: false, error: 'Nur Admin darf das gemeinsame Postfach (z. B. info@) verbinden.' }, { status: 403 })
  }
  if (!msKonfiguriert()) {
    return NextResponse.json({ success: false, error: 'Die Microsoft-Anbindung ist für diese Instanz noch nicht eingerichtet (MS_CLIENT_ID / MS_CLIENT_SECRET fehlen).' }, { status: 503 })
  }
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(':')[0]
  if (!hostErlaubt(host)) {
    return NextResponse.json({ success: false, error: 'Die Microsoft-Anmeldung ist nur über die Adresse der Instanz (…scaffoldos.de) möglich.' }, { status: 400 })
  }
  const nonce = crypto.randomBytes(16).toString('hex')
  const state = stateErzeugen({ h: host, n: nonce, u: rolle.userId, g: geteilt, t: Date.now(), ...(lesen ? { l: true } : {}) }, msClientSecret()!)
  const ziel = authUrl(state, undefined, lesen)
  const res = new URL(req.url).searchParams.get('json') === '1' ? NextResponse.json({ success: true, url: ziel }) : NextResponse.redirect(ziel)
  res.cookies.set('ms_nonce', nonce, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/microsoft', maxAge: 15 * 60 })
  return res
}
