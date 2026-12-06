import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { verschluesseln } from '@/lib/email-crypto'
import { msClientSecret, stateLesen, codeTauschen, profilLesen } from '@/lib/microsoft-mail'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }

// GET /api/microsoft/abschluss – Ende der Anmeldung auf der Instanz:
// state + Cookie + angemeldeten Nutzer prüfen, Code gegen Tokens tauschen,
// Refresh-Token verschlüsselt in email_accounts ablegen.
export async function GET(req: NextRequest) {
  const zurueck = (qs: string) => {
    const r = NextResponse.redirect(new URL(`/meine-email?${qs}`, req.url))
    r.cookies.set('ms_nonce', '', { path: '/api/microsoft', maxAge: 0 })
    return r
  }
  try {
    const u = new URL(req.url)
    if (u.searchParams.get('error')) {
      return zurueck('microsoft=abgebrochen&grund=' + encodeURIComponent(String(u.searchParams.get('error_description') || u.searchParams.get('error')).slice(0, 200)))
    }
    const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
    if (!rolle.ok) return rolle.response
    const secret = msClientSecret()
    const s = secret ? stateLesen(u.searchParams.get('state') || '', secret) : null
    const nonce = req.cookies.get('ms_nonce')?.value
    const code = u.searchParams.get('code')
    if (!s || !nonce || s.n !== nonce || s.u !== rolle.userId || !code) {
      return zurueck('microsoft=fehler&grund=' + encodeURIComponent('Anmeldung ungültig oder abgelaufen. Bitte erneut verbinden.'))
    }
    if (s.g && rolle.role !== 'admin') return zurueck('microsoft=fehler&grund=' + encodeURIComponent('Nur Admin darf das gemeinsame Postfach verbinden.'))

    const token = await codeTauschen(code)
    if (!token.refresh_token) throw new Error('Microsoft hat keinen Dauer-Zugriff (offline_access) freigegeben.')
    const profil = await profilLesen(token.access_token)

    // vorhandene Verbindung derselben Adresse ersetzen
    const filter = s.g ? `employee_id=is.null&email_address=eq.${encodeURIComponent(profil.adresse)}` : `employee_id=eq.${rolle.userId}`
    await fetch(`${url}/rest/v1/email_accounts?${filter}`, { method: 'DELETE', headers })
    const res = await fetch(`${url}/rest/v1/email_accounts`, {
      method: 'POST', headers,
      body: JSON.stringify({
        employee_id: s.g ? null : rolle.userId,
        bezeichnung: s.g ? profil.adresse : null,
        email_address: profil.adresse,
        provider: 'microsoft',
        ms_refresh_token: verschluesseln(token.refresh_token),
      }),
    })
    if (!res.ok) throw new Error(await res.text())
    return zurueck('microsoft=ok')
  } catch (e: any) {
    console.error('[Microsoft-Anbindung] Abschluss fehlgeschlagen:', e?.message)
    return zurueck('microsoft=fehler&grund=' + encodeURIComponent(String(e?.message || 'Unbekannter Fehler').slice(0, 200)))
  }
}
