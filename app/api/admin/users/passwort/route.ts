import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { pruefeNeuesPasswort } from '@/lib/passwort'

// ============================================================
// SCAFFOLD OS – Passwort eines bestehenden Zugangs neu setzen (NUR Admin)
//
// GET  → Liste der Zugänge (Name, E-Mail, Rolle) zur Auswahl
// POST { user_id, password } → neues Passwort setzen
//
// Für den Fall, dass die Mail „Passwort vergessen“ nicht ankommt. Bewusst nur Admin:
// die Disposition könnte sonst das Passwort eines Admins setzen und sich so dessen Rechte holen.
// Das Passwort wird nirgends gespeichert oder protokolliert; Supabase legt nur den Hash ab.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
interface Profil { id: string; full_name: string | null; email: string | null; role: string | null }

export async function GET() {
  const r = await pruefeRolle(['admin'])
  if (!r.ok) return r.response
  try {
    const res = await fetch(`${url}/rest/v1/profiles?select=id,full_name,email,role&order=full_name.asc&limit=1000`, { headers })
    if (!res.ok) throw new Error(await res.text())
    const zugaenge = ((await res.json()) as Profil[]).map((p) => ({ id: p.id, name: p.full_name || '', email: p.email || '', rolle: p.role || '', ich: p.id === r.userId }))
    return NextResponse.json({ success: true, zugaenge }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'admin/users/passwort GET') }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(['admin'])
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))
    const userId = String(body?.user_id || '')
    if (!UUID.test(userId)) return fehler('Bitte einen Zugang auswählen.')
    const p = pruefeNeuesPasswort(body?.password)
    if (!p.ok) return fehler(p.fehler)
    // Nur Zugänge dieses Betriebs (mit Profil)
    const pRes = await fetch(`${url}/rest/v1/profiles?id=eq.${userId}&select=id,email`, { headers })
    if (!pRes.ok) throw new Error(await pRes.text())
    const profil = ((await pRes.json()) as Profil[])[0]
    if (!profil) return fehler('Zugang nicht gefunden.', 404)
    const up = await fetch(`${url}/auth/v1/admin/users/${userId}`, { method: 'PUT', headers, body: JSON.stringify({ password: p.passwort }) })
    if (!up.ok) {
      const j = await up.json().catch(() => ({} as Record<string, unknown>))
      const grund = String(j.msg || j.message || j.error_description || '').slice(0, 200)
      return fehler(`Das Passwort konnte nicht gesetzt werden${grund ? `: ${grund}` : '.'}`, up.status === 404 ? 404 : 400)
    }
    return NextResponse.json({ success: true, email: profil.email || '' })
  } catch (err) { return serverErrorResponse(err, 'admin/users/passwort POST') }
}
