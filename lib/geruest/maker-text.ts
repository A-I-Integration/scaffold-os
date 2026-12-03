// ============================================================
// SCAFFOLD OS – Gerüst-Maker: Beschreibung in Worten → ausgefüllte Eingaben
//
// Die KI liest den Text nur in die vorhandenen Eingabefelder (System, Grundform, Seiten, Höhe, Breite, Treppe). Hier wird die Antwort
// lokal geprüft: nur bekannte Systeme, Grenzen wie beim Eintippen, geschlossener Grundriss. Die Geometrie rechnet danach wie immer
// die bestehende Berechnung. Was im Text nicht steht, bleibt unverändert (nichts wird geraten).
// ============================================================

import { GERUEST_SYSTEME } from '@/lib/calculations/geruest-systeme'
import { MAKER_GRENZEN, MAKER_MAX_WAENDE, MAKER_RUND_START, pruefeMakerEingabe, type MakerEingabe, type MakerWand } from '@/lib/geruest/maker'

export type MakerBeschreibung =
  | { ok: true; eingabe: MakerEingabe; zeilen: string[] }
  | { ok: false; grund: string }

const de = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 })
const zahl = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v.replace(',', '.')) : NaN
  return Number.isFinite(n) ? n : null
}
const gesetzt = (v: unknown) => v !== null && v !== undefined

