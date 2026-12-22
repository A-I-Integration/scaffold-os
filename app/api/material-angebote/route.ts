import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { mieteZuZeile, sortiereAngebote, verkaufZuZeile, type MaterialAngebotZeile } from '@/lib/material-angebote'

// ============================================================
// SCAFFOLD OS – Material-Angebote (Verkauf und Miete) in einer Liste
//
// GET                                       → alle noch nicht abgerechneten Verkäufe und die Mieten im Stand Entwurf/angeboten, neueste zuerst
// POST { art: 'verkauf'|'miete', id, aktion: 'versendet' | 'zurueck' }
//      versendet → Angebot als verschickt eintragen; zurueck → diesen Eintrag wieder entfernen (nur wenn noch keine Entscheidung vorliegt)
// Der Status der Miete bleibt unverändert (Entwurf), damit sie bearbeitbar bleibt. Bei einem Verkauf wird der Angebotsstand nie herabgestuft
// (angenommen/abgelehnt bleiben). Nur Admin und Disposition.
// ============================================================

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!
const kopf = () => { const k = process.env.SUPABASE_SERVICE_ROLE_KEY!; return { 'Content-Type': 'application/json', apikey: k, Authorization: `Bearer ${k}` } }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })

const VERKAUF_VOLL = 'id,created_at,nummer,customer_id,customer_name,verkaufsdatum,netto,angebot_status,angebot_versendet_am'
const VERKAUF_ALT = 'id,created_at,nummer,customer_id,customer_name,verkaufsdatum,netto'
const MIETE_VOLL = 'id,created_at,nummer,customer_id,customer_name,netto_vorschau,angeboten_am'
const MIETE_ALT = 'id,created_at,nummer,customer_id,customer_name,netto_vorschau'

/** Liest eine Liste; fehlt eine neuere Spalte in der Datenbank, wird mit der kleineren Spaltenliste noch einmal gelesen. */
async function liste(tabelle: string, voll: string, alt: string, filter: string): Promise<Record<string, unknown>[]> {
  for (const spalten of [voll, alt]) {
    const res = await fetch(`${url()}/rest/v1/${tabelle}?select=${spalten}&${filter}&order=created_at.desc&limit=300`, { headers: kopf(), cache: 'no-store' })
    if (res.ok) return res.json()
    const t = await res.text()
    if (spalten === alt || !/(does not exist|schema cache|PGRST204|42703)/i.test(t)) { if (tabelle === 'material_rentals' && /(does not exist|schema cache|PGRST205|42P01)/i.test(t)) return []; throw new Error(t) }
  }
  return []
}

export async function GET() {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const [v, m] = await Promise.all([
      liste('material_sales', VERKAUF_VOLL, VERKAUF_ALT, 'status=eq.entwurf'),
      liste('material_rentals', MIETE_VOLL, MIETE_ALT, 'status=in.(entwurf,angeboten)'),
    ])
    const zeilen: MaterialAngebotZeile[] = sortiereAngebote([...v.map(verkaufZuZeile), ...m.map(mieteZuZeile)])
    return NextResponse.json({ success: true, angebote: zeilen }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'material-angebote GET') }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = await req.json()
    const id = String(body?.id || '')
    const art = body?.art === 'miete' ? 'miete' : body?.art === 'verkauf' ? 'verkauf' : ''
    const aktion = body?.aktion === 'zurueck' ? 'zurueck' : body?.aktion === 'versendet' ? 'versendet' : ''
    if (!UUID.test(id) || !art || !aktion) return fehler('Angaben ungültig.')
    const jetzt = new Date().toISOString()
    let res: Response
    if (art === 'verkauf') {
      // nur Entwürfe; „versendet“ nur, wenn noch kein Stand oder schon „versendet“ (angenommen/abgelehnt nie überschreiben)
      const filter = aktion === 'versendet'
        ? `id=eq.${id}&status=eq.entwurf&or=(angebot_status.is.null,angebot_status.eq.versendet)`
        : `id=eq.${id}&status=eq.entwurf&angebot_status=eq.versendet`
      const werte = aktion === 'versendet' ? { angebot_status: 'versendet', angebot_versendet_am: jetzt } : { angebot_status: null, angebot_versendet_am: null }
      res = await fetch(`${url()}/rest/v1/material_sales?${filter}`, { method: 'PATCH', headers: { ...kopf(), Prefer: 'return=representation' }, body: JSON.stringify(werte) })
    } else {
      const filter = `id=eq.${id}&status=eq.entwurf`
      res = await fetch(`${url()}/rest/v1/material_rentals?${filter}`, { method: 'PATCH', headers: { ...kopf(), Prefer: 'return=representation' }, body: JSON.stringify({ angeboten_am: aktion === 'versendet' ? jetzt : null }) })
    }
    if (!res.ok) throw new Error(await res.text())
    const geaendert = await res.json()
    if (!Array.isArray(geaendert) || geaendert.length === 0) return fehler('Der Stand konnte nicht geändert werden (abgerechnet, schon entschieden oder nicht gefunden).', 409)
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'material-angebote POST') }
}
