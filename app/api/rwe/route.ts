import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { RWE_ARTEN, leseZahl, type RweArt } from '@/lib/rwe'
import { TERMIN_FELDER, vergleicheTerminplaene, type Termin, type TerminMitMarke, type TerminStatus } from '@/lib/rwe-terminplan'

// ============================================================
// SCAFFOLD OS – RWE-Modul (Rahmenpreisliste, Einsätze, Regiezettel)
// GET ?aktiv=1 → { aktiv }   (ob das Modul in dieser Instanz freigeschaltet ist)
// GET          → { leistungen, einsaetze: [{…, positionen, zettel}] }
// POST { aktion, … }  leistung_speichern | leistung_loeschen | einsatz_speichern | einsatz_loeschen | zettel_speichern | zettel_loeschen
//                     einsatz_ises (iSES-Status, Netto, Rechnungsentwurf; phase-187)
//                     einsatz_gutschrift (Gutschrift von RWE: Nummer, Datum, Netto, Brutto, Skonto; phase-191)
//                     terminplan_einspielen | pruefung_entscheiden | termin_speichern | termin_loeschen   (Terminplan, phase-186)
// Das Modul ist nur sichtbar und nutzbar, wenn in der Datenbank rwe_modul.aktiv = true gesetzt ist (phase-184).
// ============================================================

