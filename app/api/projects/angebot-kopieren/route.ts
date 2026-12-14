import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { baueKopieData } from '@/lib/angebot-kopie'

// POST { quelleId, zielId } → übernimmt das Angebot (Aufmaß, Preise, Anpassungen …) des Quellprojekts ins Zielprojekt.
// Nur Büro (admin, disponent): enthält Preise. Das Zielprojekt behält Kunde, Adresse, Ansprechpartner, Termine und Nummern.
// Nur in ein Zielprojekt, dessen Angebot noch nicht versendet oder angenommen ist.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const ROLLEN = ['admin', 'disponent']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function rolle(): Promise<string | null> {
  try {
    const sb = await createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return null
    const { data: p } = await sb.from('profiles').select('role').eq('id', user.id).single()
    return p?.role || null
  } catch { return null }
}

const laden = async (id: string) => {
  const r = await fetch(`${url}/rest/v1/projects?id=eq.${id}&select=id,data,status`, { headers })
  if (!r.ok) return null
  const rows = await r.json()
  return Array.isArray(rows) && rows[0] ? rows[0] as { id: string; data: Record<string, unknown> | null; status: string | null } : null
}

export async function POST(req: NextRequest) {
  const r = await rolle()
  if (!r) return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 })
  if (!ROLLEN.includes(r)) return NextResponse.json({ success: false, error: 'Nur Admin und Disposition dürfen ein Angebot kopieren.' }, { status: 403 })
  try {
    const body = await req.json()
    const quelleId = String(body?.quelleId ?? ''), zielId = String(body?.zielId ?? '')
    if (!UUID.test(quelleId) || !UUID.test(zielId) || quelleId === zielId) {
      return NextResponse.json({ success: false, error: 'Quell- und Zielprojekt müssen verschieden und gültig sein.' }, { status: 400 })
    }
    const [q, z] = await Promise.all([laden(quelleId), laden(zielId)])
    if (!q) return NextResponse.json({ success: false, error: 'Das Quellprojekt wurde nicht gefunden.' }, { status: 404 })
    if (!z) return NextResponse.json({ success: false, error: 'Das neue Projekt wurde nicht gefunden.' }, { status: 404 })
    const st = z.data?.angebotsStatus
    if (st === 'versendet' || st === 'angenommen') {
      return NextResponse.json({ success: false, error: 'Im neuen Projekt gibt es schon ein versendetes oder angenommenes Angebot. Es wird nicht überschrieben.' }, { status: 409 })
    }
    const { data, kopierteFelder } = baueKopieData(q.data, z.data)
    const up = await fetch(`${url}/rest/v1/projects?id=eq.${zielId}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ data }) })
    if (!up.ok) return NextResponse.json({ success: false, error: 'Das Angebot konnte nicht kopiert werden.' }, { status: 500 })
    return NextResponse.json({ success: true, kopierteFelder })
  } catch {
    return NextResponse.json({ success: false, error: 'Das Angebot konnte nicht kopiert werden.' }, { status: 500 })
  }
}
