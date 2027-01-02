// ============================================================
// SCAFFOLD OS – Bautagebuch (reine Logik, ohne Datenbank und ohne Browser)
// Ein Eintrag je Baustelle und Tag. Die API und die Oberfläche nutzen dieselben Prüfungen.
// ============================================================

export const WETTER = ['sonnig', 'bewölkt', 'Regen', 'Schnee', 'Wind/Sturm', 'Frost'] as const
export type Wetter = (typeof WETTER)[number]

export const MAX_ANWESENDE = 40
export const MAX_TEXT = 4000

export interface BautagebuchEintrag {
  id?: string
  project_id?: string
  datum: string
  wetter: Wetter | null
  temperatur: number | null
  anwesende: string[]
  taetigkeiten: string
  besonderheiten: string
  behinderungen: string
  fotos: string[]
}

export const datumOk = (d: unknown): string | null => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return null
  const t = new Date(`${d}T00:00:00Z`)
  return Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== d ? null : d
}

export const normWetter = (v: unknown): Wetter | null => {
  const w = typeof v === 'string' ? v.trim() : ''
  return (WETTER as readonly string[]).includes(w) ? (w as Wetter) : null
}

/** Temperatur in °C: −60 bis +60, eine Nachkommastelle; Komma wird akzeptiert; leer oder unlesbar → null. */
export function normTemperatur(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.'))
  if (!Number.isFinite(n) || n < -60 || n > 60) return null
  return Math.round(n * 10) / 10
}

/** Namen der Anwesenden: getrimmt, ohne Leereinträge und Doppelte (Groß-/Kleinschreibung egal), höchstens 40. */
export function normAnwesende(roh: unknown): string[] {
  if (!Array.isArray(roh)) return []
  const gesehen = new Set<string>()
  const liste: string[] = []
  for (const x of roh) {
    const n = typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, 60) : ''
    const k = n.toLowerCase()
    if (!n || gesehen.has(k)) continue
    gesehen.add(k)
    liste.push(n)
    if (liste.length >= MAX_ANWESENDE) break
  }
  return liste
}

export const normText = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, MAX_TEXT) : '')

export const leer = (datum: string): BautagebuchEintrag => ({ datum, wetter: null, temperatur: null, anwesende: [], taetigkeiten: '', besonderheiten: '', behinderungen: '', fotos: [] })

/** Ein Eintrag ohne jeden Inhalt wird nicht gespeichert (das Datum allein ist kein Eintrag). */
export const hatInhalt = (e: Pick<BautagebuchEintrag, 'wetter' | 'temperatur' | 'anwesende' | 'taetigkeiten' | 'besonderheiten' | 'behinderungen' | 'fotos'>): boolean =>
  !!(e.wetter || e.temperatur !== null || e.anwesende.length || e.taetigkeiten || e.besonderheiten || e.behinderungen || e.fotos.length)

/** Kurztext für die Liste: erste Zeile der Tätigkeiten, auf 90 Zeichen gekürzt. */
export function kurztext(e: { taetigkeiten?: string | null }): string {
  const z = (e.taetigkeiten || '').split(/\r?\n/).map((s) => s.trim()).find(Boolean) || ''
  return z.length > 90 ? `${z.slice(0, 89)}…` : z
}

export const deDatum = (d: string): string => (d ? d.slice(0, 10).split('-').reverse().join('.') : '–')

/** Wochentag zum Datum (de), ohne Zeitzonenfehler. */
export function wochentag(d: string): string {
  const t = new Date(`${d.slice(0, 10)}T12:00:00Z`)
  return Number.isNaN(t.getTime()) ? '' : ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][t.getUTCDay()]
}

/**
 * Lücken im Bautagebuch: Werktage (Mo–Fr, ohne Feiertage) zwischen dem ersten und dem letzten Eintrag, für die nichts eingetragen ist.
 * `frei` sagt, welche Tage Feiertage sind (je Bundesland, siehe lib/feiertage.ts); ohne Angabe zählen Feiertage als Werktag.
 */
export function fehlendeWerktage(daten: string[], bis?: string, frei?: (tag: string) => boolean): string[] {
  const ok = Array.from(new Set(daten.filter((d) => datumOk(d)))).sort()
  if (!ok.length) return []
  const ende = bis && datumOk(bis) && bis > ok[ok.length - 1] ? bis : ok[ok.length - 1]
  const vorhanden = new Set(ok)
  const out: string[] = []
  const t = new Date(`${ok[0]}T12:00:00Z`)
  const e = new Date(`${ende}T12:00:00Z`)
  for (; t <= e; t.setUTCDate(t.getUTCDate() + 1)) {
    const tag = t.getUTCDay()
    const s = t.toISOString().slice(0, 10)
    if (tag !== 0 && tag !== 6 && !vorhanden.has(s) && !(frei && frei(s))) out.push(s)
  }
  return out
}
