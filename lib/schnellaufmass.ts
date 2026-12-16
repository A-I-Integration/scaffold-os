// ============================================================
// SCAFFOLD OS – Aufmaß als Positionsliste (reine Logik): so wie das Büro bisher von Hand aufschreibt.
// Je Zeile eine Leistung mit Maßen; daraus wird die Menge gerechnet (Fläche, Länge, Stück oder Pauschale).
// Die Zeilen liegen im Projekt (`projects.data.schnellaufmass`) und werden als Positionen ins Angebot übernommen,
// damit Mengen nicht zweimal getippt werden.
// ============================================================
import { leseZahl, type FreiePosition } from '@/lib/freies-angebot'

export const ZEILEN_ARTEN = [
  { id: 'flaeche', name: 'Fläche (Länge × Höhe)', einheit: 'm²' },
  { id: 'laenge', name: 'Länge', einheit: 'm' },
  { id: 'volumen', name: 'Raum (Länge × Breite × Höhe)', einheit: 'm³' },
  { id: 'stueck', name: 'Stück', einheit: 'Stk.' },
  { id: 'pauschal', name: 'Pauschal', einheit: 'Psch.' },
] as const
export type ZeilenArt = (typeof ZEILEN_ARTEN)[number]['id']
export interface AufmassZeile {
  text: string
  art: ZeilenArt
  /** Meter */
  laenge: number | null
  /** Meter (Fläche, Raum) */
  hoehe: number | null
  /** Meter: zweite Höhe (z. B. links und rechts verschieden); gerechnet wird mit der mittleren Höhe (nur Fläche, Raum) */
  hoehe2?: number | null
  /** Meter (nur Raum) */
  breite?: number | null
  /** Einzelpreis netto aus dem Leistungskatalog (wird ins Angebot übernommen); leer = im Angebot eintragen */
  ep?: number | null
  /** Anzahl gleicher Teile bzw. Stückzahl; leer = 1 */
  anzahl: number | null
}
export const MAX_ZEILEN = 200
export const leereZeile = (): AufmassZeile => ({ text: '', art: 'flaeche', laenge: null, hoehe: null, anzahl: null })
export const einheitVon = (art: ZeilenArt) => ZEILEN_ARTEN.find((a) => a.id === art)!.einheit

const r2 = (n: number) => Math.round(n * 100) / 100
const mass = (v: unknown): number | null => { const n = leseZahl(v); return n !== null && n > 0 && n <= 1e6 ? r2(n) : null }

/** Höhe für die Rechnung: eine Höhe, oder der Mittelwert beider Höhen; null, solange die erste fehlt. */
const mittlereHoehe = (z: AufmassZeile): number | null => z.hoehe === null ? null : z.hoehe2 ? r2((z.hoehe + z.hoehe2) / 2) : z.hoehe

/** Menge einer Zeile; null, solange ein Maß fehlt. */
export function mengeVon(z: AufmassZeile): number | null {
  const n = z.anzahl ?? 1
  if (z.art === 'pauschal') return 1
  if (z.art === 'stueck') return z.anzahl
  if (z.art === 'laenge') return z.laenge === null ? null : r2(z.laenge * n)
  const h = mittlereHoehe(z)
  if (z.art === 'volumen') return z.laenge === null || !z.breite || h === null ? null : r2(z.laenge * z.breite * h * n)
  return z.laenge === null || h === null ? null : r2(z.laenge * h * n)
}

