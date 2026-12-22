import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { pruefeNeuesPasswort, darfPasswortSetzen } from '@/lib/passwort'

// ============================================================
// SCAFFOLD OS – Passwort eines bestehenden Zugangs neu setzen (Admin; Disposition nur für Mitarbeiter, Lager, Bauleitung)
//
// GET  → Liste der Zugänge (Name, E-Mail, Rolle) zur Auswahl
// POST { user_id, password } → neues Passwort setzen
//
// Für den Fall, dass die Mail „Passwort vergessen“ nicht ankommt oder der Zugang nur einen Benutzernamen hat.
// Die Disposition darf nur Zugänge von Mitarbeitern, Lager und Bauleitung neu setzen, nie Admin oder Disposition:
// sonst könnte sie das Passwort eines Admins setzen und sich so dessen Rechte holen.
// Ein bestehendes Passwort lässt sich nicht anzeigen: Supabase speichert nur den Hash. Gesehen wird nur das neue, einmalig.
// Das Passwort wird nirgends gespeichert oder protokolliert; Supabase legt nur den Hash ab.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
interface Profil { id: string; full_name: string | null; email: string | null; role: string | null }

export async function GET() {
  const r = await pruefeRolle(['admin', 'disponent'])
  if (!r.ok) return r.response
  try {
    const res = await fetch(`${url}/rest/v1/profiles?select=id,full_name,email,role&order=full_name.asc&limit=1000`, { headers })
    if (!res.ok) throw new Error(await res.text())
    // Wohnadresse aus dem Mitarbeiterstamm für den Brief (nur Admin; ohne Eintrag oder bei Fehler bleibt sie leer)
    const adressen = new Map<string, string>()
    if (r.role === 'admin') {
      try {
        const e = await fetch(`${url}/rest/v1/employees?select=user_id,home_address&user_id=not.is.null&limit=2000`, { headers })
        if (e.ok) for (const x of (await e.json()) as { user_id: string; home_address: string | null }[]) if (x.user_id && x.home_address) adressen.set(x.user_id, x.home_address)
      } catch { /* ohne Adressen weiter */ }
    }
    const profile = (await res.json()) as Profil[]
    // Aktive Mitarbeiter ohne Zugang: stehen im Personalstamm, haben aber keinen Login (für den Serienbrief nur zur Anzeige)
    let ohneZugang: string[] = []
    try {
      const e = await fetch(`${url}/rest/v1/employees?select=first_name,last_name,user_id,status&or=(status.is.null,status.eq.active)&order=last_name.asc&limit=2000`, { headers })
      if (e.ok) {
        const mitLogin = new Set(profile.map((p) => p.id))
        ohneZugang = ((await e.json()) as { first_name: string | null; last_name: string | null; user_id: string | null }[]).filter((x) => !x.user_id || !mitLogin.has(x.user_id)).map((x) => [x.first_name, x.last_name].filter(Boolean).join(' ')).filter(Boolean)
      }
    } catch { /* ohne diese Anzeige weiter */ }
    const zugaenge = profile.filter((p) => p.id === r.userId && r.role === 'admin' || darfPasswortSetzen(r.role, p.role)).map((p) => ({ id: p.id, name: p.full_name || '', email: p.email || '', rolle: p.role || '', ich: p.id === r.userId, adresse: adressen.get(p.id) || '' }))
    return NextResponse.json({ success: true, zugaenge, ohneZugang }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'admin/users/passwort GET') }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(['admin', 'disponent'])
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))
    const userId = String(body?.user_id || '')
    if (!UUID.test(userId)) return fehler('Bitte einen Zugang auswählen.')
    const p = pruefeNeuesPasswort(body?.password)
    if (!p.ok) return fehler(p.fehler)
    // Nur Zugänge dieses Betriebs (mit Profil)
    const pRes = await fetch(`${url}/rest/v1/profiles?id=eq.${userId}&select=id,email,role`, { headers })
    if (!pRes.ok) throw new Error(await pRes.text())
    const profil = ((await pRes.json()) as Profil[])[0]
    if (!profil) return fehler('Zugang nicht gefunden.', 404)
    if (!darfPasswortSetzen(r.role, profil.role)) return fehler('Dieses Passwort darf nur ein Admin neu setzen.', 403)
    const up = await fetch(`${url}/auth/v1/admin/users/${userId}`, { method: 'PUT', headers, body: JSON.stringify({ password: p.passwort }) })
    if (!up.ok) {
      const j = await up.json().catch(() => ({} as Record<string, unknown>))
      const grund = String(j.msg || j.message || j.error_description || '').slice(0, 200)
      return fehler(`Das Passwort konnte nicht gesetzt werden${grund ? `: ${grund}` : '.'}`, up.status === 404 ? 404 : 400)
    }
    return NextResponse.json({ success: true, email: profil.email || '' })
  } catch (err) { return serverErrorResponse(err, 'admin/users/passwort POST') }
}
