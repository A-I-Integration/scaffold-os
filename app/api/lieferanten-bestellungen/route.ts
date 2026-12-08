import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { UUID_MUSTER } from '@/lib/baustellenmappe'
import { GUELTIG_TAGE, linkZustand, pruefeBestellung, sortiereUebersicht, type Bestellung } from '@/lib/lieferanten-bestellung'

// ============================================================
// SCAFFOLD OS – Fremdgeräte beim Lieferanten bestellen (nur Admin/Disposition)
//
// GET    ?project_id=…                    → Bestellungen der Baustelle (mit Link-Zustand)
// GET    ?alle=1                          → Bestellungen aller laufenden Baustellen (Übersicht, ohne Token)
// POST   { project_id, lieferant, geraet, menge?, wunsch_von, wunsch_bis?, hinweis? } → Bestellung anlegen
// PATCH  { id, aktion: 'stornieren' }     → stornieren (der Link zeigt dem Lieferanten die Stornierung)
// PATCH  { id, aktion: 'verlaengern' }    → Link um 60 Tage ab heute verlängern
//
// Der Link für den Lieferanten (öffentlich, ohne Login) liegt in /api/public/lieferanten-bestellung.
// Es wird nichts verschickt: das Büro gibt den Link selbst weiter.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
const TABELLE_FEHLT = 'Die Tabelle für Lieferantenbestellungen fehlt. Bitte zuerst die SQL phase-154-lieferanten-bestellung.sql in Supabase ausführen.'
const tabelleFehlt = (t: string) => /lieferanten_bestellungen/.test(t) && /(does not exist|schema cache|relation|42P01|PGRST2)/i.test(t)
const mitZustand = (b: Bestellung) => ({ ...b, zustand: linkZustand(b) })

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    if (req.nextUrl.searchParams.get('alle') === '1') {
      const res = await fetch(`${url}/rest/v1/lieferanten_bestellungen?select=*&order=created_at.desc&limit=500`, { headers })
      if (!res.ok) {
        const t = await res.text()
        if (tabelleFehlt(t)) return NextResponse.json({ success: true, bestellungen: [], tabelleFehlt: true, hinweis: TABELLE_FEHLT }, { headers: { 'Cache-Control': 'no-store' } })
        throw new Error(t)
      }
      const rows = (await res.json()) as Bestellung[]
      const pids = [...new Set(rows.map((b) => b.project_id))]
      const projekte = new Map<string, { id: string; name: string | null; adresse: string | null; customer_id: string | null }>()
      for (let i = 0; i < pids.length; i += 100) {
        const pr = await fetch(`${url}/rest/v1/projects?id=in.(${pids.slice(i, i + 100).join(',')})&status=eq.active&select=id,name,adresse,customer_id`, { headers })
        if (pr.ok) for (const x of (await pr.json()) as { id: string; name: string | null; adresse: string | null; customer_id: string | null }[]) projekte.set(x.id, x)
      }
      // Übersicht ist nur lesend: der Token bleibt an der Baustelle
      const liste = sortiereUebersicht(rows.filter((b) => projekte.has(b.project_id))).map((b) => {
        const pj = projekte.get(b.project_id)!
        return { ...b, token: undefined, zustand: linkZustand(b), baustelle: pj.name || '–', adresse: pj.adresse, customer_id: pj.customer_id }
      })
      return NextResponse.json({ success: true, bestellungen: liste }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const projectId = req.nextUrl.searchParams.get('project_id') || ''
    if (!UUID_MUSTER.test(projectId)) return fehler('project_id fehlt oder ist ungültig.')
    const res = await fetch(`${url}/rest/v1/lieferanten_bestellungen?project_id=eq.${projectId}&select=*&order=created_at.desc&limit=200`, { headers })
    if (!res.ok) {
      const t = await res.text()
      if (tabelleFehlt(t)) return NextResponse.json({ success: true, bestellungen: [], tabelleFehlt: true, hinweis: TABELLE_FEHLT }, { headers: { 'Cache-Control': 'no-store' } })
      throw new Error(t)
    }
    return NextResponse.json({ success: true, bestellungen: ((await res.json()) as Bestellung[]).map(mitZustand) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'lieferanten-bestellungen GET') }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))
    const projectId = String(body?.project_id || '')
    if (!UUID_MUSTER.test(projectId)) return fehler('project_id fehlt oder ist ungültig.')
    const p = pruefeBestellung(body)
    if (!p.ok) return fehler(p.fehler)
    const pRes = await fetch(`${url}/rest/v1/projects?id=eq.${projectId}&select=id`, { headers })
    if (!pRes.ok) throw new Error(await pRes.text())
    if (!(await pRes.json())?.length) return fehler('Baustelle nicht gefunden.', 404)
    const ins = await fetch(`${url}/rest/v1/lieferanten_bestellungen`, {
      method: 'POST', headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({ project_id: projectId, ...p.werte, created_by: r.userId, expires_at: new Date(Date.now() + GUELTIG_TAGE * 86400000).toISOString() }),
    })
    if (!ins.ok) { const t = await ins.text(); if (tabelleFehlt(t)) return fehler(TABELLE_FEHLT, 409); throw new Error(t) }
    return NextResponse.json({ success: true, bestellung: mitZustand(((await ins.json()) as Bestellung[])[0]) })
  } catch (err) { return serverErrorResponse(err, 'lieferanten-bestellungen POST') }
}

export async function PATCH(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))
    const id = String(body?.id || '')
    if (!UUID_MUSTER.test(id)) return fehler('Ungültige ID.')
    const aktion = String(body?.aktion || '')
    const patch: Record<string, unknown> | null =
      aktion === 'stornieren' ? { status: 'storniert' }
        : aktion === 'verlaengern' ? { expires_at: new Date(Date.now() + GUELTIG_TAGE * 86400000).toISOString() }
          : null
    if (!patch) return fehler('Unbekannte Aktion.')
    // Stornierte Bestellungen bleiben storniert
    const up = await fetch(`${url}/rest/v1/lieferanten_bestellungen?id=eq.${id}&status=neq.storniert`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(patch) })
    if (!up.ok) throw new Error(await up.text())
    const z = ((await up.json()) as Bestellung[])[0]
    if (!z) return fehler('Bestellung nicht gefunden oder schon storniert.', 404)
    return NextResponse.json({ success: true, bestellung: mitZustand(z) })
  } catch (err) { return serverErrorResponse(err, 'lieferanten-bestellungen PATCH') }
}
