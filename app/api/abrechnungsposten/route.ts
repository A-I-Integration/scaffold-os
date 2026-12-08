import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { UUID_MUSTER } from '@/lib/baustellenmappe'
import { pruefePosten } from '@/lib/abrechnungsposten'

// ============================================================
// SCAFFOLD OS – „Noch abzurechnen“ je Baustelle (nur Admin/Disposition)
//
// GET    ?project_id=…                       → Posten der Baustelle (offen, abgerechnet, verworfen)
// POST   { project_id, bezeichnung, … }      → Posten anlegen (optional mit genehmigung_id oder eingangsrechnung_id)
// PATCH  { id, …Felder }                     → offenen Posten ändern
// PATCH  { id, status: 'verworfen'|'offen' } → verwerfen / wieder öffnen
// PATCH  { ids[], abgerechnet_invoice_id }   → Posten als mit dieser Rechnung abgerechnet markieren
// DELETE ?id=…                               → nur offene oder verworfene Posten löschen
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
const TABELLE_FEHLT = 'Die Tabelle für „Noch abzurechnen“ fehlt. Bitte zuerst die SQL phase-abzurechnen.sql in Supabase ausführen.'
const tabelleFehlt = (t: string) => /(does not exist|schema cache|relation)/i.test(t)

async function hole(id: string) {
  const r = await fetch(`${url}/rest/v1/abrechnungsposten?id=eq.${id}&select=*`, { headers })
  if (!r.ok) throw new Error(await r.text())
  return (await r.json())?.[0] || null
}

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const projectId = req.nextUrl.searchParams.get('project_id') || ''
    if (!UUID_MUSTER.test(projectId)) return fehler('project_id fehlt oder ist ungültig.')
    const res = await fetch(`${url}/rest/v1/abrechnungsposten?project_id=eq.${projectId}&select=*&order=created_at.desc&limit=1000`, { headers })
    if (!res.ok) {
      const t = await res.text()
      if (tabelleFehlt(t)) return NextResponse.json({ success: true, posten: [], tabelleFehlt: true, hinweis: TABELLE_FEHLT }, { headers: { 'Cache-Control': 'no-store' } })
      throw new Error(t)
    }
    const posten = (await res.json()) as Record<string, any>[]
    // Status der Rechnungen, mit denen abgerechnet wurde (bezahlt? storniert?)
    const rids = [...new Set(posten.map((x) => x.abgerechnet_invoice_id).filter((x): x is string => typeof x === 'string'))]
    const stat = new Map<string, string>()
    if (rids.length) {
      const ir = await fetch(`${url}/rest/v1/invoices?id=in.(${rids.join(',')})&select=id,status`, { headers })
      if (ir.ok) for (const i of (await ir.json()) as { id: string; status: string }[]) stat.set(i.id, i.status)
    }
    return NextResponse.json({ success: true, posten: posten.map((x) => ({ ...x, rechnung_status: x.abgerechnet_invoice_id ? stat.get(x.abgerechnet_invoice_id) ?? null : null })) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'abrechnungsposten GET') }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))
    const projectId = String(body?.project_id || '')
    if (!UUID_MUSTER.test(projectId)) return fehler('project_id fehlt oder ist ungültig.')
    const p = pruefePosten(body)
    if (!p.ok) return fehler(p.fehler)
    const pRes = await fetch(`${url}/rest/v1/projects?id=eq.${projectId}&select=id`, { headers })
    if (!pRes.ok) throw new Error(await pRes.text())
    if (!(await pRes.json())?.length) return fehler('Baustelle nicht gefunden.', 404)
    if (p.werte.bezug_invoice_id) {
      // Die Rechnung muss zu dieser Baustelle gehören
      const iRes = await fetch(`${url}/rest/v1/invoices?id=eq.${p.werte.bezug_invoice_id}&project_id=eq.${projectId}&select=id`, { headers })
      if (!iRes.ok) throw new Error(await iRes.text())
      if (!(await iRes.json())?.length) return fehler('Die gewählte Rechnung gehört nicht zu dieser Baustelle.')
    }
    if (p.werte.genehmigung_id) {
      // Die Genehmigung muss zu dieser Baustelle gehören
      const gRes = await fetch(`${url}/rest/v1/project_genehmigungen?id=eq.${p.werte.genehmigung_id}&project_id=eq.${projectId}&select=id`, { headers })
      if (!gRes.ok) throw new Error(await gRes.text())
      if (!(await gRes.json())?.length) return fehler('Die gewählte Genehmigung gehört nicht zu dieser Baustelle.')
    }
    if (p.werte.eingangsrechnung_id) {
      // Die externe Rechnung muss zu dieser Baustelle gehören
      const eRes = await fetch(`${url}/rest/v1/eingangsrechnungen?id=eq.${p.werte.eingangsrechnung_id}&project_id=eq.${projectId}&select=id`, { headers })
      if (!eRes.ok) throw new Error(await eRes.text())
      if (!(await eRes.json())?.length) return fehler('Die gewählte externe Rechnung gehört nicht zu dieser Baustelle.')
    }
    const ins = await fetch(`${url}/rest/v1/abrechnungsposten`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ project_id: projectId, ...p.werte, created_by: r.userId }) })
    if (!ins.ok) {
      const t = await ins.text()
      if (/genehmigung_id/.test(t) && /(column|schema cache)/i.test(t)) return fehler('Bitte zuerst die SQL phase-151-genehmigung-abrechnung.sql in Supabase ausführen.', 409)
      if ((/eingangsrechnung_id/.test(t) && /(column|schema cache)/i.test(t)) || (/abrechnungsposten_kategorie_check/.test(t) && p.werte.kategorie === 'fremdleistung')) return fehler('Bitte zuerst die SQL phase-153-lieferantenrechnung-weiterberechnen.sql in Supabase ausführen.', 409)
      if (/uq_abrechnungsposten_eingangsrechnung/i.test(t)) return fehler('Diese externe Rechnung ist schon zur Weiterberechnung vorgemerkt (siehe „Noch abzurechnen“).', 409)
      if (/uq_abrechnungsposten_genehmigung|duplicate key/i.test(t)) return fehler('Für diese Genehmigung ist die Gebühr schon vorgemerkt (siehe „Noch abzurechnen“).', 409)
      if (tabelleFehlt(t)) return fehler(TABELLE_FEHLT, 409)
      throw new Error(t)
    }
    return NextResponse.json({ success: true, posten: (await ins.json())?.[0] })
  } catch (err) { return serverErrorResponse(err, 'abrechnungsposten POST') }
}

