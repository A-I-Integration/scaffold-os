// ============================================================
// SCAFFOLD OS – Abschlag in Prozent: Miete immer zu 100 % (reine Logik)
// Üblich im Gerüstbau: Der Abschlag ist ein Prozentsatz der Leistung (z. B. 65 % vom Angebotspreis), Mietzeiten werden dagegen
// voll (100 %) abgerechnet. Der Prozentsatz bezieht sich dann nur auf die Positionen ohne Miete; die Miete kommt als eigene Zeile dazu.
// Die Option „Miete zu 100 %“ lässt sich abschalten; dann gilt der Prozentsatz wie bisher für die ganze Gesamtleistung.
// ============================================================
export interface PositionLike { bezeichnung: string; menge: number; einzelpreis: number; einheit?: string }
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
export function berechneProzentAbschlag(leistung: PositionLike[], prozent: number, mieteVoll: boolean, flaecheM2 = 0): AbschlagErgebnis {
  const miete = runde(leistung.filter(istMietPosition).reduce((s, p) => s + netto(p), 0))
  const rest = runde(leistung.filter((p) => !istMietPosition(p)).reduce((s, p) => s + netto(p), 0))
  const p = Number.isFinite(prozent) && prozent > 0 ? prozent : 0
  const getrennt = mieteVoll && miete > 0
  const basis = getrennt ? rest : runde(rest + miete)
  const abschlag = runde(basis * p / 100)
  const pos: AbschlagPosition[] = []
  // Gerüstleistung nach m² (Aufmaß): der Abschlag steht für den Kunden als „Aufmaß“ in m² – alle m² zum Preis je m² mal Prozentsatz –
  // statt als eine Pauschale. Alles, was nicht in m² abgerechnet wird (Kran, Fahrt …), bleibt eine Pauschalzeile.
  // Sind die Gerüstzeilen Pauschalen (z. B. „Gerüstbau gemäß Angebot“), liefert die bekannte Gesamtfläche die m².
  const direkt = leistung.filter((x) => !istMietPosition(x) && x.einheit === 'm²' && (Number(x.menge) || 0) > 0)
  const m2Pos = direkt.length > 0 ? direkt : (flaecheM2 > 0 ? leistung.filter((x) => !istMietPosition(x) && /^\s*gerüst/i.test(x.bezeichnung || '')) : [])
  const m2Menge = direkt.length > 0 ? runde(direkt.reduce((a, x) => a + (Number(x.menge) || 0), 0)) : runde(flaecheM2)
  const m2Netto = runde(m2Pos.reduce((a, x) => a + netto(x), 0))
  if (p > 0 && m2Menge > 0 && m2Netto > 0) {
    const ep = runde((m2Netto * p / 100) / m2Menge)
    if (ep > 0) pos.push({ bezeichnung: `Aufmaß Gerüstbau (Abschlag ${fmt(p)} %)`, menge: m2Menge, einheit: 'm²', einzelpreis: ep })
    const uebrig = runde(basis - m2Netto)
    const restAbschlag = runde(uebrig * p / 100)
    if (restAbschlag > 0) pos.push({ bezeichnung: `Abschlagszahlung weitere Leistungen (${fmt(p)} %)`, menge: 1, einheit: 'Pauschale', einzelpreis: restAbschlag })
  } else if (abschlag > 0) {
    pos.push({ bezeichnung: `Abschlagszahlung Gerüstbau (${fmt(p)} % der ${getrennt ? 'Leistung ohne Miete' : 'Gesamtleistung'})`, menge: 1, einheit: 'Pauschale', einzelpreis: abschlag })
  }
  if (getrennt && p > 0) pos.push({ bezeichnung: 'Miete (100 %)', menge: 1, einheit: 'Pauschale', einzelpreis: miete })
  return { mieteNetto: miete, leistungNetto: rest, abschlagNetto: runde(pos.reduce((s, x) => s + x.menge * x.einzelpreis, 0)), mieteGetrennt: getrennt, positionen: pos }
}
