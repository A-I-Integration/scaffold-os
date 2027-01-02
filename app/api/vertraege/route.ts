import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ROLLEN } from '@/lib/rollen'
import { darfArt, istUuid, pruefeVertrag, sortiereVertraege, fristStand, kuendigungBis, aktuellesEnde } from '@/lib/vertraege'

// ============================================================
// SCAFFOLD OS – Verträge (Kunden, Lieferanten/Dienstleister, Nachunternehmer, Mitarbeiter)
//   GET   → Liste (mit Fristen), ?id= Einzelvertrag, ?optionen=1 Auswahllisten
//   POST  → Vertrag anlegen
//   PATCH → Vertrag ändern (auch Status gekündigt/beendet)
// Administrator und Disposition; Mitarbeiterverträge nur Administrator. Kein Löschen (Status „Beendet“).
// SQL: supabase/phase-249-vertraege.sql
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const heuteBerlin = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const SPALTEN = 'id,vertrag_nr,art,titel,partner_text,kunde_id,nachunternehmer_id,mitarbeiter_id,beginn,ende,kuendigungsfrist_tage,verlaengerung_monate,wert_eur,notiz,status,gekuendigt_am,created_at,updated_at'
const tabelleFehlt = (t: string) => /vertraege|PGRST205|42P01/.test(t)

interface Zeile {
  id: string; vertrag_nr: number; art: string; titel: string; partner_text: string | null
  kunde_id: string | null; nachunternehmer_id: string | null; mitarbeiter_id: string | null
  beginn: string | null; ende: string | null; kuendigungsfrist_tage: number | null; verlaengerung_monate: number | null
  wert_eur: number | null; notiz: string | null; status: string; gekuendigt_am: string | null; created_at: string; updated_at: string
}

async function namen(rows: Zeile[]) {
  const ids = (f: 'kunde_id' | 'nachunternehmer_id' | 'mitarbeiter_id') => Array.from(new Set(rows.map((r) => r[f]).filter((x): x is string => istUuid(x))))
  const k = ids('kunde_id'), n = ids('nachunternehmer_id'), m = ids('mitarbeiter_id')
  const [kr, nr, mr] = await Promise.all([
    k.length ? fetch(`${url}/rest/v1/customers?id=in.(${k.join(',')})&select=id,name`, { headers }) : null,
    n.length ? fetch(`${url}/rest/v1/subcontractors?id=in.(${n.join(',')})&select=id,firma`, { headers }) : null,
    m.length ? fetch(`${url}/rest/v1/profiles?id=in.(${m.join(',')})&select=id,full_name,email`, { headers }) : null,
  ])
  const map: Record<string, string> = {}
  if (kr?.ok) for (const x of (await kr.json()) as { id: string; name: string }[]) map[x.id] = x.name
  if (nr?.ok) for (const x of (await nr.json()) as { id: string; firma: string }[]) map[x.id] = x.firma
  if (mr?.ok) for (const x of (await mr.json()) as { id: string; full_name: string | null; email: string | null }[]) map[x.id] = (x.full_name || '').trim() || x.email || 'Ohne Namen'
  return map
}

const anreichern = (rows: Zeile[], map: Record<string, string>, heute: string) => rows.map((r) => ({
  ...r,
  partner: r.partner_text || (r.kunde_id && map[r.kunde_id]) || (r.nachunternehmer_id && map[r.nachunternehmer_id]) || (r.mitarbeiter_id && map[r.mitarbeiter_id]) || null,
  stand: fristStand(r, heute),
  kuendigung_bis: kuendigungBis(r, heute),
  aktuelles_ende: aktuellesEnde(r, heute),
}))

export async function GET(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const p = req.nextUrl.searchParams
    if (p.get('optionen') === '1') {
      const [kr, nr, pr] = await Promise.all([
        fetch(`${url}/rest/v1/customers?select=id,name&order=name.asc&limit=2000`, { headers }),
        fetch(`${url}/rest/v1/subcontractors?select=id,firma&order=firma.asc&limit=1000`, { headers }),
        r.role === 'admin' ? fetch(`${url}/rest/v1/profiles?select=id,full_name,email&order=full_name.asc&limit=500`, { headers }) : null,
      ])
      return NextResponse.json({
        success: true,
        rolle: r.role,
        kunden: kr.ok ? ((await kr.json()) as { id: string; name: string }[]).map((x) => ({ id: x.id, name: x.name })) : [],
        nachunternehmer: nr.ok ? ((await nr.json()) as { id: string; firma: string }[]).map((x) => ({ id: x.id, name: x.firma })) : [],
        personen: pr?.ok ? ((await pr.json()) as { id: string; full_name: string | null; email: string | null }[]).map((x) => ({ id: x.id, name: (x.full_name || '').trim() || x.email || 'Ohne Namen' })) : [],
      })
    }
    const id = p.get('id')
    if (id && !istUuid(id)) return NextResponse.json({ success: false, error: 'Ungültige ID.' }, { status: 400 })
    const sichtbar = r.role === 'admin' ? '' : '&art=neq.mitarbeiter'
    const res = await fetch(`${url}/rest/v1/vertraege?select=${SPALTEN}${id ? `&id=eq.${id}` : ''}${sichtbar}&order=created_at.desc&limit=2000`, { headers, cache: 'no-store' })
    if (!res.ok) {
      const t = await res.text()
      if (tabelleFehlt(t)) return NextResponse.json({ success: true, vertraege: [], tabelleFehlt: true })
      throw new Error(t)
    }
    const rows = (await res.json()) as Zeile[]
    if (id && rows.length === 0) return NextResponse.json({ success: false, error: 'Vertrag nicht gefunden.' }, { status: 404 })
    const heute = heuteBerlin()
    return NextResponse.json({ success: true, heute, vertraege: sortiereVertraege(anreichern(rows, await namen(rows), heute), heute) })
  } catch (e) {
    return serverErrorResponse(e)
  }
}

