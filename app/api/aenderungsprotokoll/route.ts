import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { PROTOKOLL_TABELLEN, baueEintrag, type ProtokollZeile, type ProtokollEintrag } from '@/lib/aenderungsprotokoll'

// ============================================================
// SCAFFOLD OS – Änderungsprotokoll lesen
// GET /api/aenderungsprotokoll?tabelle=customers&id=<uuid>   → Verlauf eines Datensatzes (Admin, Disposition)
// GET /api/aenderungsprotokoll?tabelle=…&limit=100&seite=0   → Gesamtliste, neueste zuerst (nur Admin)
// Es werden nur Feldnamen angezeigt, keine Inhalte (siehe supabase/phase-223 und phase-229).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f-]{36}$/i
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })

/** Spalte, aus der der Name eines Datensatzes kommt (Anzeige in der Gesamtliste). */
const NAMENSSPALTE: Record<string, string> = { customers: 'name', projects: 'name', invoices: 'invoice_number', freie_angebote: 'nummer', employees: 'full_name' }

async function namen(tabelle: string, ids: string[]): Promise<Map<string, string>> {
  const m = new Map<string, string>()
  const spalte = NAMENSSPALTE[tabelle]
  const gueltig = ids.filter((i) => UUID.test(i))
  if (!spalte || !gueltig.length) return m
  try {
    const r = await fetch(`${url}/rest/v1/${tabelle}?id=in.(${gueltig.join(',')})&select=id,${spalte}`, { headers })
    if (!r.ok) return m
    for (const x of (await r.json()) as Record<string, unknown>[]) m.set(String(x.id), String(x[spalte] ?? ''))
  } catch { /* Name optional */ }
  return m
}

export async function GET(req: NextRequest) {
  const p = new URL(req.url).searchParams
  const tabelle = p.get('tabelle') || ''
  const id = p.get('id') || ''
  const einzeln = !!id
  const r = await pruefeRolle(einzeln ? ROLLEN.ADMIN_DISPO : ['admin'])
  if (!r.ok) return r.response
  try {
    if (tabelle && !(tabelle in PROTOKOLL_TABELLEN)) return fehler('Unbekannter Bereich.')
    if (einzeln && (!tabelle || !UUID.test(id))) return fehler('Bereich und Datensatz angeben.')
    const limit = Math.min(200, Math.max(1, Number(p.get('limit')) || (einzeln ? 100 : 100)))
    const seite = Math.max(0, Number(p.get('seite')) || 0)
    let q = `${url}/rest/v1/aenderungsprotokoll?select=id,zeit,user_id,tabelle,aktion,datensatz_id,felder&order=zeit.desc,id.desc&limit=${limit}&offset=${seite * limit}`
    if (tabelle) q += `&tabelle=eq.${tabelle}`
    if (einzeln) q += `&datensatz_id=eq.${id}`
    const res = await fetch(q, { headers })
    if (!res.ok) {
      const t = await res.text()
      if (/aenderungsprotokoll/.test(t) && /(does not exist|schema cache)/.test(t)) return NextResponse.json({ success: true, eintraege: [], eingerichtet: false })
      throw new Error(t)
    }
    const zeilen = (await res.json()) as ProtokollZeile[]
    const userIds = Array.from(new Set(zeilen.map((z) => z.user_id).filter((u): u is string => !!u && UUID.test(u))))
    const personen = new Map<string, string>()
    if (userIds.length) {
      const pr = await fetch(`${url}/rest/v1/profiles?id=in.(${userIds.join(',')})&select=id,full_name,email`, { headers })
      if (pr.ok) for (const x of (await pr.json()) as { id: string; full_name: string | null; email: string | null }[]) personen.set(x.id, (x.full_name || '').trim() || String(x.email || '').split('@')[0] || 'Unbekannt')
    }
    const nameMap = new Map<string, Map<string, string>>()
    if (!einzeln) {
      for (const t of new Set(zeilen.map((z) => z.tabelle))) nameMap.set(t, await namen(t, zeilen.filter((z) => z.tabelle === t).map((z) => z.datensatz_id || '')))
    }
    const eintraege = zeilen
      .map((z) => baueEintrag(z, z.user_id ? personen.get(z.user_id) || 'Unbekannt' : '', nameMap.get(z.tabelle)?.get(z.datensatz_id || '') || ''))
      .filter((e): e is ProtokollEintrag => !!e)
    return NextResponse.json({ success: true, eintraege, eingerichtet: true, weitere: zeilen.length === limit }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'aenderungsprotokoll GET') }
}