/** Rohantwort der KI prüfen und auf die aktuelle Eingabe anwenden. */
export function pruefeMakerBeschreibung(roh: unknown, aktuell: MakerEingabe): MakerBeschreibung {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  if (typeof r.frage === 'string' && r.frage.trim()) return { ok: false, grund: r.frage.trim().slice(0, 300) }
  const neu: MakerEingabe = { ...aktuell, waende: aktuell.waende.map((x) => ({ ...x })) }
  const zeilen: string[] = []

  if (gesetzt(r.system_id)) {
    const s = GERUEST_SYSTEME.find((x) => x.id === r.system_id)
    if (!s) return { ok: false, grund: 'Das System aus dem Text gibt es im Maker nicht. Bitte im Feld „System“ wählen.' }
    neu.systemId = s.id
    neu.breiteM = s.rahmenBreitenM[0]
    zeilen.push(`System: ${s.hersteller} – ${s.systemName}`)
  }
  if (gesetzt(r.breite_m)) {
    const b = zahl(r.breite_m); const s = GERUEST_SYSTEME.find((x) => x.id === neu.systemId)
    if (b === null || !s || !s.rahmenBreitenM.some((x) => Math.abs(x - b) < 1e-6)) {
      return { ok: false, grund: `Diese Gerüstbreite gibt es im gewählten System nicht${s ? ` (möglich: ${s.rahmenBreitenM.map(de).join(' / ')} m)` : ''}.` }
    }
    neu.breiteM = b
  }
  if (gesetzt(r.hoehe_m)) {
    const h = zahl(r.hoehe_m)
    if (h === null || h < MAKER_GRENZEN.hoeheM[0] || h > MAKER_GRENZEN.hoeheM[1]) return { ok: false, grund: `Die Höhe muss zwischen ${MAKER_GRENZEN.hoeheM[0]} und ${MAKER_GRENZEN.hoeheM[1]} m liegen.` }
    neu.hoeheM = h
  }
  if (typeof r.treppe === 'boolean') neu.treppe = r.treppe

  const rechteck = r.rechteck && typeof r.rechteck === 'object' ? (r.rechteck as Record<string, unknown>) : null
  const seiten = Array.isArray(r.seiten) ? r.seiten : null
  const rund = r.rund && typeof r.rund === 'object' ? (r.rund as Record<string, unknown>) : null
  const formen = [rechteck, seiten, rund].filter(Boolean).length
  if (formen > 1) return { ok: false, grund: 'Der Text beschreibt mehrere Grundformen. Bitte eine Form angeben (Rechteck, Seiten oder rund).' }
  const bereichL = MAKER_GRENZEN.laengeM
  if (rechteck) {
    const l = zahl(rechteck.laenge_m), b = zahl(rechteck.breite_m)
    if (l === null || b === null || l < bereichL[0] || l > bereichL[1] || b < bereichL[0] || b > bereichL[1]) return { ok: false, grund: `Länge und Breite des Hauses müssen zwischen ${bereichL[0]} und ${bereichL[1]} m liegen.` }
    const w = (x: number): MakerWand => ({ laengeM: x, ecke: 'aussen', geruest: true })
    neu.form = 'eckig'; neu.waende = [w(l), w(b), w(l), w(b)]
    zeilen.push(`Grundriss: Rechteck ${de(l)} × ${de(b)} m, Gerüst an allen 4 Seiten`)
  } else if (seiten) {
    if (seiten.length < 4 || seiten.length > MAKER_MAX_WAENDE) return { ok: false, grund: `Ein Grundriss braucht 4 bis ${MAKER_MAX_WAENDE} Seiten.` }
    const waende: MakerWand[] = []
    for (const s of seiten) {
      const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>
      const l = zahl(o.laenge_m)
      if (l === null || l < bereichL[0] || l > bereichL[1]) return { ok: false, grund: `Jede Seitenlänge muss zwischen ${bereichL[0]} und ${bereichL[1]} m liegen.` }
      waende.push({ laengeM: l, ecke: o.ecke === 'innen' ? 'innen' : 'aussen', geruest: o.geruest === false ? false : true })
    }
    neu.form = 'eckig'; neu.waende = waende
    zeilen.push(`Grundriss: ${waende.length} Seiten (${waende.map((x) => `${de(x.laengeM)}${x.ecke === 'innen' ? ' innen' : ''}${x.geruest ? '' : ' ohne Gerüst'}`).join(' · ')} m)`)
  } else if (rund) {
    const d = zahl(rund.durchmesser_m); const k = gesetzt(rund.kanten) ? zahl(rund.kanten) : MAKER_RUND_START.kanten
    if (d === null || k === null || !Number.isInteger(k)) return { ok: false, grund: 'Für rund fehlt der Durchmesser (oder die Kantenzahl ist keine ganze Zahl).' }
    neu.form = 'rund'; neu.rund = { durchmesserM: d, kanten: k }
    zeilen.push(`Grundriss: rund, Durchmesser ${de(d)} m, ${k} Kanten${gesetzt(rund.kanten) ? '' : ' (Standardwert des Makers)'}`)
  }
  // Feldfolge je Seite (beliebige Längen, kein Katalogzwang) und Eckanker
  if (Array.isArray(r.feldfolge) && r.feldfolge.length > 0) {
    if ((neu.form ?? 'eckig') !== 'eckig') return { ok: false, grund: 'Feldfolgen gibt es nur bei eckigen Grundrissen (Seite für Seite).' }
    for (const eintrag of r.feldfolge) {
      const o = (eintrag && typeof eintrag === 'object' ? eintrag : {}) as Record<string, unknown>
      const alle = o.seite === 'alle'
      const nr = alle ? 0 : zahl(o.seite)
      if (!alle && (nr === null || !Number.isInteger(nr) || nr < 1 || nr > neu.waende.length)) return { ok: false, grund: `Die Seite der Feldfolge ist unklar (Seite 1 bis ${neu.waende.length} oder „alle“).` }
      const liesGruppen = (roh: unknown): { ok: true; folge: number[] } | { ok: false; grund: string } => {
        const folge: number[] = []
        for (const g of Array.isArray(roh) ? roh : []) {
          const go = (g && typeof g === 'object' ? g : {}) as Record<string, unknown>
          const l = zahl(go.laenge_m); const a = gesetzt(go.anzahl) ? zahl(go.anzahl) : 1
          if (l === null || !(l > 0.3 && l <= 6)) return { ok: false, grund: 'Eine Feldlänge in der Feldfolge fehlt oder liegt nicht zwischen 0,3 und 6 m.' }
          if (a === null || !Number.isInteger(a) || a < 1 || a > 60) return { ok: false, grund: 'Die Anzahl der Felder muss eine ganze Zahl von 1 bis 60 sein.' }
          for (let i = 0; i < a; i++) folge.push(Math.round(l * 100) / 100)
        }
        return { ok: true, folge }
      }
      const fa = liesGruppen(o.felder); if (!fa.ok) return fa
      const fe = liesGruppen(o.am_ende); if (!fe.ok) return fe
      const folge = fa.folge, ende = fe.folge
      if (folge.length + ende.length === 0 || folge.length + ende.length > 80) return { ok: false, grund: 'Die Feldfolge ist leer oder zu lang.' }
      const gruppiert = (f: number[]) => { const g: string[] = []; let i = 0; while (i < f.length) { let j = i; while (j < f.length && f[j] === f[i]) j++; g.push(`${j - i} × ${de(f[i])} m`); i = j } return g.join(' + ') }
      const text = [folge.length ? gruppiert(folge) : '', ende.length ? `am Ende ${gruppiert(ende)}` : ''].filter(Boolean).join(', ')
      const summe = folge.concat(ende).reduce((a, b) => a + b, 0)
      neu.waende.forEach((wd, i) => { if (alle || i === (nr as number) - 1) { wd.feldfolgeM = [...folge]; wd.feldfolgeEndeM = [...ende] } })
      zeilen.push(`${alle ? 'Alle Seiten' : `Seite ${nr}`}: Felder ${text} (Summe ${de(summe)} m, Prüfung gegen die Gerüstlänge nach dem Übernehmen)`)
    }
  }
  if (r.eckanker === true) {
    if ((neu.form ?? 'eckig') !== 'eckig') return { ok: false, grund: 'Eckanker gibt es nur bei eckigen Grundrissen.' }
    neu.eckAnker = true
    zeilen.push('Eckanker: ein Anker pro Ecke, in jeder 2. Lage (zusätzlich zur normalen Verankerung)')
  } else if (r.eckanker === false) neu.eckAnker = false
  if (neu.hoeheM !== aktuell.hoeheM) zeilen.push(`Höhe: ${de(neu.hoeheM)} m`)
  if (neu.breiteM !== aktuell.breiteM && !zeilen.some((z) => z.startsWith('System'))) zeilen.push(`Gerüstbreite: ${de(neu.breiteM)} m`)
  else if (gesetzt(r.breite_m)) zeilen.push(`Gerüstbreite: ${de(neu.breiteM)} m`)
  if (neu.treppe !== aktuell.treppe) zeilen.push(`Treppe: ${neu.treppe ? 'ja' : 'nein'}`)
  if (zeilen.length === 0) return { ok: false, grund: 'Aus dem Text konnte ich keine Angabe für den Maker übernehmen (System, Grundriss, Höhe, Breite oder Treppe).' }

  const fehler = pruefeMakerEingabe(neu)
  if (fehler.length > 0) return { ok: false, grund: fehler[0] }
  return { ok: true, eingabe: neu, zeilen }
}

