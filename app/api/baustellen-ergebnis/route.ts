import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { sperreFuerBereich } from '@/lib/sichtbarkeit-server'
import { UUID_MUSTER } from '@/lib/baustellenmappe'
import { ladePersonalJeBaustelle } from '@/lib/baustellen-personal-server'

// Personaldaten einer Baustelle für das Ergebnis (nur Admin/Disposition, enthält Stundensätze):
// GET ?project_id=…  → je Mitarbeiter gebuchte Stunden, Stundensatz und Spesen

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  const sperre = await sperreFuerBereich('loehne_kosten', r.role)
  if (sperre) return sperre
  try {
    const projectId = req.nextUrl.searchParams.get('project_id') || ''
    if (!UUID_MUSTER.test(projectId)) return NextResponse.json({ success: false, error: 'project_id fehlt oder ist ungültig.' }, { status: 400 })

    const { zeilen, eintraegeOhneStunden } = await ladePersonalJeBaustelle(projectId)
    return NextResponse.json({ success: true, zeilen, eintraegeOhneStunden }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'baustellen-ergebnis GET') }
}
