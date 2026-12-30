// ============================================================
// SCAFFOLD OS – Feldmaß-Stand je Zwischenaufmaß (reine Logik)
//
// Zu jeder Teilabrechnung hakst Du die Felder ab, die bis zum Stichtag stehen. Der Stand ist eine Momentaufnahme
// (Maße + „steht“ je Feld), so bleibt eine festgehaltene Rechnung unverändert, auch wenn das Feldmaß später geändert wird.
// Kumulierte Fläche = Summe der Felder, die stehen. Neu in dieser Abrechnung = steht jetzt und stand beim letzten
// abgerechneten Stand noch nicht (Zuordnung über Seitenname, laufende Nummer und gleiche Maße).
// Konsolen (lfm) werden mit angezeigt, haben aber keinen Einfluss auf die Fläche.
// ============================================================
import { berechneFeldmass, type Feldmass } from '@/lib/feldmass'

export interface StandFeld { breite: number; hoehe: number; flaecheM2: number; steht: boolean }
export interface StandKonsole { bezeichnung: string; anzahl: number; breite: number; lfm: number; steht: boolean }
export interface StandSeite { name: string; felder: StandFeld[]; konsolen: StandKonsole[] }
export interface FeldmassStand { seiten: StandSeite[] }

const runde2 = (n: number) => Math.round(n * 100 + 1e-7) / 100

/** Schlüssel eines Kästchens: Seite (laufende Nr. in der Berechnung), f/k, Zeile. */
export const feldKey = (seite: number, art: 'f' | 'k', zeile: number) => `${seite}:${art}:${zeile}`

/** Stand aus dem aktuellen Feldmaß bauen. `steht` entscheidet je Kästchen. */
export function standAusFeldmass(fm: Feldmass | null | undefined, steht: (key: string) => boolean): FeldmassStand {
  const e = berechneFeldmass(fm)
  return {
    seiten: e.seiten.map((s, si) => ({
      name: s.name,
      felder: s.zeilen.map((z, i) => ({ breite: z.breiteM, hoehe: z.hoeheM, flaecheM2: z.flaecheM2, steht: steht(feldKey(si, 'f', i)) })),
      konsolen: s.konsolen.map((k, i) => ({ bezeichnung: k.bezeichnung, anzahl: k.anzahl, breite: k.breiteM, lfm: k.lfm, steht: steht(feldKey(si, 'k', i)) })),
    })),
  }
}

