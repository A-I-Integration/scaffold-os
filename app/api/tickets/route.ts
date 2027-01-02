import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import {
  pruefeNeuesTicket, pruefeAenderung, pruefeKommentar, sortiereTickets,
  statusVerlaufText, prioVerlaufText, TICKET_STATI,
} from '@/lib/tickets'

// ============================================================
// SCAFFOLD OS – Tickets & Störungen (Tabellen tickets und ticket_verlauf, SQL phase-247)
// GET    (ohne Parameter)        → Liste aller Tickets, sortiert; optional ?status=offen|in_bearbeitung|wartet|erledigt|aktiv, ?kunde_id=…
// GET    ?id=…                   → ein Ticket mit Verlauf
// GET    ?optionen=1             → Personen und Kunden zum Auswählen
// POST   { titel, … }            → neues Ticket
// POST   { id, kommentar }       → Kommentar im Verlauf
// PATCH  { id, status|prioritaet|zugewiesen_an|faellig } → Änderung, wird im Verlauf festgehalten
// Nur Administrator und Disposition. Es werden keine Mails verschickt und nichts gelöscht.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MIGRATION = 'Die Tabellen für Tickets fehlen noch: bitte phase-247-tickets.sql in Supabase ausführen.'
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const tabelleFehlt = (t: string) => /tickets|ticket_verlauf/.test(t) && /(does not exist|schema cache|relation|42P01|PGRST2)/i.test(t)
const heuteBerlin = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const PERSONEN_ROLLEN = ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager']

type Zeile = {
  id: string; ticket_nr: number; titel: string; beschreibung: string | null; art: string; prioritaet: string; status: string
  kunde_id: string | null; bezug_label: string | null; zugewiesen_an: string | null; faellig: string | null
  created_by: string | null; created_at: string; erledigt_am: string | null
}

async function namen(ids: string[]): Promise<Record<string, string>> {
  const eindeutig = [...new Set(ids.filter((i) => UUID.test(i)))]
  if (!eindeutig.length) return {}
  const res = await fetch(`${url}/rest/v1/profiles?id=in.(${eindeutig.join(',')})&select=id,full_name,email`, { headers })
  if (!res.ok) return {}
  const out: Record<string, string> = {}
  for (const p of (await res.json()) as { id: string; full_name: string | null; email: string | null }[]) {
    out[p.id] = (p.full_name || '').trim() || p.email || 'Ohne Namen'
  }
  return out
}

async function kundenNamen(ids: string[]): Promise<Record<string, string>> {
  const eindeutig = [...new Set(ids.filter((i) => UUID.test(i)))]
  if (!eindeutig.length) return {}
  const res = await fetch(`${url}/rest/v1/customers?id=in.(${eindeutig.join(',')})&select=id,company_name`, { headers })
  if (!res.ok) return {}
  const out: Record<string, string> = {}
  for (const k of (await res.json()) as { id: string; company_name: string | null }[]) out[k.id] = k.company_name || 'Ohne Namen'
  return out
}

