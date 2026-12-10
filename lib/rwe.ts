// ============================================================
// SCAFFOLD OS – RWE-Modul: Rechenlogik (rein, ohne Datenbank)
// Rahmenvertrag mit festen Preisen: Je Einsatz gelten die Positionen der Anforderung (Stundensatz, An-/Abfahrt, Sonstiges).
// Stunden und An-/Abfahrten kommen aus den Regiezetteln; je Position lässt sich die Menge von Hand überschreiben.
// Wert je Position = Menge × Einzelpreis auf 2 Stellen gerundet, Netto = Summe der Werte (wie im iSES-Erfassungsblatt).
// ============================================================

export type RweArt = 'stunden' | 'anfahrt' | 'sonstige'
export const RWE_ARTEN: RweArt[] = ['stunden', 'anfahrt', 'sonstige']
export const RWE_ART_LABEL: Record<RweArt, string> = { stunden: 'Stunden', anfahrt: 'An-/Abfahrt', sonstige: 'Sonstiges' }

export interface RwePosition {
  leistungsnr: string; ises_nr?: string | null; leistungstext: string; einheit: string; einzelpreis: number; art: RweArt
  menge_manuell?: number | null
}
export interface RweZettel { datum?: string; mitarbeiter?: string | null; stunden: number; anfahrten: number }
export interface RweZeile { pos: number; leistungsnr: string; ises_nr: string; leistungstext: string; einheit: string; menge: number; einzelpreis: number; wert: number; manuell: boolean }

export const runde2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100

/** Zahl aus Eingabe wie „7,5“, „1.234,50“ oder 7.5; Unlesbares → null. Negative Zahlen gelten nicht. */
export function leseZahl(roh: unknown): number | null {
  if (typeof roh === 'number') return Number.isFinite(roh) && roh >= 0 ? roh : null
  if (typeof roh !== 'string') return null
  const t = roh.trim().replace(/\s/g, '')
  if (!t) return null
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  if (!/^\d+(\.\d+)?$/.test(norm)) return null
  return Number(norm)
}

export const summeStunden = (z: RweZettel[]): number => runde2(z.reduce((a, r) => a + (Number(r.stunden) || 0), 0))
export const summeAnfahrten = (z: RweZettel[]): number => runde2(z.reduce((a, r) => a + (Number(r.anfahrten) || 0), 0))

/** Wirksame Menge einer Position: von Hand gesetzt, sonst aus den Regiezetteln (Stunden bzw. An-/Abfahrt), sonst 0. */
export function positionsMenge(p: RwePosition, zettel: RweZettel[]): number {
  if (p.menge_manuell != null && Number.isFinite(Number(p.menge_manuell))) return runde2(Number(p.menge_manuell))
  if (p.art === 'stunden') return summeStunden(zettel)
  if (p.art === 'anfahrt') return summeAnfahrten(zettel)
  return 0
}

/** Zeilen in der Reihenfolge der Anforderung, Positionsnummern 10, 20, 30 … wie im iSES. */
export function erfassungsZeilen(positionen: RwePosition[], zettel: RweZettel[]): RweZeile[] {
  return positionen.map((p, i) => {
    const menge = positionsMenge(p, zettel)
    const preis = runde2(Number(p.einzelpreis) || 0)
    return {
      pos: (i + 1) * 10, leistungsnr: p.leistungsnr, ises_nr: (p.ises_nr || '').trim() || p.leistungsnr, leistungstext: p.leistungstext, einheit: p.einheit,
      menge, einzelpreis: preis, wert: runde2(menge * preis), manuell: p.menge_manuell != null,
    }
  })
}
export const nettoSumme = (zeilen: RweZeile[]): number => runde2(zeilen.reduce((a, z) => a + z.wert, 0))

/** Hinweise vor dem Abtippen: leere Mengen, doppelte Leistungsnummern, fehlende Kopfdaten. */
export function rweHinweise(e: { ses_nr?: string | null; bestellposition?: string | null; kontierung?: string | null }, zeilen: RweZeile[]): string[] {
  const h: string[] = []
  if (!zeilen.length) h.push('Es sind noch keine Positionen angelegt.')
  const gesehen = new Set<string>()
  for (const z of zeilen) {
    if (gesehen.has(z.leistungsnr)) h.push(`Leistungsnummer ${z.leistungsnr} kommt mehrfach vor.`)
    gesehen.add(z.leistungsnr)
    if (z.menge <= 0) h.push(`Position ${z.pos} (${z.leistungstext}) hat keine Menge.`)
  }
  if (!e.bestellposition?.trim()) h.push('Bestellposition fehlt.')
  if (!e.kontierung?.trim()) h.push('Kontierung fehlt.')
  return h
}

/** Neue Positionen für einen Einsatz aus der Rahmenpreisliste (Preis und Art werden kopiert, spätere Preisänderungen verändern alte Einsätze nicht). */
export function positionAusLeistung(l: { leistungsnr: string; ises_nr?: string | null; leistungstext: string; einheit: string; einzelpreis: number; art: RweArt }): RwePosition {
  return { leistungsnr: l.leistungsnr, ises_nr: l.ises_nr || null, leistungstext: l.leistungstext, einheit: l.einheit, einzelpreis: Number(l.einzelpreis), art: l.art, menge_manuell: null }
}