/** Liest gespeicherte oder eingegebene Zeilen; ganz leere Zeilen fallen weg, beschädigte Daten ergeben eine leere Liste. */
export function leseZeilen(roh: unknown): AufmassZeile[] {
  const liste = Array.isArray(roh) ? roh : roh && typeof roh === 'object' && Array.isArray((roh as { zeilen?: unknown }).zeilen) ? (roh as { zeilen: unknown[] }).zeilen : []
  const aus: AufmassZeile[] = []
  for (const r of liste.slice(0, MAX_ZEILEN)) {
    const p = (r ?? {}) as Record<string, unknown>
    const art = ZEILEN_ARTEN.some((a) => a.id === p.art) ? (p.art as ZeilenArt) : 'flaeche'
    const z: AufmassZeile = { text: String(p.text ?? '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim().slice(0, 1000), art, laenge: mass(p.laenge), hoehe: art === 'flaeche' || art === 'volumen' ? mass(p.hoehe) : null, anzahl: mass(p.anzahl) }
    if (art === 'flaeche' || art === 'volumen') { const h2 = mass(p.hoehe2); if (h2 !== null) z.hoehe2 = h2 }
    if (art === 'volumen') { const b = mass(p.breite); if (b !== null) z.breite = b }
    { const ep = leseZahl(p.ep); if (ep !== null && ep >= 0 && ep <= 1e7) z.ep = r2(ep) }
    if (art === 'pauschal' || art === 'stueck') z.laenge = null
    if (!z.text && z.laenge === null && z.hoehe === null && z.anzahl === null && !z.breite) continue
    aus.push(z)
  }
  return aus
}

/** Was vor dem Angebot noch fehlt (erste Lücke), sonst ''. */
export function pruefeZeilen(zeilen: AufmassZeile[]): string {
  if (zeilen.length === 0) return 'Bitte mindestens eine Position eintragen.'
  for (const [i, z] of zeilen.entries()) {
    if (!z.text) return `Zeile ${i + 1}: Bitte die Leistung beschreiben.`
    if (mengeVon(z) === null) return `Zeile ${i + 1}: ${z.art === 'stueck' ? 'Die Stückzahl fehlt.' : z.art === 'laenge' ? 'Die Länge fehlt.' : z.art === 'volumen' ? 'Länge, Breite oder Höhe fehlt.' : 'Länge oder Höhe fehlt.'}`
  }
  return ''
}

const de = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** Rechenweg einer Zeile für das Angebot („20,00 m × 8,00 m“), bei Stück und Pauschale leer. */
export function rechenweg(z: AufmassZeile): string {
  const mal = z.anzahl !== null && z.anzahl !== 1 ? `${de(z.anzahl).replace(/,00$/, '')} × ` : ''
  const hoehe = z.hoehe !== null && z.hoehe2 ? `(${de(z.hoehe)} m + ${de(z.hoehe2)} m) / 2` : z.hoehe !== null ? `${de(z.hoehe)} m` : ''
  if (z.art === 'flaeche' && z.laenge !== null && hoehe) return `${mal}${de(z.laenge)} m × ${hoehe}`
  if (z.art === 'volumen' && z.laenge !== null && z.breite && hoehe) return `${mal}${de(z.laenge)} m × ${de(z.breite)} m × ${hoehe}`
  if (z.art === 'laenge' && z.laenge !== null && mal) return `${mal}${de(z.laenge)} m`
  return ''
}

/** Positionen für das Angebot: Menge und Einheit aus dem Aufmaß, der Preis wird im Angebot eingetragen. */
export function zuAngebotsPositionen(zeilen: AufmassZeile[]): FreiePosition[] {
  return zeilen.map((z) => { const w = rechenweg(z); return { text: w ? `${z.text}\n${w}` : z.text, menge: mengeVon(z) ?? 0, einheit: einheitVon(z.art), ep: z.ep ?? 0, eventual: false } })
}

/** Fassade aus dem Aufmaß nach Fassaden (Länge und Höhe in Metern; fehlende Maße bleiben offen). */
export interface FassadeFuerListe { name: string; laengeM: number | null; hoeheM: number | null }
export const FASSADEN_TEXT = 'Fassadengerüst'
/**
 * Zeilen für die Positionsliste aus den Fassaden des Aufmaßes: je Fassade eine Flächenposition „Fassadengerüst <Name>“.
 * Schon vorhandene Zeilen bleiben unverändert; eine Fassade, deren Zeile es schon gibt (gleicher Text), wird nicht doppelt angelegt.
 * Fassaden ohne Länge werden übersprungen, eine fehlende Höhe bleibt offen und wird in der Liste eingetragen.
 */
export function zeilenAusFassaden(fassaden: FassadeFuerListe[], vorhandene: AufmassZeile[]): { zeilen: AufmassZeile[]; neu: number; ohneHoehe: number; ohneLaenge: number } {
  const da = new Set(vorhandene.map((z) => z.text.toLowerCase()))
  const zeilen = [...vorhandene]
  let neu = 0, ohneHoehe = 0, ohneLaenge = 0
  for (const f of fassaden) {
    if (f.laengeM === null || !(f.laengeM > 0)) { ohneLaenge++; continue }
    const text = `${FASSADEN_TEXT} ${f.name}`.trim().slice(0, 1000)
    if (da.has(text.toLowerCase()) || zeilen.length >= MAX_ZEILEN) continue
    da.add(text.toLowerCase())
    const hoehe = f.hoeheM !== null && f.hoeheM > 0 ? r2(f.hoeheM) : null
    if (hoehe === null) ohneHoehe++
    zeilen.push({ text, art: 'flaeche', laenge: r2(f.laengeM), hoehe, anzahl: null })
    neu++
  }
  return { zeilen, neu, ohneHoehe, ohneLaenge }
}

/** Trägt eine Höhe in alle Flächenpositionen ein, denen sie noch fehlt. Vorhandene Höhen bleiben. */
export function setzeFehlendeHoehen(zeilen: AufmassZeile[], hoeheM: number | null): { zeilen: AufmassZeile[]; gesetzt: number } {
  if (hoeheM === null || !(hoeheM > 0) || hoeheM > 200) return { zeilen, gesetzt: 0 }
  let gesetzt = 0
  const neu = zeilen.map((z) => { if ((z.art !== 'flaeche' && z.art !== 'volumen') || z.hoehe !== null) return z; gesetzt++; return { ...z, hoehe: r2(hoeheM) } })
  return { zeilen: neu, gesetzt }
}

/** Summe der Flächenpositionen in m². */
export const summeFlaeche = (zeilen: AufmassZeile[]) => r2(zeilen.reduce((s, z) => s + (z.art === 'flaeche' ? mengeVon(z) ?? 0 : 0), 0))

/** Art und Einheit einer Katalog-Leistung: aus der Einheit des Katalogs (m², m, m³, Stück, Pauschale); unbekannt = Fläche. */
export function artAusEinheit(einheit: string): ZeilenArt {
  const e = einheit.toLowerCase().replace(/\s/g, '')
  if (/^(m3|m³|cbm|kubikmeter)/.test(e)) return 'volumen'
  if (/^(m2|m²|qm)/.test(e)) return 'flaeche'
  if (/^(lfm|lfd|m$|meter|m\/)/.test(e)) return 'laenge'
  if (/^(stk|stück|stueck|st\.?$)/.test(e)) return 'stueck'
  if (/^(psch|pauschal|pauschale)/.test(e)) return 'pauschal'
  return 'flaeche'
}
