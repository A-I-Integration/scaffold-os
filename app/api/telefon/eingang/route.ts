import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { serverErrorResponse } from '@/lib/auth'
import { pruefeAnruf } from '@/lib/telefon-anruf'
import { TELEFON_MIGRATION, telefonTabelleFehlt, verarbeiteAnruf } from '@/lib/telefon-server'

// ============================================================
// SCAFFOLD OS – Eingang für den Telefondienst (Server zu Server)
// POST mit „Authorization: Bearer <TELEFON_SECRET>“. Ohne gesetztes Secret ist der Eingang abgeschaltet.
// ============================================================

function berechtigt(kopf: string | null, secret: string): boolean {
  const a = Buffer.from(kopf ?? '')
  const b = Buffer.from(`Bearer ${secret}`)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(req: NextRequest) {
  const secret = process.env.TELEFON_SECRET ?? ''
  if (secret.length < 32) return NextResponse.json({ success: false, error: 'Der Telefon-Eingang ist nicht eingerichtet.' }, { status: 503 })
  if (!berechtigt(req.headers.get('authorization'), secret)) return NextResponse.json({ success: false, error: 'Nicht berechtigt.' }, { status: 401 })
  try {
    const p = pruefeAnruf(await req.json().catch(() => null), new Date().toISOString())
    if ('fehler' in p) return NextResponse.json({ success: false, error: p.fehler }, { status: 400 })
    return NextResponse.json({ success: true, ...(await verarbeiteAnruf(p.wert)) })
  } catch (err) {
    if (telefonTabelleFehlt(String((err as Error)?.message))) return NextResponse.json({ success: false, error: TELEFON_MIGRATION }, { status: 503 })
    return serverErrorResponse(err, 'telefon/eingang')
  }
}
