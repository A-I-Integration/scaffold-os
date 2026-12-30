import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { serverErrorResponse } from '@/lib/auth'
import { pruefeAnruf } from '@/lib/telefon-anruf'
import { baueAnweisung, begruessungFuer, leseRegeln } from '@/lib/telefon-regeln'
import { firmenName, ladeRegelZeile, TELEFON_MIGRATION, telefonTabelleFehlt, verarbeiteAnruf } from '@/lib/telefon-server'

// ============================================================
// SCAFFOLD OS – Eingang für den Telefondienst (Server zu Server)
// GET  → Gesprächsregeln für den nächsten Anruf (ohne Kundendaten)
// POST → fertiger Anruf
// Beide mit „Authorization: Bearer <TELEFON_SECRET>“. Ohne gesetztes Secret ist der Eingang abgeschaltet.
// ============================================================

function berechtigt(kopf: string | null, secret: string): boolean {
  const a = Buffer.from(kopf ?? '')
  const b = Buffer.from(`Bearer ${secret}`)
  return a.length === b.length && timingSafeEqual(a, b)
}

function abweisen(req: NextRequest): NextResponse | null {
  const secret = process.env.TELEFON_SECRET ?? ''
  if (secret.length < 32) return NextResponse.json({ success: false, error: 'Der Telefon-Eingang ist nicht eingerichtet.' }, { status: 503 })
  if (!berechtigt(req.headers.get('authorization'), secret)) return NextResponse.json({ success: false, error: 'Nicht berechtigt.' }, { status: 401 })
  return null
}

export async function GET(req: NextRequest) {
  const nein = abweisen(req)
  if (nein) return nein
  try {
    const regeln = leseRegeln(await ladeRegelZeile())
    const firma = await firmenName()
    return NextResponse.json({ success: true, begruessung: begruessungFuer(regeln, firma), anweisung: baueAnweisung(regeln, firma, new Date()), notfall_nummer: regeln.notfall_nummer })
  } catch (err) {
    if (telefonTabelleFehlt(String((err as Error)?.message))) return NextResponse.json({ success: false, error: TELEFON_MIGRATION }, { status: 503 })
    return serverErrorResponse(err, 'telefon/eingang')
  }
}

export async function POST(req: NextRequest) {
  const nein = abweisen(req)
  if (nein) return nein
  try {
    const p = pruefeAnruf(await req.json().catch(() => null), new Date().toISOString())
    if ('fehler' in p) return NextResponse.json({ success: false, error: p.fehler }, { status: 400 })
    return NextResponse.json({ success: true, ...(await verarbeiteAnruf(p.wert)) })
  } catch (err) {
    if (telefonTabelleFehlt(String((err as Error)?.message))) return NextResponse.json({ success: false, error: TELEFON_MIGRATION }, { status: 503 })
    return serverErrorResponse(err, 'telefon/eingang')
  }
}
