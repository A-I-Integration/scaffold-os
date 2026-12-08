// ============================================================
// SCAFFOLD OS – Mietregel im Angebot: „Miete ab der n. Woche zu Satz y“ (reine Logik)
//
// Im Gerüstpreis ist eine Standzeit enthalten (Grundvorhaltung, z. B. 4 Wochen). Danach wird Miete berechnet:
// entweder ein fester Betrag je Woche oder ein Satz je m² Gerüstfläche und Woche.
//
// Gespeichert wird die Regel bei den Angebots-Anpassungen (`angebotAnpassungen.miete`). Die beiden schon vorhandenen
// Felder `wochen` (berechnete Mietwochen) und `preisProWoche` bleiben die maßgeblichen Werte – Angebot, Schlussrechnung,
// Mietabrechnung und Standzeit-Abrechnung lesen sie wie bisher. Ist eine Regel eingetragen, werden sie daraus errechnet:
//   preisProWoche = Satz (je Woche) bzw. Satz × Fläche (je m² und Woche)
//   wochen        = geplante Standzeit − enthaltene Wochen (nie negativ; ohne geplante Standzeit 0)
// Ohne Regel (kein Satz) gelten die von Hand eingetragenen Werte unverändert.
// ============================================================

export type MietBasis = 'woche' | 'm2woche'
export interface MieteFelder {
  aktiv: boolean
  /** berechnete Mietwochen (über die enthaltene Standzeit hinaus) */
  wochen: string
  /** Miete je Woche in Euro */
  preisProWoche: string
  /** im Preis enthaltene Standzeit in Wochen (Grundvorhaltung) */
  inklWochen?: string
  /** geplante Standzeit gesamt in Wochen */
  standzeit?: string
  /** Mietsatz: Euro je Woche oder Euro je m² und Woche */
  satz?: string
  basis?: MietBasis
}

const zahl = (v: unknown): number => { const n = parseFloat(String(v ?? '').trim().replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : 0 }
const r2 = (v: number) => Math.round(v * 100) / 100
const eur = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const feld = (v: number) => String(r2(v)).replace('.', ',')

/** Ist eine Regel eingetragen (Satz größer 0)? */
export const hatMietregel = (m: Partial<MieteFelder> | null | undefined): boolean => zahl(m?.satz) > 0

/** Erste Woche, in der Miete anfällt (enthaltene Wochen + 1). */
export const mietAbWoche = (m: Partial<MieteFelder>): number => Math.floor(zahl(m.inklWochen)) + 1

/** Miete je Woche aus der Regel; null, wenn je m² gerechnet wird, die Fläche aber noch fehlt. */
export function mietPreisProWoche(m: Partial<MieteFelder>, flaecheM2: number): number | null {
  if (!hatMietregel(m)) return null
  if (m.basis === 'm2woche') return flaecheM2 > 0 ? r2(zahl(m.satz) * flaecheM2) : null
  return r2(zahl(m.satz))
}

/** Trägt die aus der Regel errechneten Werte in `wochen` und `preisProWoche` ein. Ohne Regel bleibt alles, wie es ist. */
export function wendeMietregelAn<T extends MieteFelder>(m: T, flaecheM2: number): T {
  if (!hatMietregel(m)) return m
  const preis = mietPreisProWoche(m, flaecheM2)
  const wochen = Math.max(0, Math.ceil(zahl(m.standzeit)) - Math.floor(zahl(m.inklWochen)))
  const neu = { ...m, wochen: String(wochen), preisProWoche: preis === null ? '' : feld(preis) }
  return neu.wochen === m.wochen && neu.preisProWoche === m.preisProWoche ? m : neu
}

/** Die Bedingung als Satz fürs Angebot; null ohne Regel. */
export function mietBedingung(m: Partial<MieteFelder>, flaecheM2: number): string | null {
  if (!hatMietregel(m)) return null
  const inkl = Math.floor(zahl(m.inklWochen)), ab = inkl + 1
  const preis = mietPreisProWoche(m, flaecheM2)
  const satz = m.basis === 'm2woche'
    ? `${eur(zahl(m.satz))} € je m² und Woche${preis !== null ? ` (bei ${eur(flaecheM2)} m² = ${eur(preis)} € je Woche)` : ''}`
    : `${eur(zahl(m.satz))} € je Woche`
  return `${inkl > 0 ? `Im Preis ${inkl === 1 ? 'ist 1 Woche' : `sind ${inkl} Wochen`} Standzeit enthalten. ` : ''}Miete ab der ${ab}. Woche: ${satz}.`
}

/** Kurzform für Positionszeilen: „Miete ab der 5. Woche (6 Wo. à 30,96 €)“. */
export function mietPosition(m: MieteFelder, flaecheM2: number): string {
  if (!hatMietregel(m)) return `Mietverlängerung ${m.wochen} Wo. à ${m.preisProWoche} €`
  const w = wendeMietregelAn(m, flaecheM2)
  return `Miete ab der ${mietAbWoche(m)}. Woche (${w.wochen} Wo. à ${w.preisProWoche || '–'} €)`
}
