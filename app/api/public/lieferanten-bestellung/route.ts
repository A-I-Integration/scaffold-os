import { NextRequest, NextResponse } from 'next/server'
import { serverErrorResponse } from '@/lib/auth'
import { TOKEN_MUSTER } from '@/lib/ansicht-link'
import { darfAntworten, linkZustand, oeffentlicheSicht, pruefeAntwort, type Bestellung } from '@/lib/lieferanten-bestellung'

// ============================================================
// SCAFFOLD OS – Bestellung beim Lieferanten (öffentlich, ohne Login)
//
// GET  ?token=…  → die EINE Bestellung zum Token: Gerät, Anzahl, Wunschtermin, Lieferadresse, Besteller
// POST { token, entscheidung: 'bestaetigt'|'abgelehnt', name, liefertermin?, geraete_nr?, preis?, einheit?, hinweis? }
//
// Zugriff nur über den unerratbaren Token. Es werden weder Kundenname noch interne IDs,
// Preise des Betriebs oder andere Baustellen ausgegeben. Stornierte und abgelaufene Links
// zeigen nur noch ihren Zustand und nehmen keine Antwort mehr an.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const NICHT_GEFUNDEN = 'Dieser Link ist ungültig.'
const kein_cache = { 'Cache-Control': 'no-store' }
const nein = (status = 404, m = NICHT_GEFUNDEN) => NextResponse.json({ success: false, error: m }, { status, headers: kein_cache })

async function zuToken(token: string): Promise<Bestellung | null> {
  const r = await fetch(`${url}/rest/v1/lieferanten_bestellungen?token=eq.${token}&select=*`, { headers })
  if (!r.ok) throw new Error(await r.text())
  return ((await r.json()) as Bestellung[])[0] || null
}

async function sicht(b: Bestellung) {
  const [pRes, cRes] = await Promise.all([
    fetch(`${url}/rest/v1/projects?id=eq.${b.project_id}&select=adresse`, { headers }),
    fetch(`${url}/rest/v1/company_settings?select=company_name,zip,city,phone&limit=1`, { headers }),
  ])
  const adresse = pRes.ok ? ((await pRes.json()) as { adresse: string | null }[])[0]?.adresse ?? null : null
  const cs = cRes.ok ? ((await cRes.json()) as Record<string, string | null>[])[0] ?? {} : {}
  return oeffentlicheSicht(b, adresse, { name: cs.company_name || null, ort: [cs.zip, cs.city].filter(Boolean).join(' ') || null, telefon: cs.phone || null })
}

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get('token') || ''
    if (!TOKEN_MUSTER.test(token)) return nein()
    const b = await zuToken(token)
    if (!b) return nein()
    return NextResponse.json({ success: true, ...(await sicht(b)) }, { headers: kein_cache })
  } catch (err) { return serverErrorResponse(err, 'public/lieferanten-bestellung GET') }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const token = String(body?.token || '')
    if (!TOKEN_MUSTER.test(token)) return nein()
    const b = await zuToken(token)
    if (!b) return nein()
    const z = linkZustand(b)
    if (!darfAntworten(z)) return nein(409, z === 'storniert' ? 'Diese Bestellung wurde storniert.' : 'Dieser Link ist abgelaufen. Bitte melden Sie sich beim Besteller.')
    const a = pruefeAntwort(body)
    if (!a.ok) return nein(400, a.fehler)
    // status=neq.storniert: eine Stornierung in der Zwischenzeit gewinnt
    const up = await fetch(`${url}/rest/v1/lieferanten_bestellungen?id=eq.${b.id}&status=neq.storniert`, {
      method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({ ...a.werte, antwort_am: new Date().toISOString() }),
    })
    if (!up.ok) throw new Error(await up.text())
    const neu = ((await up.json()) as Bestellung[])[0]
    if (!neu) return nein(409, 'Diese Bestellung wurde storniert.')
    return NextResponse.json({ success: true, ...(await sicht(neu)) }, { headers: kein_cache })
  } catch (err) { return serverErrorResponse(err, 'public/lieferanten-bestellung POST') }
}
