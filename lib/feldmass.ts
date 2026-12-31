// ============================================================
// SCAFFOLD OS – Feldmaß (reine Logik)
//
// Viele Gerüstbauer rechnen nicht „Länge × Höhe je Fassade“, sondern je Seite jedes Feld einzeln:
// Feldbreite × Höhe = m², dazu Konsolen in laufenden Metern. Die Summe je Seite und die Gesamtfläche
// sind die Summe der auf zwei Nachkommastellen gerundeten Zeilen (so, wie es auf dem Papier steht).
//
// Die Höhe eines Feldes ist die Höhe des obersten Belags plus ein Zuschlag (Standard 2,00 m, änderbar).
// Hier wird nichts gespeichert und nichts gezeichnet; die Erfassung steht in components/aufmaß/FeldmassErfassung.tsx,
// das PDF in lib/feldmass-pdf.ts.
// ============================================================
import { zahlAusEingabe } from '@/lib/zahl-eingabe'

/** `lagen` (optional): Anzahl Gerüstlagen. Ist keine Höhe eingetragen, gilt Höhe = Lagen × Lagenhöhe; eine eingetragene Höhe geht vor. */
/** `anzahl` (optional): gleiche Felder in einer Zeile („5 × 2,57 m“); leer = 1. Die Berechnung zählt sie als einzelne Felder. */
export interface FeldmassFeld { breite: string; hoehe: string; lagen?: string; anzahl?: string }
export interface FeldmassKonsole { bezeichnung: string; anzahl: string; breite: string }
export interface FeldmassSeite { name: string; felder: FeldmassFeld[]; konsolen: FeldmassKonsole[] }
export interface Feldmass {
  seiten: FeldmassSeite[]
  /** Zuschlag auf die Höhe des obersten Belags, in Metern (Eingabetext, z. B. „2,00“) */
  hoehenZuschlagM: string
  /** Höhe einer Gerüstlage in Metern (Eingabetext, Vorgabe „2,00“); gilt nur für Felder mit Lagen statt Höhe */
  lagenhoeheM?: string
}

export const STANDARD_HOEHENZUSCHLAG_M = 2
export const STANDARD_LAGENHOEHE_M = 2
/** Übliche Seitennamen als Vorschlag zum Anlegen; jeder Name ist frei änderbar. */
export const STANDARD_SEITEN = ['Straßenseite', 'Rechte Seite', 'Linke Seite', 'Rückseite'] as const

export const leeresFeldmass = (): Feldmass => ({ seiten: [], hoehenZuschlagM: '2,00', lagenhoeheM: '2,00' })

const runde2 = (n: number) => Math.round(n * 100 + 1e-7) / 100
const zahl = (v: unknown) => { const n = zahlAusEingabe(v); return n > 0 ? n : 0 }

export interface FeldmassZeile { nr: number; breiteM: number; hoeheM: number; flaecheM2: number }
export interface FeldmassKonsolenZeile { bezeichnung: string; anzahl: number; breiteM: number; lfm: number }
export interface FeldmassSeiteErgebnis {
  name: string
  zeilen: FeldmassZeile[]
  summeM2: number
  konsolen: FeldmassKonsolenZeile[]
  konsolenLfm: number
}
export interface FeldmassErgebnis {
  seiten: FeldmassSeiteErgebnis[]
  gesamtM2: number
  konsolenLfm: number
  felderAnzahl: number
  /** Zeilen, die nicht zählen, weil Breite oder Höhe fehlt */
  unvollstaendig: number
}

/** Wie oft die Zeile gilt: ganze Zahl ab 1, leer oder ungültig = 1, höchstens 99. */
export function feldWiederholung(f: Pick<FeldmassFeld, 'anzahl'>): number {
  const n = Math.floor(zahl(f.anzahl))
  return n >= 1 ? Math.min(n, 99) : 1
}

/** Fläche eines Feldes, auf 2 Nachkommastellen gerundet. */
export function feldFlaeche(breiteM: number, hoeheM: number): number {
  return runde2(breiteM * hoeheM)
}

/** Wirksame Höhe eines Feldes in Metern: eingetragene Höhe, sonst Lagen × Lagenhöhe, sonst 0 (= unvollständig). */
export function feldHoeheM(f: Pick<FeldmassFeld, 'hoehe' | 'lagen'>, lagenhoeheM?: string): number {
  const h = zahl(f.hoehe)
  if (h > 0) return h
  const l = zahl(f.lagen), lh = zahlAusEingabe(lagenhoeheM) > 0 ? zahlAusEingabe(lagenhoeheM) : STANDARD_LAGENHOEHE_M
  return l > 0 ? runde2(l * lh) : 0
}

