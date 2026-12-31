import { NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { ausgeblendeteBereicheFuer } from '@/lib/sichtbarkeit-server'

// GET /api/sichtbarkeit – welche Bereiche sind für die Rolle der angemeldeten Person in diesem Betrieb ausgeblendet?
// Die Oberfläche nutzt das nur zum Ausblenden von Karten und Hinweisen; die eigentliche Sperre sitzt in den jeweiligen API-Routen.
export async function GET() {
  const r = await pruefeRolle(ROLLEN.ALLE)
  if (!r.ok) return r.response
  try {
    return NextResponse.json({ success: true, rolle: r.role, ausgeblendet: await ausgeblendeteBereicheFuer(r.role) })
  } catch (err) {
    return serverErrorResponse(err)
  }
}
