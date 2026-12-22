// ============================================================
// SCAFFOLD OS – Freies Angebot: mehrere feste Positionen zu EINER Pauschale zusammenfassen (reine Logik).
// Alle Texte bleiben erhalten: Der Text der Pauschale besteht aus den Texten der zusammengefassten Positionen (Menge und Einheit stehen davor,
// wenn sie von „1 Stück“ abweichen). Titel, Textzeilen und Eventualpositionen („nur EP“) bleiben unverändert stehen.
// Typischer Fall: Der Kunde hat nachverhandelt, abgerechnet wird nur noch eine Pauschale, die Beschreibung bleibt vollständig.
// ============================================================
import { leseZahl } from '@/lib/freies-angebot'

export interface PauschaleZeile { text: string; menge: string; einheit: string; ep: string; eventual: boolean; titel?: boolean; hinweis?: boolean }

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const runde = (n: number) => Math.round(n * 100) / 100

/** Zeilen, die sich zusammenfassen lassen: feste Positionen mit Text, keine Titel, Textzeilen oder Eventualpositionen. */
export function zusammenfassbar(z: PauschaleZeile): boolean { return !z.titel && !z.hinweis && !z.eventual && z.text.trim() !== '' }

export function zusammenfassbareIndizes(zeilen: PauschaleZeile[]): number[] {
  return zeilen.flatMap((z, i) => (zusammenfassbar(z) ? [i] : []))
}

/** Summe (Euro, netto) der gewählten Positionen: Menge mal Einzelpreis; ungültige Zahlen zählen als 0. */
export function summeAuswahl(zeilen: PauschaleZeile[], idx: number[]): number {
  return runde(idx.reduce((s, i) => s + (leseZahl(zeilen[i]?.menge) ?? 0) * (leseZahl(zeilen[i]?.ep) ?? 0), 0))
}

function textMitMenge(z: PauschaleZeile): string {
  const m = leseZahl(z.menge)
  const abweichend = m !== null && m !== 1 && m !== 0
  const praefix = abweichend ? `${eur(m!).replace(/,00$/, '')} ${z.einheit}`.trim() + ' ' : ''
  return praefix + z.text.trim()
}

/**
 * Fasst die gewählten Positionen (Indizes) zu einer Pauschale zusammen. Die neue Zeile steht an der Stelle der ersten gewählten Position.
 * pauschalEp: der Pauschalpreis (Text, deutsches Zahlenformat); leer = Summe der gewählten Positionen.
 * Gibt null zurück, wenn weniger als zwei zusammenfassbare Positionen gewählt sind oder der Preis ungültig ist.
 */
export function fasseZuPauschale<Z extends PauschaleZeile>(zeilen: Z[], idx: number[], pauschalEp: string): Z[] | null {
  const gueltig = Array.from(new Set(idx)).filter((i) => zeilen[i] && zusammenfassbar(zeilen[i])).sort((a, b) => a - b)
  if (gueltig.length < 2) return null
  const preis = pauschalEp.trim() === '' ? summeAuswahl(zeilen, gueltig) : leseZahl(pauschalEp)
  if (preis === null || !Number.isFinite(preis) || Math.abs(preis) > 1e8) return null
  const neu = { ...zeilen[gueltig[0]], text: gueltig.map((i) => textMitMenge(zeilen[i])).join('\n\n'), menge: '1', einheit: 'psch', ep: eur(runde(preis)), eventual: false } as Z
  delete (neu as PauschaleZeile & { zeitraum?: string; zeitraumVon?: string; zeitraumBis?: string }).zeitraum
  delete (neu as PauschaleZeile & { zeitraumVon?: string }).zeitraumVon
  delete (neu as PauschaleZeile & { zeitraumBis?: string }).zeitraumBis
  const weg = new Set(gueltig.slice(1))
  return zeilen.flatMap((z, i) => (i === gueltig[0] ? [neu] : weg.has(i) ? [] : [z]))
}
