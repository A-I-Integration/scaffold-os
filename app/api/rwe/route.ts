import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { RWE_ARTEN, leseZahl, type RweArt } from '@/lib/rwe'

// ============================================================
// SCAFFOLD OS – RWE-Modul (Rahmenpreisliste, Einsätze, Regiezettel)
// GET ?aktiv=1 → { aktiv }   (ob das Modul in dieser Instanz freigeschaltet ist)
// GET          → { leistungen, einsaetze: [{…, positionen, zettel}] }
// POST { aktion, … }  leistung_speichern | leistung_loeschen | einsatz_speichern | einsatz_loeschen | zettel_speichern | zettel_loeschen
// Das Modul ist nur sichtbar und nutzbar, wenn in der Datenbank rwe_modul.aktiv = true gesetzt ist (phase-184).
// ============================================================

const ROLLEN = ['admin', 'disponent'] as const
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const nein = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
const SQL_HINWEIS = 'Die Datenbank ist für das RWE-Modul noch nicht vorbereitet (Phase 184 oder 185 fehlt).'

async function rest(pfad: string, init?: RequestInit) {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) }, cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return r
}
const tabelleFehlt = (t: string) => /(42P01|PGRST205|does not exist|schema cache)/i.test(t)
async function modulAktiv(): Promise<boolean> {
  try { const r = await rest('rwe_modul?select=aktiv&limit=1'); return (await r.json())?.[0]?.aktiv === true } catch { return false }
}
const text = (v: unknown, max = 200): string | null => { const t = typeof v === 'string' ? v.trim().slice(0, max) : ''; return t || null }
const datum = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const uuid = (v: unknown): string | null => (typeof v === 'string' && UUID.test(v) ? v : null)
const art = (v: unknown): RweArt => (RWE_ARTEN.includes(v as RweArt) ? (v as RweArt) : 'sonstige')

export async function GET(req: NextRequest) {
  const g = await pruefeRolle(ROLLEN); if (!g.ok) return g.response
  try {
    const aktiv = await modulAktiv()
    if (req.nextUrl.searchParams.get('aktiv')) return NextResponse.json({ success: true, aktiv })
    if (!aktiv) return nein('Das RWE-Modul ist nicht freigeschaltet.', 403)
    const [l, e, p, z] = await Promise.all([
      rest('rwe_leistungen?select=*&order=leistungsnr.asc').then((r) => r.json()),
      rest('rwe_einsaetze?select=*&order=created_at.desc&limit=300').then((r) => r.json()),
      rest('rwe_einsatz_positionen?select=*&order=sort.asc&limit=5000').then((r) => r.json()),
      rest('rwe_regiezettel?select=*&order=datum.asc&limit=5000').then((r) => r.json()),
    ])
    const einsaetze = (e as any[]).map((x) => ({
      ...x,
      positionen: (p as any[]).filter((q) => q.einsatz_id === x.id),
      zettel: (z as any[]).filter((q) => q.einsatz_id === x.id),
    }))
    return NextResponse.json({ success: true, leistungen: l, einsaetze })
  } catch (err) {
    if (tabelleFehlt(String((err as Error)?.message))) return nein(SQL_HINWEIS, 503)
    return serverErrorResponse(err, 'rwe GET')
  }
}