const ROLLEN = ['admin', 'disponent'] as const
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const nein = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
const SQL_HINWEIS = 'Die Datenbank ist für das RWE-Modul noch nicht vorbereitet (Phase 184, 185, 186, 187 oder 191 fehlt).'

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
const STATUS_TERMIN: TerminStatus[] = ['puenktlich', 'von_rwe_verschoben', 'vom_geruestbauer_verschoben']
/** Prüft einen vom Browser gelieferten Termin und schneidet alles ab, was nicht in die Tabelle gehört. */
function sauberTermin(v: any): Termin | null {
  const nr = Number(v?.lfd_nr)
  if (!Number.isInteger(nr) || nr <= 0 || nr > 100000) return null
  const zahl = (x: unknown) => { const n = x === null || x === undefined || x === '' ? null : Number(x); return n !== null && Number.isFinite(n) && n >= 0 && n < 10000 ? Math.round(n * 100) / 100 : null }
  return {
    lfd_nr: nr, aufbau_start: datum(v.aufbau_start), aufbau_ende: datum(v.aufbau_ende), nutzerfreigabe: datum(v.nutzerfreigabe), tage: zahl(v.tage),
    kraftwerk: text(v.kraftwerk, 120), massnahme: text(v.massnahme, 200), leistungsnr: text(v.leistungsnr, 120), bezeichnung: text(v.bezeichnung, 300), geruest_id: text(v.geruest_id, 120),
    bemerkung: text(v.bemerkung, 1000), status: STATUS_TERMIN.includes(v.status) ? v.status : null, verspaetungsgrund: text(v.verspaetungsgrund, 500), ist_tage: zahl(v.ist_tage),
  }
}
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
    // Terminplan (phase-186): fehlt die Phase, bleibt der Rest der Seite benutzbar.
    let termine: unknown[] = [], pruefungen: unknown[] = [], terminplanBereit = true
    try {
      ;[termine, pruefungen] = await Promise.all([
        rest('rwe_termine?select=*&order=aufbau_start.asc.nullslast,lfd_nr.asc&limit=2000').then((r) => r.json()),
        rest('rwe_termin_pruefungen?select=*&status=eq.offen&order=lfd_nr.asc&limit=2000').then((r) => r.json()),
      ])
    } catch (err) { if (!tabelleFehlt(String((err as Error)?.message))) throw err; terminplanBereit = false }
    const einsaetze = (e as any[]).map((x) => ({
      ...x,
      positionen: (p as any[]).filter((q) => q.einsatz_id === x.id),
      zettel: (z as any[]).filter((q) => q.einsatz_id === x.id),
    }))
    return NextResponse.json({ success: true, leistungen: l, einsaetze, termine, pruefungen, terminplanBereit })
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
    if (aktion === 'einsatz_ises') {
      const id = uuid(b.id); if (!id) return nein('Ungültige ID.')
      const patch: Record<string, unknown> = {}
      if ('ises_status' in b) patch.ises_status = text(b.ises_status, 120)
      if ('ises_netto' in b) { const n = b.ises_netto === null || b.ises_netto === '' ? null : Number(b.ises_netto); if (n !== null && !(Number.isFinite(n) && n >= 0 && n < 1e9)) return nein('Netto ungültig.'); patch.ises_netto = n === null ? null : Math.round(n * 100) / 100 }
      if ('rechnungs_entwurf_id' in b) patch.rechnungs_entwurf_id = uuid(b.rechnungs_entwurf_id)
      if (!Object.keys(patch).length) return nein('Nichts zu speichern.')
      await rest(`rwe_einsaetze?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(patch) })
      return NextResponse.json({ success: true })
    }
    if (aktion === 'einsatz_gutschrift') {
      const id = uuid(b.id); if (!id) return nein('Ungültige ID.')
      const nr = text(b.gutschrift_nr, 60); if (!nr) return nein('Die Gutschriftnummer fehlt.')
      const betrag = (v: unknown): number | null | 'fehler' => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) && n >= 0 && n < 1e9 ? Math.round(n * 100) / 100 : 'fehler' }
      const netto = betrag(b.gutschrift_netto), brutto = betrag(b.gutschrift_brutto)
      if (netto === 'fehler' || brutto === 'fehler') return nein('Netto oder Brutto der Gutschrift ist ungültig.')
      const sk = b.gutschrift_skonto_prozent === null || b.gutschrift_skonto_prozent === undefined || b.gutschrift_skonto_prozent === '' ? null : Number(b.gutschrift_skonto_prozent)
      if (sk !== null && !(Number.isFinite(sk) && sk >= 0 && sk <= 100)) return nein('Das Skonto in Prozent ist ungültig.')
      await rest(`rwe_einsaetze?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ gutschrift_nr: nr, gutschrift_datum: datum(b.gutschrift_datum), gutschrift_netto: netto, gutschrift_brutto: brutto, gutschrift_skonto_prozent: sk, gutschrift_skonto_bis: datum(b.gutschrift_skonto_bis) }) })
      return NextResponse.json({ success: true })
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
    if (aktion === 'terminplan_einspielen') {
      const roh = Array.isArray(b.termine) ? (b.termine as any[]).slice(0, 500) : []
      const datei: TerminMitMarke[] = []
      const nummern = new Set<number>()
      for (const x of roh) { const t = sauberTermin(x); if (t && !nummern.has(t.lfd_nr)) { nummern.add(t.lfd_nr); datei.push({ ...t, markiert: x?.markiert === true }) } }
      if (!datei.length) return nein('Die Datei enthält keine gültigen Termine.')
      const stand = datum(b.stand)
      const bestehend = (await rest('rwe_termine?select=*&limit=2000').then((r) => r.json())) as (Termin & { id: string })[]
      const vorher = (await rest('rwe_termin_pruefungen?select=id&limit=1').then((r) => r.json())) as unknown[]
      if (!bestehend.length && !vorher.length) {
        // Erstes Einspielen: alle Termine direkt in den eigenen Kalender
        await post('rwe_termine', datei.map(({ markiert: _m, ...t }) => ({ ...t, stand })), 'return=minimal')
        return NextResponse.json({ success: true, erstimport: true, neu: datei.length, geaendert: 0, entfallen: 0, unveraendert: 0, uebersprungen: 0 })
      }
      const v = vergleicheTerminplaene(bestehend, datei)
      const alle = (await rest('rwe_termin_pruefungen?select=id,lfd_nr,art,fingerabdruck,status&limit=5000').then((r) => r.json())) as { id: string; lfd_nr: number; art: string; fingerabdruck: string; status: string }[]
      let uebersprungen = 0
      const neueZeilen: Record<string, unknown>[] = []
      const veraltet: string[] = []
      for (const a of v.abweichungen) {
        const gleiche = alle.filter((p) => p.lfd_nr === a.lfd_nr)
        // Schon abgelehnt oder schon in der Liste: nicht noch einmal vorlegen
        if (gleiche.some((p) => p.art === a.art && p.fingerabdruck === a.fingerabdruck && (p.status === 'abgelehnt' || p.status === 'offen'))) { uebersprungen++; continue }
        for (const p of gleiche) if (p.status === 'offen') veraltet.push(p.id)
        neueZeilen.push({ lfd_nr: a.lfd_nr, art: a.art, felder: a.felder, alt: a.alt, neu: a.neu, markiert: a.neu?.markiert === true, fingerabdruck: a.fingerabdruck, stand })
      }
      // Offene Prüfungen, die in der neuen Datei nicht mehr vorkommen (zurückgenommen oder schon identisch), räumen wir ab
      const nochNoetig = new Set(v.abweichungen.map((a) => `${a.lfd_nr}|${a.art}`))
      for (const p of alle) if (p.status === 'offen' && !nochNoetig.has(`${p.lfd_nr}|${p.art}`)) veraltet.push(p.id)
      for (const id of Array.from(new Set(veraltet))) await rest(`rwe_termin_pruefungen?id=eq.${id}`, { method: 'DELETE' })
      if (neueZeilen.length) await post('rwe_termin_pruefungen', neueZeilen, 'return=minimal')
      const zaehle = (a: string) => v.abweichungen.filter((x) => x.art === a).length
      return NextResponse.json({ success: true, erstimport: false, neu: zaehle('neu'), geaendert: zaehle('geaendert'), entfallen: zaehle('entfallen'), unveraendert: v.unveraendert, uebersprungen })
    }
    if (aktion === 'pruefung_entscheiden') {
      const ids = (Array.isArray(b.ids) ? b.ids : [b.id]).map(uuid).filter((x): x is string => !!x).slice(0, 500)
      if (!ids.length) return nein('Keine Prüfung gewählt.')
      const uebernehmen = b.entscheidung === 'uebernehmen'
      if (!uebernehmen && b.entscheidung !== 'ablehnen') return nein('Unbekannte Entscheidung.')
      let erledigt = 0
      for (const id of ids) {
        const p = ((await rest(`rwe_termin_pruefungen?id=eq.${id}&status=eq.offen&select=*`).then((r) => r.json())) as any[])[0]
        if (!p) continue
        if (uebernehmen) {
          if (p.art === 'entfallen') await rest(`rwe_termine?lfd_nr=eq.${p.lfd_nr}`, { method: 'DELETE' })
          else {
            const t = sauberTermin(p.neu); if (!t) continue
            await post('rwe_termine?on_conflict=lfd_nr', { ...t, stand: datum(p.stand), updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal')
          }
        }
        await rest(`rwe_termin_pruefungen?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ status: uebernehmen ? 'uebernommen' : 'abgelehnt', entschieden_am: new Date().toISOString() }) })
        erledigt++
      }
      return NextResponse.json({ success: true, erledigt })
    }
    if (aktion === 'termin_speichern') {
      const id = uuid(b.id); if (!id) return nein('Ungültige ID.')
      const t = sauberTermin({ ...b, lfd_nr: 1 }); if (!t) return nein('Ungültige Angaben.')
      // Nur die Felder ändern, die der Browser wirklich mitschickt (der Rest bleibt wie er ist)
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
      for (const f of TERMIN_FELDER) if (f in b) patch[f] = t[f]
      if (b.einsatz_id !== undefined) patch.einsatz_id = uuid(b.einsatz_id)
      await rest(`rwe_termine?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(patch) })
      return NextResponse.json({ success: true })
    }
    if (aktion === 'termin_loeschen') {
      const id = uuid(b.id); if (!id) return nein('Ungültige ID.')
      await rest(`rwe_termine?id=eq.${id}`, { method: 'DELETE' })
      return NextResponse.json({ success: true })
    }
    return nein('Unbekannte Aktion.')
  } catch (err) {
    if (tabelleFehlt(String((err as Error)?.message))) return nein(SQL_HINWEIS, 503)
    return serverErrorResponse(err, 'rwe POST')
  }
}
