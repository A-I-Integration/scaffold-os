// RWE-Terminplan: Excel-Blatt lesen (Spalten über die Kopfzeile, Status über die Zellfarbe) und Stände miteinander vergleichen.
// Reine Funktionen ohne Netzwerk, damit Parser und Vergleich testbar sind.
import { leseZahl } from '@/lib/rwe'

export type TerminStatus = 'puenktlich' | 'von_rwe_verschoben' | 'vom_geruestbauer_verschoben'
export const TERMIN_STATUS_LABEL: Record<TerminStatus, string> = {
  puenktlich: 'Pünktlich',
  von_rwe_verschoben: 'Von RWE verschoben',
  vom_geruestbauer_verschoben: 'Vom Gerüstbauer verschoben',
}
/** Farben der Legende im Terminplan (Spalte KPI). */
const STATUS_FARBE: Record<string, TerminStatus> = { '92D050': 'puenktlich', FFFF00: 'von_rwe_verschoben', FF0000: 'vom_geruestbauer_verschoben' }
/** Orange kennzeichnet in der Datei neue oder geänderte Zeilen („Änderung/Neu“). */
const MARKIERUNG = 'FFC000'

export interface Termin {
  lfd_nr: number
  aufbau_start: string | null
  aufbau_ende: string | null
  nutzerfreigabe: string | null
  tage: number | null
  kraftwerk: string | null
  massnahme: string | null
  leistungsnr: string | null
  bezeichnung: string | null
  geruest_id: string | null
  bemerkung: string | null
  status: TerminStatus | null
  verspaetungsgrund: string | null
  ist_tage: number | null
}
export type TerminMitMarke = Termin & { markiert?: boolean }
export const TERMIN_FELDER = ['aufbau_start', 'aufbau_ende', 'nutzerfreigabe', 'tage', 'kraftwerk', 'massnahme', 'leistungsnr', 'bezeichnung', 'geruest_id', 'bemerkung', 'status', 'verspaetungsgrund', 'ist_tage'] as const
export type TerminFeld = (typeof TERMIN_FELDER)[number]
export const TERMIN_FELD_LABEL: Record<TerminFeld, string> = {
  aufbau_start: 'Aufbau Start', aufbau_ende: 'Aufbau Ende', nutzerfreigabe: 'Nutzerfreigabe', tage: 'Tage', kraftwerk: 'Kraftwerk Maschine', massnahme: 'Maßnahme',
  leistungsnr: 'Leistungsnr.', bezeichnung: 'Bezeichnung', geruest_id: 'Gerüst-ID', bemerkung: 'Bemerkung', status: 'Status', verspaetungsgrund: 'Verspätungsgrund', ist_tage: 'Ist-Tage',
}

/** Minimaler Ausschnitt eines SheetJS-Blatts (mit cellStyles, ohne cellDates gelesen). */
export interface BlattZelle { t?: string; v?: unknown; w?: string; s?: { fgColor?: { rgb?: string } } }
export type Blatt = Record<string, any> & { '!ref'?: string }
export interface TerminplanErgebnis { termine: TerminMitMarke[]; stand: string | null; warnungen: string[] }

const SPALTEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const spaltenBuchstabe = (i: number) => SPALTEN[i] || ''
const norm = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
const KOPF: Record<string, TerminFeld | 'lfd_nr' | 'kpi'> = {
  'aufbau start': 'aufbau_start', 'aufbau ende': 'aufbau_ende', nutzerfreigabe: 'nutzerfreigabe', tage: 'tage', 'kraftwerk maschine': 'kraftwerk', maßnahme: 'massnahme',
  'leistungsnr.': 'leistungsnr', bezeichnung: 'bezeichnung', 'gerüst-id': 'geruest_id', bemerkung: 'bemerkung', 'lfd.nr.': 'lfd_nr', kpi: 'kpi', verspätungsgrund: 'verspaetungsgrund', 'ist tage': 'ist_tage',
}

/** Excel-Seriennummer (Tage seit 30.12.1899) als Datum ohne Zeitzonenfehler. */
export function serieZuDatum(n: number): string | null {
  if (!Number.isFinite(n) || n < 20000 || n > 80000) return null
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10)
}
function leseDatum(z?: BlattZelle): string | null {
  if (!z || z.v === undefined || z.v === null || z.v === '') return null
  if (typeof z.v === 'number') return serieZuDatum(z.v)
  if (z.v instanceof Date) return `${z.v.getFullYear()}-${String(z.v.getMonth() + 1).padStart(2, '0')}-${String(z.v.getDate()).padStart(2, '0')}`
  const m = String(z.v).trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null
}
const leseText = (z?: BlattZelle): string | null => {
  if (!z || z.v === undefined || z.v === null) return null
  const t = String(z.v).replace(/\s+/g, ' ').trim()
  return t || null
}
const leseTage = (z?: BlattZelle): number | null => {
  if (!z || z.v === undefined || z.v === null || z.v === '') return null
  return typeof z.v === 'number' ? z.v : leseZahl(String(z.v))
}
const farbe = (z?: BlattZelle) => String(z?.s?.fgColor?.rgb || '').toUpperCase().slice(-6)