// ============================================================
// Skizze / Foto → Eingaben. Die Bild-KI liefert dieselben Felder wie bei der Beschreibung in Worten, dazu "belege": die Beschriftungen,
// wie sie auf dem Bild stehen. Jede Zahl (Seitenlängen, Rechteck, Höhe, Breite) muss in diesen Beschriftungen vorkommen – sonst wird sie
// nicht übernommen (nichts schätzen, nichts rechnen). Einheiten cm/mm auf dem Bild sind erlaubt (÷100 bzw. ÷1000).
// ============================================================

/** Alle Zahlen aus den zitierten Beschriftungen, ggf. in Meter umgerechnet (Komma/Punkt, cm, mm). */
export function belegZahlenM(belege: string[]): number[] {
  const out: number[] = []
  for (const b of belege) {
    for (const m of b.matchAll(/(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?/gi)) {
      const n = parseFloat(m[1].replace(',', '.'))
      if (!Number.isFinite(n)) continue
      const u = (m[2] || '').toLowerCase()
      out.push(u === 'mm' ? n / 1000 : u === 'cm' ? n / 100 : n)
      if (!u) out.push(n / 100, n / 1000) // Zahl ohne Einheit auf einer Skizze: Meter, sonst Zentimeter/Millimeter
    }
  }
  return out
}

export function belegeAus(roh: unknown): string[] {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const b = r.belege
  const liste = Array.isArray(b) ? b : typeof b === 'object' && b ? Object.values(b as object) : []
  return liste.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 80)).slice(0, 24)
}

/** Skizzen-Antwort prüfen: erst Belege (jede Zahl steht auf dem Bild), dann wie die Beschreibung in Worten. */
export function pruefeMakerSkizze(roh: unknown, aktuell: MakerEingabe): MakerBeschreibung & { belege?: string[] } {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  if (typeof r.frage === 'string' && r.frage.trim()) return { ok: false, grund: r.frage.trim().slice(0, 300) }
  const belege = belegeAus(roh)
  const zahlen: number[] = []
  const rechteck = r.rechteck && typeof r.rechteck === 'object' ? (r.rechteck as Record<string, unknown>) : null
  if (rechteck) zahlen.push(...[zahl(rechteck.laenge_m), zahl(rechteck.breite_m)].filter((x): x is number => x !== null))
  if (Array.isArray(r.seiten)) for (const s of r.seiten) { const l = zahl((s as Record<string, unknown>)?.laenge_m); if (l !== null) zahlen.push(l) }
  const h = zahl(r.hoehe_m); if (h !== null) zahlen.push(h)
  if (zahlen.length === 0) return { ok: false, grund: 'Auf dem Bild habe ich keine lesbaren Maße gefunden. Bitte ein schärferes Foto oder die Maße eintippen.' }
  const belegt = belegZahlenM(belege)
  const fehlt = zahlen.filter((z) => !belegt.some((b) => Math.abs(b - z) < 0.006))
  if (fehlt.length > 0) return { ok: false, grund: `Die Zahl${fehlt.length > 1 ? 'en' : ''} ${fehlt.map(de).join(', ')} m ${fehlt.length > 1 ? 'stehen' : 'steht'} nicht als Beschriftung auf dem Bild. Aus Sicherheit wird nichts übernommen – bitte die Maße prüfen oder eintippen.` }
  const p = pruefeMakerBeschreibung(roh, aktuell)
  return p.ok ? { ...p, belege } : p
}