async function verlaufSchreiben(ticketId: string, art: string, text: string, autorId: string) {
  await fetch(`${url}/rest/v1/ticket_verlauf`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ ticket_id: ticketId, art, text, autor_id: autorId }),
  })
}

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const p = req.nextUrl.searchParams

    if (p.get('optionen') === '1') {
      const [pr, kr] = await Promise.all([
        fetch(`${url}/rest/v1/profiles?role=in.(${PERSONEN_ROLLEN.join(',')})&select=id,full_name,email&order=full_name.asc&limit=500`, { headers }),
        fetch(`${url}/rest/v1/customers?select=id,company_name&order=company_name.asc&limit=2000`, { headers }),
      ])
      const personen = pr.ok
        ? ((await pr.json()) as { id: string; full_name: string | null; email: string | null }[]).map((x) => ({ id: x.id, name: (x.full_name || '').trim() || x.email || 'Ohne Namen' }))
        : []
      const kunden = kr.ok
        ? ((await kr.json()) as { id: string; company_name: string | null }[]).map((x) => ({ id: x.id, name: x.company_name || 'Ohne Namen' }))
        : []
      return NextResponse.json({ success: true, personen, kunden, ich: r.userId })
    }

    const id = p.get('id')
    if (id) {
      if (!UUID.test(id)) return fehler('Die Ticket-ID ist ungültig.')
      const res = await fetch(`${url}/rest/v1/tickets?id=eq.${id}&select=*&limit=1`, { headers })
      if (!res.ok) {
        const t = await res.text().catch(() => '')
        if (tabelleFehlt(t)) return fehler(MIGRATION, 409)
        return fehler('Das Ticket konnte nicht gelesen werden.', 502)
      }
      const t = ((await res.json()) as Zeile[])[0]
      if (!t) return fehler('Ticket nicht gefunden.', 404)
      const vr = await fetch(`${url}/rest/v1/ticket_verlauf?ticket_id=eq.${id}&select=id,art,text,autor_id,created_at&order=created_at.asc&limit=500`, { headers })
      const verlauf = vr.ok ? ((await vr.json()) as { id: string; art: string; text: string; autor_id: string | null; created_at: string }[]) : []
      const [pn, kn] = await Promise.all([
        namen([t.zugewiesen_an || '', t.created_by || '', ...verlauf.map((v) => v.autor_id || '')]),
        kundenNamen([t.kunde_id || '']),
      ])
      return NextResponse.json({
        success: true,
        ticket: { ...t, zugewiesen_name: t.zugewiesen_an ? pn[t.zugewiesen_an] || null : null, kunde_name: t.kunde_id ? kn[t.kunde_id] || null : null },
        verlauf: verlauf.map((v) => ({ ...v, autor_name: v.autor_id ? pn[v.autor_id] || null : null })),
      })
    }

    let filter = ''
    const status = p.get('status') || ''
    if (status === 'aktiv') filter += '&status=neq.erledigt'
    else if (status) {
      if (!TICKET_STATI.some((s) => s.id === status)) return fehler('Der Status ist ungültig.')
      filter += `&status=eq.${status}`
    }
    const kunde = p.get('kunde_id') || ''
    if (kunde) {
      if (!UUID.test(kunde)) return fehler('Der Kunde ist ungültig.')
      filter += `&kunde_id=eq.${kunde}`
    }
    const res = await fetch(`${url}/rest/v1/tickets?select=*&order=created_at.desc&limit=1000${filter}`, { headers })
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      if (tabelleFehlt(t)) return NextResponse.json({ success: true, tickets: [], tabelle_fehlt: true, hinweis: MIGRATION })
      return fehler('Die Tickets konnten nicht gelesen werden.', 502)
    }
    const zeilen = (await res.json()) as Zeile[]
    const [pn, kn] = await Promise.all([namen(zeilen.map((z) => z.zugewiesen_an || '')), kundenNamen(zeilen.map((z) => z.kunde_id || ''))])
    const tickets = sortiereTickets(zeilen).map((z) => ({
      ...z,
      zugewiesen_name: z.zugewiesen_an ? pn[z.zugewiesen_an] || null : null,
      kunde_name: z.kunde_id ? kn[z.kunde_id] || null : null,
    }))
    const heute = heuteBerlin()
    const ueberfaellig = tickets.filter((t) => t.status !== 'erledigt' && t.faellig && t.faellig < heute).length
    return NextResponse.json({ success: true, tickets, ueberfaellig })
  } catch (err) {
    return serverErrorResponse(err, 'tickets/GET')
  }
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) return fehler('Ungültige Anfrage.')

    // Kommentar zu einem bestehenden Ticket
    if (body.id !== undefined) {
      const id = String(body.id)
      if (!UUID.test(id)) return fehler('Die Ticket-ID ist ungültig.')
      const k = pruefeKommentar(body.kommentar)
      if (!k.ok) return fehler(k.fehler)
      const ex = await fetch(`${url}/rest/v1/tickets?id=eq.${id}&select=id&limit=1`, { headers })
      if (!ex.ok) {
        const t = await ex.text().catch(() => '')
        if (tabelleFehlt(t)) return fehler(MIGRATION, 409)
        return fehler('Das Ticket konnte nicht gelesen werden.', 502)
      }
      if (!((await ex.json()) as unknown[]).length) return fehler('Ticket nicht gefunden.', 404)
      const ins = await fetch(`${url}/rest/v1/ticket_verlauf`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({ ticket_id: id, art: 'kommentar', text: k.text, autor_id: r.userId }),
      })
      if (!ins.ok) return fehler('Der Kommentar konnte nicht gespeichert werden.', 502)
      return NextResponse.json({ success: true })
    }

    // Neues Ticket
    const v = pruefeNeuesTicket(body)
    if (!v.ok) return fehler(v.fehler)
    const res = await fetch(`${url}/rest/v1/tickets`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({ ...v.daten, created_by: r.userId }),
    })
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      if (tabelleFehlt(t)) return fehler(MIGRATION, 409)
      console.error('[tickets/POST]', res.status, t)
      return fehler('Das Ticket konnte nicht gespeichert werden.', 502)
    }
    const neu = ((await res.json()) as Zeile[])[0]
    if (neu) await verlaufSchreiben(neu.id, 'angelegt', 'Ticket angelegt', r.userId)
    return NextResponse.json({ success: true, ticket: neu })
  } catch (err) {
    return serverErrorResponse(err, 'tickets/POST')
  }
}

