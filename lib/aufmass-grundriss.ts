// ============================================================
// SCAFFOLD OS – Aufmaß-Cockpit: Ergebnis der Plan-/Bild-Auswertung in das Aufmaß übernehmen (reine Logik)
//
// Die Auswertung (Zeichenlinien eines PDF-Plans oder KI-Analyse eines Bildes) liefert Vorschläge für Länge, Breite,
// Höhe, Traufhöhe, Dachform, Hauseingänge, Hindernisse, Garagen und Durchfahrt. Übernommen wird nur auf Klick:
//   • „nur leere Felder“  – vorhandene Angaben bleiben, es wird nur ergänzt
//   • „ersetzen“          – vorhandene Angaben werden durch die erkannten ersetzt
// Geänderte Maße der Hauptfassade tragen das Kennzeichen „aus dem Plan“ (hauptAusPlan), bis sie von Hand gespeichert sind.
// Eine nur geschätzte Höhe wird nie still übernommen: sie steht in der Vorschau als Schätzung und zählt wie ein Vorschlag.
// ============================================================

export const GRUNDRISS_DACHFORMEN = ['Satteldach', 'Flachdach', 'Pultdach', 'Walmdach', 'Mansarddach', 'Zeltdach']
export const GRUNDRISS_HINDERNISSE = ['Erker', 'Balkon', 'Wintergarten', 'Kamin', 'Gaube', 'Markise']

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const zahlText = (v: unknown): string => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? String(Math.round(n * 100) / 100) : '' }
const vorhanden = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== ''

export interface GrundrissZeile { feld: string; name: string; alt: string; neu: string; /** true: Höhe ist nur geschätzt */ geschaetzt?: boolean }

interface Erkannt { laenge: string; breite: string; hoehe: string; hoeheGeschaetzt: boolean; traufhoehe: string; dachform: string; hauseingaenge: string; hindernisse: string[]; garagen: boolean; durchfahrt: boolean }
function erkannt(daten: unknown): Erkannt {
  const g = obj(daten)
  const hoehe = zahlText(g.hoehe)
  return {
    laenge: zahlText(g.laenge), breite: zahlText(g.breite),
    hoehe: hoehe || zahlText(g.hoehe_geschaetzt), hoeheGeschaetzt: !hoehe && zahlText(g.hoehe_geschaetzt) !== '',
    traufhoehe: zahlText(g.traufhoehe),
    dachform: typeof g.dachform === 'string' && GRUNDRISS_DACHFORMEN.includes(g.dachform) ? g.dachform : '',
    hauseingaenge: zahlText(g.hauseingaenge),
    hindernisse: Array.isArray(g.hindernisse) ? GRUNDRISS_HINDERNISSE.filter((h) => (g.hindernisse as unknown[]).includes(h)) : [],
    garagen: g.garagen === true, durchfahrt: g.durchfahrt === true,
  }
}

const de = (t: string) => t.replace('.', ',')
const ja = (b: unknown) => (b === true ? 'ja' : '')

/** Was die Auswertung erkannt hat, neben dem heutigen Stand. Nur Felder mit erkanntem Wert. */
export function grundrissVorschau(step2: unknown, daten: unknown): GrundrissZeile[] {
  const s = obj(step2), e = erkannt(daten)
  const z: GrundrissZeile[] = []
  const m = (feld: string, name: string, neu: string, extra: Partial<GrundrissZeile> = {}) => { if (neu) z.push({ feld, name, alt: vorhanden(s[feld]) ? de(String(s[feld])) : '', neu: de(neu), ...extra }) }
  m('laenge', 'Länge Hauptfassade (m)', e.laenge)
  m('hoehe', e.hoeheGeschaetzt ? 'Höhe (m), geschätzt' : 'Höhe (m)', e.hoehe, e.hoeheGeschaetzt ? { geschaetzt: true } : {})
  m('breite', 'Breite des Gebäudes (m)', e.breite)
  m('traufhoehe', 'Traufhöhe (m)', e.traufhoehe)
  m('dachform', 'Dachform', e.dachform)
  m('hauseingaenge', 'Hauseingänge', e.hauseingaenge)
  if (e.hindernisse.length > 0) z.push({ feld: 'hindernisse', name: 'Hindernisse', alt: Array.isArray(s.hindernisse) ? (s.hindernisse as string[]).join(', ') : '', neu: e.hindernisse.join(', ') })
  if (e.garagen) z.push({ feld: 'garagen', name: 'Garagen / Nebengebäude', alt: ja(s.garagen), neu: 'ja' })
  if (e.durchfahrt) z.push({ feld: 'durchfahrt', name: 'Durchfahrt freizuhalten', alt: ja(s.durchfahrt), neu: 'ja' })
  return z
}

/** Übernimmt die erkannten Werte. Liefert das neue step2 und die Zahl der geänderten Felder (0 = nichts zu tun). */
export function uebernimmGrundriss(step2: unknown, daten: unknown, ersetzen: boolean): { step2: Obj; geaendert: number } {
  const s = obj(step2), e = erkannt(daten)
  const neu: Obj = { ...s }
  let n = 0
  const setze = (feld: string, wert: string) => { if (wert && (ersetzen || !vorhanden(s[feld])) && String(s[feld] ?? '') !== wert) { neu[feld] = wert; n++; return true } return false }
  const lGeaendert = setze('laenge', e.laenge)
  const hGeaendert = setze('hoehe', e.hoehe)
  if (lGeaendert || hGeaendert) neu.hauptAusPlan = true
  setze('breite', e.breite); setze('traufhoehe', e.traufhoehe); setze('dachform', e.dachform); setze('hauseingaenge', e.hauseingaenge)
  if (e.hindernisse.length > 0) {
    const alt = Array.isArray(s.hindernisse) ? (s.hindernisse as string[]) : []
    const ziel = ersetzen ? e.hindernisse : Array.from(new Set([...alt, ...e.hindernisse]))
    if (ziel.join('|') !== alt.join('|')) { neu.hindernisse = ziel; n++ }
  }
  if (e.garagen && s.garagen !== true) { neu.garagen = true; n++ }
  if (e.durchfahrt && s.durchfahrt !== true) { neu.durchfahrt = true; n++ }
  return { step2: neu, geaendert: n }
}
