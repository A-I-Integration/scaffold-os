import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'

// ============================================================
// SCAFFOLD OS – Disposition, nur Lesen (Plan) für Mitarbeiter
// GET ?start=JJJJ-MM-TT&end=JJJJ-MM-TT
// Liefert bewusst nur, wo wer an welchem Tag eingeplant ist.
// Keine Abwesenheiten, Aufgaben, Materialbewegungen, Hindernisse
// oder Fahrzeugdaten. Schreiben geht hier nicht.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const DATUM = /^\d{4}-\d{2}-\d{2}$/
const ROLLEN = ['admin', 'disponent', 'bauleiter', 'mitarbeiter']

async function rest(pfad: string) {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { headers, cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return r.json()
}

export async function GET(req: NextRequest) {
  const auth = await pruefeRolle(ROLLEN); if (!auth.ok) return auth.response
  const p = new URL(req.url).searchParams
  const start = p.get('start') || '', end = p.get('end') || ''
  if (!DATUM.test(start) || !DATUM.test(end)) return NextResponse.json({ success: false, error: 'start und end (JJJJ-MM-TT) erforderlich' }, { status: 400 })
  try {
    const [einsaetze, mitarbeiter] = await Promise.all([
      rest(`dispo_einsaetze?select=id,datum,art,start_zeit,ende_zeit,status,projects(name,adresse),dispo_einsatz_ressourcen(id,typ,employee_id,rolle)&datum=gte.${start}&datum=lte.${end}&status=neq.abgesagt&order=datum.asc,start_zeit.asc`),
      rest('employees?select=id,first_name,last_name&order=last_name.asc&limit=2000'),
    ])
    // Nur Mitarbeiter-Ressourcen weitergeben (keine Fahrzeuge, Geräte)
    const ma = new Map<string, string>((mitarbeiter as { id: string; first_name: string; last_name: string }[]).map((m) => [m.id, `${m.first_name} ${m.last_name}`.trim()]))
    const out = (einsaetze as { dispo_einsatz_ressourcen: { typ: string; employee_id: string | null; rolle: string | null }[] }[]).map((e) => ({
      ...e,
      dispo_einsatz_ressourcen: undefined,
      team: e.dispo_einsatz_ressourcen.filter((r) => r.typ === 'mitarbeiter').map((r) => ({ name: ma.get(r.employee_id || '') ?? 'Mitarbeiter', fahrer: r.rolle === 'fahrer' })),
    }))
    return NextResponse.json({ success: true, einsaetze: out })
  } catch (e) { return serverErrorResponse(e, 'dispo plan-lesen GET') }
}
