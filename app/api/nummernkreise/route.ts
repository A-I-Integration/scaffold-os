import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { KATEGORIEN, istKategorie, pruefeFormat, type NummernkreisFormat } from '@/lib/nummernkreise'

// ============================================================
// SCAFFOLD OS – Nummernkreise: Format lesen/ändern, Stand setzen, nächste Nummer ziehen
// GET                   → alle Kategorien mit Format und aktuellem Stand (Chef)
// PATCH { category, format }   → Format ändern (praefix, mit_jahr, stellen, trennzeichen, jaehrlich_zuruecksetzen)
// PATCH { category, letzte_nummer, letztes_jahr? }  → aktuellen Stand setzen (z. B. aus Erkennung übernehmen)
// POST  { category }    → nächste Nummer ziehen und zurückgeben (intern; die Oberfläche ruft das nicht an)
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const SPALTEN = 'category,praefix,mit_jahr,stellen,trennzeichen,jaehrlich_zuruecksetzen,letzte_nummer,letztes_jahr,updated_at'
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
const tabelleFehlt = (t: string) => /number_series|next_number|PGRST205|42P01|does not exist|schema cache/i.test(t)
export const MIGRATION_NUMMERN = 'Die Datenbank-Erweiterung für Nummernkreise fehlt noch (supabase/phase-165-nummernkreise.sql im Supabase SQL-Editor ausführen).'

function alsFormat(row: Record<string, unknown>): { category: string } & NummernkreisFormat {
  return {
    category: String(row.category), praefix: String(row.praefix ?? ''),
    mitJahr: row.mit_jahr === true, stellen: Number(row.stellen) || 4,
    trennzeichen: String(row.trennzeichen ?? '-'),
    jaehrlichZuruecksetzen: row.jaehrlich_zuruecksetzen === true,
    letzteNummer: Number(row.letzte_nummer) || 0, letztesJahr: row.letztes_jahr === null ? null : Number(row.letztes_jahr),
  }
}

export async function GET() {
  const r = await pruefeRolle(['admin'])
  if (!r.ok) return r.response
  try {
    const res = await fetch(`${url}/rest/v1/number_series?select=${SPALTEN}&order=category.asc`, { headers, cache: 'no-store' })
    if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehler(MIGRATION_NUMMERN, 503); throw new Error(t) }
    const roh = (await res.json()) as Record<string, unknown>[]
    const eintraege = KATEGORIEN.map((k) => {
      const z = roh.find((x) => x.category === k.id)
      return { id: k.id, name: k.name, voll: k.voll, format: z ? alsFormat(z) : { category: k.id, ...k.standard, letzteNummer: 0, letztesJahr: null } }
    })
    return NextResponse.json({ success: true, eintraege, kategorien: KATEGORIEN }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return serverErrorResponse(err, 'nummernkreise GET') }
}

export async function PATCH(req: NextRequest) {
  const r = await pruefeRolle(['admin'])
  if (!r.ok) return r.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return fehler('Ungültige Anfrage.') }
  const cat = String(b.category || '')
  if (!istKategorie(cat)) return fehler('Unbekannte Kategorie.')
  try {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: r.userId }
    if (b.format && typeof b.format === 'object') {
      const f = b.format as Record<string, unknown>
      const zuPruefen: Partial<NummernkreisFormat> = {
        praefix: String(f.praefix ?? ''), mitJahr: f.mitJahr === true, stellen: Number(f.stellen),
        trennzeichen: String(f.trennzeichen ?? '-'), jaehrlichZuruecksetzen: f.jaehrlichZuruecksetzen === true,
      }
      const err = pruefeFormat(zuPruefen); if (err) return fehler(err)
      patch.praefix = zuPruefen.praefix; patch.mit_jahr = zuPruefen.mitJahr; patch.stellen = zuPruefen.stellen
      patch.trennzeichen = zuPruefen.trennzeichen; patch.jaehrlich_zuruecksetzen = zuPruefen.jaehrlichZuruecksetzen
    }
    if (b.letzte_nummer !== undefined) {
      const n = Number(b.letzte_nummer)
      if (!Number.isInteger(n) || n < 0) return fehler('Die laufende Nummer darf nicht negativ sein.')
      patch.letzte_nummer = n
    }
    if (b.letztes_jahr !== undefined && b.letztes_jahr !== null) {
      const y = Number(b.letztes_jahr)
      if (!Number.isInteger(y) || y < 2000 || y > 2100) return fehler('Das Jahr ist ungültig.')
      patch.letztes_jahr = y
    }
    const res = await fetch(`${url}/rest/v1/number_series?category=eq.${encodeURIComponent(cat)}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(patch) })
    if (!res.ok) { const t = await res.text(); if (tabelleFehlt(t)) return fehler(MIGRATION_NUMMERN, 503); throw new Error(t) }
    const row = (await res.json())[0]
    if (!row) return fehler('Nummernkreis nicht gefunden.', 404)
    return NextResponse.json({ success: true, eintrag: alsFormat(row) })
  } catch (err) { return serverErrorResponse(err, 'nummernkreise PATCH') }
}

/** Nächste Nummer ziehen – wird nicht direkt von der Oberfläche benutzt, sondern von der Rechnungs-API. */
export async function POST(req: NextRequest) {
  const r = await pruefeRolle(['admin', 'disponent'])
  if (!r.ok) return r.response
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return fehler('Ungültige Anfrage.') }
  const cat = String(b.category || '')
  if (!istKategorie(cat)) return fehler('Unbekannte Kategorie.')
  try {
    const nr = await naechsteNummer(cat)
    return NextResponse.json({ success: true, nummer: nr })
  } catch (err: unknown) { const t = err instanceof Error ? err.message : String(err); if (tabelleFehlt(t)) return fehler(MIGRATION_NUMMERN, 503); return serverErrorResponse(err, 'nummernkreise POST') }
}

/** Nächste Nummer serverseitig ziehen (für andere API-Routen). */
export async function naechsteNummer(category: string): Promise<string> {
  const res = await fetch(`${url}/rest/v1/rpc/next_number`, { method: 'POST', headers, body: JSON.stringify({ p_category: category }) })
  if (!res.ok) throw new Error(await res.text())
  const raw = await res.json()
  const t = typeof raw === 'string' ? raw : Array.isArray(raw) && raw.length > 0 ? String(raw[0]) : ''
  if (!t) throw new Error('Nächste Nummer konnte nicht gelesen werden.')
  return t
}