const gleichesFeld = (a: { breite: number; hoehe: number }, b: { breite: number; hoehe: number }) => Math.abs(a.breite - b.breite) < 0.005 && Math.abs(a.hoehe - b.hoehe) < 0.005
const seite = (st: FeldmassStand | null | undefined, name: string) => st?.seiten.find((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase())

/** Vorbelegung der Kästchen: was beim vorherigen Stand schon stand (gleiche Seite, gleiche laufende Nr., gleiche Maße). */
export function vorbelegungAusVorherigem(fm: Feldmass | null | undefined, vorher: FeldmassStand | null | undefined): Set<string> {
  const e = berechneFeldmass(fm)
  const gesetzt = new Set<string>()
  e.seiten.forEach((s, si) => {
    const v = seite(vorher, s.name)
    if (!v) return
    s.zeilen.forEach((z, i) => { const f = v.felder[i]; if (f?.steht && gleichesFeld(f, { breite: z.breiteM, hoehe: z.hoeheM })) gesetzt.add(feldKey(si, 'f', i)) })
    s.konsolen.forEach((k, i) => { const x = v.konsolen[i]; if (x?.steht && Math.abs(x.anzahl * x.breite - k.lfm) < 0.01) gesetzt.add(feldKey(si, 'k', i)) })
  })
  return gesetzt
}

/** Kumulierte Fläche der Felder, die stehen. */
export function flaecheStand(st: FeldmassStand | null | undefined): number {
  return runde2((st?.seiten ?? []).reduce((a, s) => a + s.felder.reduce((b, f) => b + (f.steht ? f.flaecheM2 : 0), 0), 0))
}
export function konsolenLfmStand(st: FeldmassStand | null | undefined): number {
  return runde2((st?.seiten ?? []).reduce((a, s) => a + s.konsolen.reduce((b, k) => b + (k.steht ? k.lfm : 0), 0), 0))
}
export function felderStehen(st: FeldmassStand | null | undefined): number {
  return (st?.seiten ?? []).reduce((a, s) => a + s.felder.filter((f) => f.steht).length, 0)
}

export type FeldStatus = 'bisher' | 'neu' | 'offen'
export interface StandZeile { seite: string; nr: number; breite: number; hoehe: number; flaecheM2: number; status: FeldStatus }
export interface StandKonsolenZeile { seite: string; bezeichnung: string; anzahl: number; breite: number; lfm: number; status: FeldStatus }
export interface StandAuswertung {
  zeilen: StandZeile[]
  konsolen: StandKonsolenZeile[]
  kumuliertM2: number
  bisherM2: number
  neuM2: number
  neuLfm: number
}

/** Je Feld: bisher (stand schon beim letzten abgerechneten Stand), neu (steht jetzt dazu) oder offen (steht noch nicht). */
export function wertStandAus(st: FeldmassStand, vorher: FeldmassStand | null | undefined): StandAuswertung {
  const zeilen: StandZeile[] = []
  const konsolen: StandKonsolenZeile[] = []
  for (const s of st.seiten) {
    const v = seite(vorher, s.name)
    s.felder.forEach((f, i) => {
      const war = !!(v?.felder[i]?.steht && gleichesFeld(v.felder[i], f))
      zeilen.push({ seite: s.name, nr: i + 1, breite: f.breite, hoehe: f.hoehe, flaecheM2: f.flaecheM2, status: !f.steht ? 'offen' : war ? 'bisher' : 'neu' })
    })
    s.konsolen.forEach((k, i) => {
      const war = !!(v?.konsolen[i]?.steht && Math.abs(v.konsolen[i].lfm - k.lfm) < 0.01)
      konsolen.push({ seite: s.name, bezeichnung: k.bezeichnung, anzahl: k.anzahl, breite: k.breite, lfm: k.lfm, status: !k.steht ? 'offen' : war ? 'bisher' : 'neu' })
    })
  }
  const summe = (st2: FeldStatus) => runde2(zeilen.filter((z) => z.status === st2).reduce((a, z) => a + z.flaecheM2, 0))
  return {
    zeilen, konsolen,
    kumuliertM2: runde2(summe('bisher') + summe('neu')),
    bisherM2: summe('bisher'),
    neuM2: summe('neu'),
    neuLfm: runde2(konsolen.filter((k) => k.status === 'neu').reduce((a, k) => a + k.lfm, 0)),
  }
}

/** Gespeicherte Daten defensiv lesen. */
export function normalisiereStand(roh: unknown): FeldmassStand | undefined {
  const r = (roh && typeof roh === 'object' ? roh : null) as { seiten?: unknown } | null
  if (!r || !Array.isArray(r.seiten)) return undefined
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0)
  const seiten: StandSeite[] = r.seiten.slice(0, 20).map((s) => {
    const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>
    return {
      name: String(o.name ?? '').slice(0, 40),
      felder: (Array.isArray(o.felder) ? o.felder : []).slice(0, 200).map((f) => { const p = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>; return { breite: n(p.breite), hoehe: n(p.hoehe), flaecheM2: runde2(n(p.flaecheM2)), steht: p.steht === true } }),
      konsolen: (Array.isArray(o.konsolen) ? o.konsolen : []).slice(0, 200).map((k) => { const p = (k && typeof k === 'object' ? k : {}) as Record<string, unknown>; return { bezeichnung: String(p.bezeichnung ?? '').slice(0, 40), anzahl: n(p.anzahl), breite: n(p.breite), lfm: runde2(n(p.lfm)), steht: p.steht === true } }),
    }
  })
  return seiten.length ? { seiten } : undefined
}