export async function POST(req: NextRequest) {
  const g = await pruefeRolle(ROLLEN); if (!g.ok) return g.response
  const b = (await req.json().catch(() => ({}))) as Record<string, any>
  try {
    if (!(await modulAktiv())) return nein('Das RWE-Modul ist nicht freigeschaltet.', 403)
    const aktion = String(b.aktion || '')
    const post = (tabelle: string, body: unknown, prefer = 'return=representation') => rest(tabelle, { method: 'POST', headers: { Prefer: prefer }, body: JSON.stringify(body) })

    if (aktion === 'leistung_speichern') {
      const nr = text(b.leistungsnr, 40), tx = text(b.leistungstext, 200), preis = leseZahl(b.einzelpreis)
      if (!nr || !tx) return nein('Leistungsnummer und Text sind Pflicht.')
      if (preis === null) return nein('Der Einzelpreis ist keine gültige Zahl.')
      const zeile = { leistungsnr: nr, ises_nr: text(b.ises_nr, 40), leistungstext: tx, einheit: text(b.einheit, 12) || 'STD', einzelpreis: preis, art: art(b.art), aktiv: b.aktiv !== false }
      const id = uuid(b.id)
      if (id) await rest(`rwe_leistungen?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(zeile) })
      else await post('rwe_leistungen?on_conflict=leistungsnr', zeile, 'resolution=merge-duplicates,return=minimal')
      return NextResponse.json({ success: true })
    }
    if (aktion === 'leistung_loeschen') {
      const id = uuid(b.id); if (!id) return nein('Ungültige ID.')
      await rest(`rwe_leistungen?id=eq.${id}`, { method: 'DELETE' })
      return NextResponse.json({ success: true })
    }
    if (aktion === 'einsatz_speichern') {
      const zeile = {
        scaffeye: text(b.scaffeye, 120), sachkonto: text(b.sachkonto, 40), geruestart: text(b.geruestart, 160), lastklasse: text(b.lastklasse, 60), angefordert_durch: text(b.angefordert_durch, 120), angefordert_am: datum(b.angefordert_am),
        projekt_id: uuid(b.projekt_id), ses_nr: text(b.ses_nr, 40), bestellposition: text(b.bestellposition, 60), werk: text(b.werk, 120),
        zeitraum_von: datum(b.zeitraum_von), zeitraum_bis: datum(b.zeitraum_bis), kontierung: text(b.kontierung, 60), bemerkung: text(b.bemerkung, 500),
        status: ['offen', 'erfasst', 'abgerechnet'].includes(b.status) ? b.status : 'offen',
      }
      let id = uuid(b.id)
      if (id) await rest(`rwe_einsaetze?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(zeile) })
      else { const r = await post('rwe_einsaetze', zeile); id = (await r.json())?.[0]?.id }
      if (Array.isArray(b.positionen)) {
        const pos = (b.positionen as any[]).slice(0, 60).map((p, i) => {
          const preis = leseZahl(p.einzelpreis); const m = p.menge_manuell === null || p.menge_manuell === '' || p.menge_manuell === undefined ? null : leseZahl(p.menge_manuell)
          return { einsatz_id: id, sort: i, leistungsnr: text(p.leistungsnr, 40) || '', ises_nr: text(p.ises_nr, 40), leistungstext: text(p.leistungstext, 200) || '', einheit: text(p.einheit, 12) || 'STD', einzelpreis: preis ?? 0, art: art(p.art), menge_manuell: m }
        }).filter((p) => p.leistungsnr)
        await rest(`rwe_einsatz_positionen?einsatz_id=eq.${id}`, { method: 'DELETE' })
        if (pos.length) await post('rwe_einsatz_positionen', pos, 'return=minimal')
      }
      return NextResponse.json({ success: true, id })
    }
    if (aktion === 'einsatz_loeschen') {
      const id = uuid(b.id); if (!id) return nein('Ungültige ID.')
      await rest(`rwe_einsaetze?id=eq.${id}`, { method: 'DELETE' })
      return NextResponse.json({ success: true })
    }
    if (aktion === 'zettel_speichern') {
      const einsatz = uuid(b.einsatz_id); if (!einsatz) return nein('Einsatz fehlt.')
      const std = leseZahl(b.stunden ?? 0), anf = leseZahl(b.anfahrten ?? 0)
      if (std === null || anf === null) return nein('Stunden und Anfahrten müssen Zahlen sein.')
      const zeile = { einsatz_id: einsatz, datum: datum(b.datum) || new Date().toISOString().slice(0, 10), mitarbeiter: text(b.mitarbeiter, 120), stunden: std, anfahrten: anf }
      const id = uuid(b.id)
      if (id) await rest(`rwe_regiezettel?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(zeile) })
      else await post('rwe_regiezettel', zeile, 'return=minimal')
      return NextResponse.json({ success: true })
    }
    if (aktion === 'zettel_loeschen') {
      const id = uuid(b.id); if (!id) return nein('Ungültige ID.')
      await rest(`rwe_regiezettel?id=eq.${id}`, { method: 'DELETE' })
      return NextResponse.json({ success: true })
    }
    return nein('Unbekannte Aktion.')
  } catch (err) {
    if (tabelleFehlt(String((err as Error)?.message))) return nein(SQL_HINWEIS, 503)
    return serverErrorResponse(err, 'rwe POST')
  }
}
