import { NextRequest, NextResponse } from 'next/server'
import { serverErrorResponse, pruefeRolle } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { anzeigeNameVon, baueAnfrageStand } from '@/lib/anfrage-stand'
import { merkeBearbeiter } from '@/lib/projekt-bearbeiter'

// ============================================================
// SCAFFOLD OS – Bearbeitungsstand einer Anfrage setzen
// POST /api/anfragen/[projektId]/stand  { stand: 'eingegangen' | 'in_bearbeitung' | 'angebot_versendet' }
// Speichert projects.data.anfrageStand = { stand, von (Name der angemeldeten Person), am }. Die übrigen Projektdaten bleiben unverändert (nur dieser Schlüssel wird ersetzt).
// Nur Admin und Disposition. Keine Schema-Änderung.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f-]{36}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })

export async function POST(req: NextRequest, { params }: { params: Promise<{ projektId: string }> }) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  const { projektId } = await params
  try {
    if (!UUID.test(projektId)) return fehler('Ungültige Anfrage-ID.')
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') return fehler('Ungültige Anfrage.')

    // Name der Person aus dem Profil
    const prRes = await fetch(`${url}/rest/v1/profiles?id=eq.${rolle.userId}&select=full_name,email`, { headers })
    const pr = prRes.ok ? (await prRes.json())?.[0] : null
    const wer = anzeigeNameVon(pr?.full_name, pr?.email)

    const e = baueAnfrageStand((body as { stand?: unknown }).stand, wer, new Date().toISOString())
    if (!e.ok) return fehler(e.fehler)

    const cur = await fetch(`${url}/rest/v1/projects?id=eq.${projektId}&select=data`, { headers })
    if (!cur.ok) throw new Error(await cur.text())
    const rows = await cur.json()
    if (!rows?.length) return fehler('Anfrage nicht gefunden.', 404)
    let data = rows[0].data
    if (typeof data === 'string') { try { data = JSON.parse(data) } catch { data = {} } }
    const neu = { ...(data && typeof data === 'object' ? data : {}), anfrageStand: e.wert }
    const up = await fetch(`${url}/rest/v1/projects?id=eq.${projektId}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ data: neu }) })
    if (!up.ok) throw new Error(await up.text())
    await merkeBearbeiter(projektId, wer)
    return NextResponse.json({ success: true, stand: e.wert })
  } catch (err) {
    return serverErrorResponse(err)
  }
}