/** Liest das Blatt „Gerüstbauaktivitäten“. Die Spalten werden über die Kopfzeile gefunden, nicht über feste Positionen. */
export function leseTerminplan(blatt: Blatt): TerminplanErgebnis {
  const warnungen: string[] = []
  const ref = String(blatt['!ref'] || '')
  const letzte = Number(ref.match(/(\d+)$/)?.[1] || 0)
  const zelle = (sp: string, zeile: number): BlattZelle | undefined => blatt[`${sp}${zeile}`]

  let kopfZeile = 0
  const spalte: Partial<Record<TerminFeld | 'lfd_nr' | 'kpi', string>> = {}
  for (let z = 1; z <= Math.min(letzte, 20) && !kopfZeile; z++) {
    const gefunden: typeof spalte = {}
    for (let i = 0; i < SPALTEN.length; i++) { const k = KOPF[norm(zelle(spaltenBuchstabe(i), z)?.v)]; if (k) gefunden[k] = spaltenBuchstabe(i) }
    if (gefunden.lfd_nr && gefunden.aufbau_start) { kopfZeile = z; Object.assign(spalte, gefunden) }
  }
  if (!kopfZeile) throw new Error('Die Kopfzeile mit „Aufbau Start“ und „Lfd.Nr.“ wurde nicht gefunden. Ist das der Terminplan Gerüstbau?')
  if (!spalte.kpi) warnungen.push('Die Spalte KPI fehlt. Der Status (Farbe) konnte nicht gelesen werden.')

  let stand: string | null = null
  for (let z = 1; z < kopfZeile && !stand; z++) for (let i = 0; i < SPALTEN.length - 1; i++) {
    if (norm(zelle(spaltenBuchstabe(i), z)?.v).startsWith('stand')) { stand = leseDatum(zelle(spaltenBuchstabe(i + 1), z)); if (stand) break }
  }

  const termine: TerminMitMarke[] = []
  const gesehen = new Set<number>()
  for (let z = kopfZeile + 1; z <= letzte; z++) {
    const nrZelle = spalte.lfd_nr ? zelle(spalte.lfd_nr, z) : undefined
    const nr = typeof nrZelle?.v === 'number' ? nrZelle.v : leseZahl(String(nrZelle?.v ?? ''))
    const hatInhalt = TERMIN_FELDER.some((f) => spalte[f] && leseText(zelle(spalte[f]!, z)))
    if (nr === null || nr === undefined || !Number.isInteger(nr) || nr <= 0) {
      if (hatInhalt) warnungen.push(`Zeile ${z} hat keine gültige Lfd.Nr. und wurde übersprungen.`)
      continue
    }
    if (gesehen.has(nr)) { warnungen.push(`Lfd.Nr. ${nr} kommt mehrfach vor (Zeile ${z}). Die erste wurde verwendet.`); continue }
    gesehen.add(nr)
    const t = (f: TerminFeld) => (spalte[f] ? zelle(spalte[f]!, z) : undefined)
    const start = leseDatum(t('aufbau_start'))
    if (!start) warnungen.push(`Lfd.Nr. ${nr}: Aufbau Start fehlt oder ist kein Datum.`)
    termine.push({
      lfd_nr: nr, aufbau_start: start, aufbau_ende: leseDatum(t('aufbau_ende')), nutzerfreigabe: leseDatum(t('nutzerfreigabe')), tage: leseTage(t('tage')),
      kraftwerk: leseText(t('kraftwerk')), massnahme: leseText(t('massnahme')), leistungsnr: leseText(t('leistungsnr')), bezeichnung: leseText(t('bezeichnung')),
      geruest_id: leseText(t('geruest_id')), bemerkung: leseText(t('bemerkung')), status: spalte.kpi ? STATUS_FARBE[farbe(zelle(spalte.kpi, z))] || null : null,
      verspaetungsgrund: leseText(t('verspaetungsgrund')), ist_tage: leseTage(t('ist_tage')),
      markiert: farbe(zelle(spalte.aufbau_start!, z)) === MARKIERUNG,
    })
  }
  return { termine, stand, warnungen }
}

// ---------------- Vergleich ----------------

const wert = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v).trim())