export async function PATCH(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
    const id = String(body?.id ?? '')
    if (!UUID.test(id)) return fehler('Die Ticket-ID ist ungültig.')
    const v = pruefeAenderung(body)
    if (!v.ok) return fehler(v.fehler)

    const ex = await fetch(`${url}/rest/v1/tickets?id=eq.${id}&select=*&limit=1`, { headers })
    if (!ex.ok) {
      const t = await ex.text().catch(() => '')
      if (tabelleFehlt(t)) return fehler(MIGRATION, 409)
      return fehler('Das Ticket konnte nicht gelesen werden.', 502)
    }
    const alt = ((await ex.json()) as Zeile[])[0]
    if (!alt) return fehler('Ticket nicht gefunden.', 404)

    const patch: Record<string, unknown> = { ...v.patch }
    if (v.patch.status) patch.erledigt_am = v.patch.status === 'erledigt' ? new Date().toISOString() : null
    const res = await fetch(`${url}/rest/v1/tickets?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(patch) })
    if (!res.ok) return fehler('Die Änderung konnte nicht gespeichert werden.', 502)

    // Verlauf: nur, was sich wirklich geändert hat
    if (v.patch.status && v.patch.status !== alt.status) await verlaufSchreiben(id, 'status', statusVerlaufText(alt.status, v.patch.status), r.userId)
    if (v.patch.prioritaet && v.patch.prioritaet !== alt.prioritaet) await verlaufSchreiben(id, 'sonstiges', prioVerlaufText(alt.prioritaet, v.patch.prioritaet), r.userId)
    if (v.patch.zugewiesen_an !== undefined && v.patch.zugewiesen_an !== alt.zugewiesen_an) {
      const n = v.patch.zugewiesen_an ? (await namen([v.patch.zugewiesen_an]))[v.patch.zugewiesen_an] || 'Unbekannt' : 'niemand'
      await verlaufSchreiben(id, 'zuweisung', `Zuständig: ${n}`, r.userId)
    }
    if (v.patch.faellig !== undefined && v.patch.faellig !== alt.faellig) {
      await verlaufSchreiben(id, 'sonstiges', `Fällig: ${v.patch.faellig ? v.patch.faellig.split('-').reverse().join('.') : 'kein Datum'}`, r.userId)
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    return serverErrorResponse(err, 'tickets/PATCH')
  }
}
