import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { berechneAufmass, haltStandFest, normalisiereStand } from '@/lib/aufmass-kern'
import { lokalesDatumIso } from '@/lib/datum'

// ============================================================
// SCAFFOLD OS – Abrechnungsstand des Aufmaßes zur Rechnung festhalten (nur Admin/Disposition)
//
// POST { project_id, invoice_number }
// Wird vom Rechnungsformular aufgerufen, sobald eine aus der Massenermittlung vorbereitete Rechnung angelegt ist:
// Der Leistungsstand bis zum Abrechnungsende wird mit der Rechnungsnummer im Auftrag festgehalten
// (projects.data.aufmassStand.abrechnungen). Darüber findet die Rechnung später ihre Zusammenstellung als Anlage.
// Ist derselbe Stand für diese Rechnungsnummer schon da, passiert nichts (idempotent).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!rolle.ok) return rolle.response
  try {
    const b = (await req.json().catch(() => ({}))) as { project_id?: string; invoice_number?: string }
    const projectId = String(b.project_id ?? '')
    const rechnungNr = String(b.invoice_number ?? '').trim()
    if (!UUID.test(projectId)) return fehler('project_id erforderlich')
    if (!rechnungNr) return fehler('invoice_number erforderlich')

    const pr = await fetch(`${url}/rest/v1/projects?id=eq.${projectId}&select=id,data`, { headers })
    if (!pr.ok) throw new Error(await pr.text())
    const projekt = ((await pr.json()) as { id: string; data: unknown }[])[0]
    if (!projekt) return fehler('Auftrag nicht gefunden.', 404)
    const data = projekt.data && typeof projekt.data === 'object' ? (projekt.data as Record<string, unknown>) : {}
    if (!data.aufmassStand) return fehler('Zu diesem Auftrag gibt es kein Aufmaß in der Massenermittlung.', 404)

    const stand = normalisiereStand(data.aufmassStand)
    if (stand.abrechnungen.some((a) => a.rechnungNr.trim() === rechnungNr)) {
      return NextResponse.json({ success: true, bereits: true, lfdNr: stand.abrechnungen.findIndex((a) => a.rechnungNr.trim() === rechnungNr) + 1 })
    }
    const ergebnis = berechneAufmass(stand.aufmass, { abrechnungsende: stand.abrechnungsende || null })
    const r = haltStandFest(ergebnis, stand.abrechnungen, { id: crypto.randomUUID(), rechnungNr, heute: lokalesDatumIso() })
    if (!r.ok) return fehler(r.grund)
    const neu = { ...stand, abrechnungen: [...stand.abrechnungen, r.stand] }
    const patch = await fetch(`${url}/rest/v1/projects?id=eq.${projectId}`, {
      method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({ data: { ...data, aufmassStand: neu } }),
    })
    if (!patch.ok) throw new Error(await patch.text())
    return NextResponse.json({ success: true, bereits: false, lfdNr: neu.abrechnungen.length, stichtag: r.stand.stichtag })
  } catch (err) {
    return serverErrorResponse(err, 'aufmass-stand/POST')
  }
}
