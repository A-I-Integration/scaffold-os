import { NextRequest, NextResponse } from 'next/server'
import { msClientSecret, stateLesen, hostErlaubt } from '@/lib/microsoft-mail'

// GET /api/microsoft/callback – zentrale Rückkehr-Adresse der Microsoft-App.
// Prüft den signierten state und leitet den Browser an die Instanz zurück,
// von der die Anmeldung ausging. Es werden NUR Hosts der eigenen Domain
// (…scaffoldos.de) akzeptiert – keine offene Weiterleitung.
export async function GET(req: NextRequest) {
  const u = new URL(req.url)
  const secret = msClientSecret()
  const state = u.searchParams.get('state') || ''
  const s = secret ? stateLesen(state, secret) : null
  if (!s || !hostErlaubt(s.h)) {
    return new NextResponse('Ungültige oder abgelaufene Anmeldung. Bitte in SCAFFOLD OS unter „Meine E-Mail" erneut starten.', { status: 400 })
  }
  const ziel = new URL(`https://${s.h}/api/microsoft/abschluss`)
  for (const k of ['code', 'state', 'error', 'error_description']) {
    const v = u.searchParams.get(k)
    if (v) ziel.searchParams.set(k, v.slice(0, 4000))
  }
  return NextResponse.redirect(ziel)
}
