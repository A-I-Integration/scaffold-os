import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { serverErrorResponse, pruefeRolle } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { anzeigeNameVon } from '@/lib/anfrage-stand'
import { baueBesichtigung, besichtigungenAusData, setzeBesichtigung, entferneBesichtigung } from '@/lib/besichtigung'
import { merkeBearbeiter } from '@/lib/projekt-bearbeiter'

// ============================================================
// SCAFFOLD OS – Besichtigungsprotokoll an der Anfrage
// POST   /api/anfragen/[projektId]/besichtigung  { protokoll }  → neu anlegen oder (mit id) ändern
// DELETE /api/anfragen/[projektId]/besichtigung?id=<uuid>        → Protokoll entfernen
// Speichert projects.data.besichtigungen; übrige Projektdaten bleiben unverändert. Admin, Disposition und Bauleitung. Keine Schema-Änderung.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f-]{36}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })

async function ladeData(projektId: string): Promise<Record<string, unknown> | null> {
  const cur = await fetch(`${url}/rest/v1/projects?id=eq.${projektId}&select=data`, { headers })
  if (!cur.ok) throw new Error(await cur.text())
  const rows = await cur.json()
  if (!rows?.length) return null
  let data = rows[0].data
  if (typeof data === 'string') { try { data = JSON.parse(data) } catch { data = {} } }
  return data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
}

async function speichere(projektId: string, data: Record<string, unknown>, liste: unknown) {
  const up = await fetch(`${url}/rest/v1/projects?id=eq.${projektId}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ data: { ...data, besichtigungen: liste } }) })
  if (!up.ok) throw new Error(await up.text())
}

async function wer(userId: string): Promise<string> {
  const prRes = await fetch(`${url}/rest/v1/profiles?id=eq.${userId}&select=full_name,email`, { headers })
  const pr = prRes.ok ? (await prRes.json())?.[0] : null
  return anzeigeNameVon(pr?.full_name, pr?.email)
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ projektId: string }> }) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO_BAULEITER)
  if (!rolle.ok) return rolle.response
  const { projektId } = await params
  try {
    if (!UUID.test(projektId)) return fehler('Ungültige Anfrage-ID.')
    const body = await req.json().catch(() => null)
    const name = await wer(rolle.userId)
    const e = baueBesichtigung((body as { protokoll?: unknown } | null)?.protokoll, name, new Date().toISOString(), randomUUID())
    if (!e.ok) return fehler(e.fehler)
    const data = await ladeData(projektId)
    if (!data) return fehler('Anfrage nicht gefunden.', 404)
    const neu = setzeBesichtigung(besichtigungenAusData(data), e.wert)
    await speichere(projektId, data, neu)
    await merkeBearbeiter(projektId, name)
    return NextResponse.json({ success: true, protokoll: e.wert, besichtigungen: neu })
  } catch (err) { return serverErrorResponse(err) }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ projektId: string }> }) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO_BAULEITER)
  if (!rolle.ok) return rolle.response
  const { projektId } = await params
  try {
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!UUID.test(projektId) || !UUID.test(id)) return fehler('Ungültige ID.')
    const data = await ladeData(projektId)
    if (!data) return fehler('Anfrage nicht gefunden.', 404)
    const neu = entferneBesichtigung(besichtigungenAusData(data), id)
    await speichere(projektId, data, neu)
    await merkeBearbeiter(projektId, await wer(rolle.userId))
    return NextResponse.json({ success: true, besichtigungen: neu })
  } catch (err) { return serverErrorResponse(err) }
}