/** Gibt es die verknüpfte Person/Firma wirklich? Fehlertext oder null. */
async function verknuepfungPruefen(w: { kunde_id?: string | null; nachunternehmer_id?: string | null; mitarbeiter_id?: string | null }): Promise<string | null> {
  const pruef = async (tabelle: string, id: string | null | undefined, text: string) => {
    if (!id) return null
    const res = await fetch(`${url}/rest/v1/${tabelle}?id=eq.${id}&select=id`, { headers })
    return res.ok && ((await res.json()) as unknown[]).length > 0 ? null : text
  }
  return (await pruef('customers', w.kunde_id, 'Kunde nicht gefunden.'))
    || (await pruef('subcontractors', w.nachunternehmer_id, 'Nachunternehmer nicht gefunden.'))
    || (await pruef('profiles', w.mitarbeiter_id, 'Mitarbeiter nicht gefunden.'))
}

export async function POST(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))
    const p = pruefeVertrag(body, true)
    if (!p.ok) return NextResponse.json({ success: false, error: p.fehler }, { status: 400 })
    if (!darfArt(r.role, p.werte.art as string)) return NextResponse.json({ success: false, error: 'Mitarbeiterverträge darf nur der Administrator anlegen.' }, { status: 403 })
    const v = await verknuepfungPruefen(p.werte)
    if (v) return NextResponse.json({ success: false, error: v }, { status: 404 })
    const res = await fetch(`${url}/rest/v1/vertraege`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ ...p.werte, created_by: r.userId }) })
    if (!res.ok) {
      const t = await res.text()
      if (tabelleFehlt(t)) return NextResponse.json({ success: false, error: 'Bitte zuerst supabase/phase-249-vertraege.sql ausführen.' }, { status: 409 })
      throw new Error(t)
    }
    const [neu] = (await res.json()) as Zeile[]
    return NextResponse.json({ success: true, id: neu.id, vertrag_nr: neu.vertrag_nr })
  } catch (e) {
    return serverErrorResponse(e)
  }
}

export async function PATCH(req: NextRequest) {
  const r = await pruefeRolle(ROLLEN.ADMIN_DISPO)
  if (!r.ok) return r.response
  try {
    const body = await req.json().catch(() => ({}))
    if (!istUuid(body.id)) return NextResponse.json({ success: false, error: 'Ungültige ID.' }, { status: 400 })
    const aktuell = await fetch(`${url}/rest/v1/vertraege?id=eq.${body.id}&select=id,art,beginn,ende`, { headers })
    if (!aktuell.ok) throw new Error(await aktuell.text())
    const alt = ((await aktuell.json()) as { id: string; art: string; beginn: string | null; ende: string | null }[])[0]
    if (!alt || !darfArt(r.role, alt.art)) return NextResponse.json({ success: false, error: 'Vertrag nicht gefunden.' }, { status: 404 })
    const { id: _id, art: _art, ...rest } = body
    const p = pruefeVertrag(rest, false)
    if (!p.ok) return NextResponse.json({ success: false, error: p.fehler }, { status: 400 })
    // Beginn/Ende einzeln geändert: gegen den gespeicherten Wert prüfen
    const beginn = p.werte.beginn !== undefined ? p.werte.beginn : alt.beginn
    const ende = p.werte.ende !== undefined ? p.werte.ende : alt.ende
    if (beginn && ende && ende < beginn) return NextResponse.json({ success: false, error: 'Das Ende liegt vor dem Beginn.' }, { status: 400 })
    const v = await verknuepfungPruefen(p.werte)
    if (v) return NextResponse.json({ success: false, error: v }, { status: 404 })
    const res = await fetch(`${url}/rest/v1/vertraege?id=eq.${body.id}`, { method: 'PATCH', headers, body: JSON.stringify({ ...p.werte, updated_at: new Date().toISOString() }) })
    if (!res.ok) throw new Error(await res.text())
    return NextResponse.json({ success: true })
  } catch (e) {
    return serverErrorResponse(e)
  }
}
