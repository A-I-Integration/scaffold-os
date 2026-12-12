// ============================================================
// SCAFFOLD OS – Abschlag in Prozent: Miete immer zu 100 % (reine Logik)
// Üblich im Gerüstbau: Der Abschlag ist ein Prozentsatz der Leistung (z. B. 65 % vom Angebotspreis), Mietzeiten werden dagegen
// voll (100 %) abgerechnet. Der Prozentsatz bezieht sich dann nur auf die Positionen ohne Miete; die Miete kommt als eigene Zeile dazu.
// Die Option „Miete zu 100 %“ lässt sich abschalten; dann gilt der Prozentsatz wie bisher für die ganze Gesamtleistung.
// ============================================================
export interface PositionLike { bezeichnung: string; menge: number; einzelpreis: number }
export interface AbschlagPosition { bezeichnung: string; menge: number; einheit: string; einzelpreis: number }

const runde = (n: number) => Math.round(n * 100) / 100
const netto = (p: PositionLike) => (Number(p.menge) || 0) * (Number(p.einzelpreis) || 0)
const fmt = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 })

/** Mietposition: Bezeichnung beginnt mit „Miet…“ (Mietverlängerung, Miete, Mietzeit). */
export const istMietPosition = (p: PositionLike): boolean => /^\s*miet/i.test(p.bezeichnung || '')

export interface AbschlagErgebnis {
  /** Summe der Mietpositionen (netto) */
  mieteNetto: number
  /** Summe aller übrigen Positionen (netto) */
  leistungNetto: number
  /** Abschlag gesamt (netto) */
  abschlagNetto: number
  /** true, wenn die Miete getrennt zu 100 % berechnet wurde */
  mieteGetrennt: boolean
  positionen: AbschlagPosition[]
}

/** Abschlag nach Prozent der Gesamtleistung; mit mieteVoll steht die Miete zu 100 % in einer eigenen Zeile. */
export function berechneProzentAbschlag(leistung: PositionLike[], prozent: number, mieteVoll: boolean): AbschlagErgebnis {
  const miete = runde(leistung.filter(istMietPosition).reduce((s, p) => s + netto(p), 0))
  const rest = runde(leistung.filter((p) => !istMietPosition(p)).reduce((s, p) => s + netto(p), 0))
  const p = Number.isFinite(prozent) && prozent > 0 ? prozent : 0
  const getrennt = mieteVoll && miete > 0
  const basis = getrennt ? rest : runde(rest + miete)
  const abschlag = runde(basis * p / 100)
  const pos: AbschlagPosition[] = []
  if (abschlag > 0) pos.push({ bezeichnung: `Abschlagszahlung Gerüstbau (${fmt(p)} % der ${getrennt ? 'Leistung ohne Miete' : 'Gesamtleistung'})`, menge: 1, einheit: 'Pauschale', einzelpreis: abschlag })
  if (getrennt && p > 0) pos.push({ bezeichnung: 'Miete (100 %)', menge: 1, einheit: 'Pauschale', einzelpreis: miete })
  return { mieteNetto: miete, leistungNetto: rest, abschlagNetto: runde(pos.reduce((s, x) => s + x.einzelpreis, 0)), mieteGetrennt: getrennt, positionen: pos }
}