/** Höhe eines Feldes aus dem obersten Belag (Meter) plus Zuschlag. */
export function feldHoehe(obersterBelagM: number, zuschlagM: number = STANDARD_HOEHENZUSCHLAG_M): number {
  return runde2(obersterBelagM + zuschlagM)
}

export function berechneFeldmass(fm: Feldmass | null | undefined): FeldmassErgebnis {
  const seiten: FeldmassSeiteErgebnis[] = []
  let unvollstaendig = 0
  let felderAnzahl = 0
  for (const s of fm?.seiten ?? []) {
    const zeilen: FeldmassZeile[] = []
    for (const f of s.felder ?? []) {
      const b = zahl(f.breite), h = feldHoeheM(f, fm?.lagenhoeheM)
      if (b > 0 && h > 0) { for (let w = feldWiederholung(f); w > 0; w--) zeilen.push({ nr: zeilen.length + 1, breiteM: b, hoeheM: h, flaecheM2: feldFlaeche(b, h) }) }
      else if (String(f.breite ?? '').trim() || String(f.hoehe ?? '').trim() || String(f.lagen ?? '').trim()) unvollstaendig += 1
    }
    const konsolen: FeldmassKonsolenZeile[] = []
    for (const k of s.konsolen ?? []) {
      const n = zahl(k.anzahl), b = zahl(k.breite)
      if (n > 0 && b > 0) konsolen.push({ bezeichnung: String(k.bezeichnung ?? '').trim() || 'Konsole', anzahl: n, breiteM: b, lfm: runde2(n * b) })
      else if (String(k.anzahl ?? '').trim() || String(k.breite ?? '').trim()) unvollstaendig += 1
    }
    if (zeilen.length === 0 && konsolen.length === 0) continue
    felderAnzahl += zeilen.length
    seiten.push({
      name: String(s.name ?? '').trim() || `Seite ${seiten.length + 1}`,
      zeilen,
      summeM2: runde2(zeilen.reduce((a, z) => a + z.flaecheM2, 0)),
      konsolen,
      konsolenLfm: runde2(konsolen.reduce((a, k) => a + k.lfm, 0)),
    })
  }
  return {
    seiten,
    gesamtM2: runde2(seiten.reduce((a, s) => a + s.summeM2, 0)),
    konsolenLfm: runde2(seiten.reduce((a, s) => a + s.konsolenLfm, 0)),
    felderAnzahl,
    unvollstaendig,
  }
}

export const hatFeldmass = (fm: Feldmass | null | undefined): boolean => berechneFeldmass(fm).felderAnzahl > 0

const de2 = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** z. B. „2,57 m × 8,20 m = 21,07 m²“ */
export const feldmassFormel = (z: Pick<FeldmassZeile, 'breiteM' | 'hoeheM' | 'flaecheM2'>): string => `${de2(z.breiteM)} m × ${de2(z.hoeheM)} m = ${de2(z.flaecheM2)} m²`

/** Gespeicherte Daten (ältere Stände, Fremdformat) sicher in die Form bringen. */
export function normalisiereFeldmass(roh: unknown): Feldmass {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const text = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? String(v).replace('.', ',') : typeof v === 'string' ? v : '')
  const seiten: FeldmassSeite[] = (Array.isArray(r.seiten) ? r.seiten : []).map((s) => {
    const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>
    return {
      name: typeof o.name === 'string' ? o.name : '',
      felder: (Array.isArray(o.felder) ? o.felder : []).map((f) => {
        const p = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>
        const lagen = text(p.lagen), anzahl = text(p.anzahl)
        return { breite: text(p.breite), hoehe: text(p.hoehe), ...(lagen ? { lagen } : {}), ...(anzahl ? { anzahl } : {}) }
      }),
      konsolen: (Array.isArray(o.konsolen) ? o.konsolen : []).map((k) => {
        const p = (k && typeof k === 'object' ? k : {}) as Record<string, unknown>
        return { bezeichnung: typeof p.bezeichnung === 'string' ? p.bezeichnung : '', anzahl: text(p.anzahl), breite: text(p.breite) }
      }),
    }
  })
  return { seiten, hoehenZuschlagM: text(r.hoehenZuschlagM) || '2,00', lagenhoeheM: text(r.lagenhoeheM) || '2,00' }
}
