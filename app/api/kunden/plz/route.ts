import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { externerDienstAktiv } from '@/lib/externe-dienste-server'
import { dienstAusMeldung } from '@/lib/externe-dienste'
import { erstelleNominatim, GeocodeFehler, landZuCode, type Geocoder } from '@/lib/geodaten/geocoder'

// Ort und Bundesland zu einer Postleitzahl (Kundenerfassung). GET ?plz=48691&land=Deutschland → { treffer: { ort, bundesland } | null }.
// Eine Anfrage je eingegebener PLZ (beim Verlassen des Feldes), nie je Tastendruck; Ergebnisse werden 24 h zwischengespeichert.
let geocoder: Geocoder | null = null
const holeGeocoder = () => (geocoder ??= erstelleNominatim({ kontakt: process.env.GEOCODER_KONTAKT || 'info@scaffoldos.de' }))

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO_BAULEITER)
  if (!r.ok) return r.response
  try {
    const sp = new URL(req.url).searchParams
    const plz = (sp.get('plz') || '').trim()
    if (!plz) return NextResponse.json({ success: false, error: 'plz fehlt' }, { status: 400 })
    if (!(await externerDienstAktiv('osm_dienste'))) return NextResponse.json({ success: true, treffer: null, ausgeschaltet: true, hinweis: dienstAusMeldung('osm_dienste') })
    const g = holeGeocoder()
    if (!g.plz) return NextResponse.json({ success: true, treffer: null })
    const treffer = await g.plz(plz, landZuCode(sp.get('land')))
    return NextResponse.json({ success: true, treffer }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    if (err instanceof GeocodeFehler) return NextResponse.json({ success: false, error: err.message }, { status: err.status })
    return serverErrorResponse(err, 'kunden/plz GET')
  }
}