export async function PATCH(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))

    // Als abgerechnet markieren (nach erfolgreichem Anlegen einer Rechnung)
    if (Array.isArray(body?.ids)) {
      const ids: string[] = body.ids.map(String)
      const rid = String(body?.abgerechnet_invoice_id || '')
      if (!ids.length || ids.length > 200 || !ids.every((x) => UUID_MUSTER.test(x))) return fehler('Ungültige Posten.')
      if (!UUID_MUSTER.test(rid)) return fehler('Ungültige Rechnung.')
      const iRes = await fetch(`${url}/rest/v1/invoices?id=eq.${rid}&select=id,invoice_number,project_id`, { headers })
      if (!iRes.ok) throw new Error(await iRes.text())
      const inv = (await iRes.json())?.[0]
      if (!inv) return fehler('Rechnung nicht gefunden.', 404)
      const up = await fetch(`${url}/rest/v1/abrechnungsposten?id=in.(${ids.join(',')})&project_id=eq.${inv.project_id}&status=eq.offen`, {
        method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify({ status: 'abgerechnet', abgerechnet_invoice_id: inv.id, abgerechnet_invoice_number: inv.invoice_number, abgerechnet_am: new Date().toISOString().slice(0, 10) }),
      })
      if (!up.ok) throw new Error(await up.text())
      return NextResponse.json({ success: true, markiert: (await up.json()).length })
    }

    const id = String(body?.id || '')
    if (!UUID_MUSTER.test(id)) return fehler('Ungültige ID.')
    const e = await hole(id)
    if (!e) return fehler('Eintrag nicht gefunden.', 404)

    if (body?.status === 'verworfen' || body?.status === 'offen') {
      let patch: Record<string, unknown> = { status: body.status }
      if (e.status === 'abgerechnet') {
        // Nur wenn die Rechnung storniert wurde, darf der Posten wieder geöffnet werden (zum erneuten Abrechnen)
        let storniert = false
        if (body.status === 'offen' && e.abgerechnet_invoice_id) {
          const ir = await fetch(`${url}/rest/v1/invoices?id=eq.${e.abgerechnet_invoice_id}&select=status`, { headers })
          if (ir.ok) storniert = (await ir.json())?.[0]?.status === 'storniert'
        }
        if (!storniert) return fehler('Ein bereits abgerechneter Posten lässt sich nicht ändern (nur nach einer Stornierung der Rechnung wieder öffnen).', 409)
        patch = { status: 'offen', abgerechnet_invoice_id: null, abgerechnet_invoice_number: null, abgerechnet_am: null }
      }
      const up = await fetch(`${url}/rest/v1/abrechnungsposten?id=eq.${id}`, { method: 'PATCH', headers, body: JSON.stringify(patch) })
      if (!up.ok) throw new Error(await up.text())
      return NextResponse.json({ success: true })
    }

    if (e.status !== 'offen') return fehler('Nur offene Posten lassen sich ändern.', 409)
    const p = pruefePosten({ ...e, ...body, genehmigung_id: e.genehmigung_id, eingangsrechnung_id: e.eingangsrechnung_id })
    if (!p.ok) return fehler(p.fehler)
    if (p.werte.bezug_invoice_id) {
      const iRes = await fetch(`${url}/rest/v1/invoices?id=eq.${p.werte.bezug_invoice_id}&project_id=eq.${e.project_id}&select=id`, { headers })
      if (!iRes.ok) throw new Error(await iRes.text())
      if (!(await iRes.json())?.length) return fehler('Die gewählte Rechnung gehört nicht zu dieser Baustelle.')
    }
    const up = await fetch(`${url}/rest/v1/abrechnungsposten?id=eq.${id}`, { method: 'PATCH', headers, body: JSON.stringify(p.werte) })
    if (!up.ok) throw new Error(await up.text())
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'abrechnungsposten PATCH') }
}

export async function DELETE(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const id = req.nextUrl.searchParams.get('id') || ''
    if (!UUID_MUSTER.test(id)) return fehler('Ungültige ID.')
    const e = await hole(id)
    if (!e) return NextResponse.json({ success: true })
    if (e.status === 'abgerechnet') return fehler('Ein bereits abgerechneter Posten lässt sich nicht löschen.', 409)
    const del = await fetch(`${url}/rest/v1/abrechnungsposten?id=eq.${id}`, { method: 'DELETE', headers })
    if (!del.ok) throw new Error(await del.text())
    return NextResponse.json({ success: true })
  } catch (err) { return serverErrorResponse(err, 'abrechnungsposten DELETE') }
}