export function geaenderteFelder(alt: Termin, neu: Termin): TerminFeld[] {
  return TERMIN_FELDER.filter((f) => wert(alt[f]) !== wert(neu[f]))
}
/** Stabiler Fingerabdruck eines Termins, damit eine abgelehnte Änderung beim nächsten Einspielen nicht erneut auftaucht. */
export function terminFingerabdruck(t: Termin | null): string {
  const s = t ? TERMIN_FELDER.map((f) => wert(t[f])).join('␟') : 'entfallen'
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return `${(h >>> 0).toString(36)}-${s.length}`
}

export interface Abweichung { lfd_nr: number; art: 'neu' | 'geaendert' | 'entfallen'; felder: TerminFeld[]; alt: Termin | null; neu: TerminMitMarke | null; fingerabdruck: string }
export interface Vergleich { abweichungen: Abweichung[]; unveraendert: number }

/** Vergleicht den eigenen Kalender (bestehend) mit einer neu eingespielten Datei. Übernommen wird hier nichts. */
export function vergleicheTerminplaene(bestehend: Termin[], datei: TerminMitMarke[]): Vergleich {
  const alt = new Map(bestehend.map((t) => [t.lfd_nr, t]))
  const neu = new Map(datei.map((t) => [t.lfd_nr, t]))
  const abweichungen: Abweichung[] = []
  let unveraendert = 0
  for (const t of datei) {
    const a = alt.get(t.lfd_nr)
    if (!a) { abweichungen.push({ lfd_nr: t.lfd_nr, art: 'neu', felder: [], alt: null, neu: t, fingerabdruck: terminFingerabdruck(t) }); continue }
    const felder = geaenderteFelder(a, t)
    if (!felder.length) { unveraendert++; continue }
    abweichungen.push({ lfd_nr: t.lfd_nr, art: 'geaendert', felder, alt: a, neu: t, fingerabdruck: terminFingerabdruck(t) })
  }
  for (const a of bestehend) if (!neu.has(a.lfd_nr)) abweichungen.push({ lfd_nr: a.lfd_nr, art: 'entfallen', felder: [], alt: a, neu: null, fingerabdruck: terminFingerabdruck(null) })
  return { abweichungen: abweichungen.sort((x, y) => x.lfd_nr - y.lfd_nr), unveraendert }
}

// ---------------- Kalender ----------------

/** Tage, an denen ein Termin im Kalender erscheint (Start bis Ende, höchstens 62 Tage als Schutz vor Tippfehlern). */
export function terminTage(t: Pick<Termin, 'aufbau_start' | 'aufbau_ende'>): string[] {
  if (!t.aufbau_start) return []
  const ende = t.aufbau_ende && t.aufbau_ende >= t.aufbau_start ? t.aufbau_ende : t.aufbau_start
  const tage: string[] = []
  const d = new Date(`${t.aufbau_start}T00:00:00Z`)
  while (d.toISOString().slice(0, 10) <= ende && tage.length < 62) { tage.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1) }
  return tage
}
/** Raster eines Monats (Montag bis Sonntag, volle Wochen). monat ist 1 bis 12. */
export function monatsRaster(jahr: number, monat: number): { datum: string; imMonat: boolean }[][] {
  const erster = new Date(Date.UTC(jahr, monat - 1, 1))
  const versatz = (erster.getUTCDay() + 6) % 7
  const start = new Date(Date.UTC(jahr, monat - 1, 1 - versatz))
  const wochen: { datum: string; imMonat: boolean }[][] = []
  for (let w = 0; w < 6; w++) {
    const woche: { datum: string; imMonat: boolean }[] = []
    for (let i = 0; i < 7; i++) { const d = new Date(start.getTime() + (w * 7 + i) * 86400000); woche.push({ datum: d.toISOString().slice(0, 10), imMonat: d.getUTCMonth() === monat - 1 }) }
    if (w >= 4 && !woche.some((x) => x.imMonat)) break
    wochen.push(woche)
  }
  return wochen
}

/** Aus abgelegten/eingefügten Dateien die Excel-Datei für den Terminplan wählen. Meldung, wenn keine passt. */
export function terminplanDateiAus(dateien: ArrayLike<{ name: string }> & ArrayLike<unknown>): { ok: true; index: number } | { ok: false; meldung: string } {
  const liste = Array.from(dateien as ArrayLike<{ name: string }>)
  if (liste.length === 0) return { ok: false, meldung: 'Es kam keine Datei an. Aus der Mail bitte zuerst den Anhang herunterladen und die heruntergeladene Datei hierher ziehen (oder auf „Terminplan einlesen“ klicken).' }
  const i = liste.findIndex((d) => /\.(xlsx|xlsm)$/i.test(d.name))
  if (i < 0) return { ok: false, meldung: `„${liste[0].name}“ ist keine Excel-Datei. Erwartet wird der Terminplan als .xlsx oder .xlsm.` }
  return { ok: true, index: i }
}
