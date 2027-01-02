// ============================================================
// SCAFFOLD OS – Tagesübersicht der Zeiterfassung (je Mitarbeiter und Tag), reine Rechenlogik
//
// Je Tag: Stempelzeit (time_entries, netto), Fortbildung und Schlechtwetter (Tagesabschnitte), Abwesenheit, Soll und was zum Soll fehlt.
// Regeln (im Reiter sichtbar):
//  • Arbeitszeit = Stempelzeit. Gibt es an dem Tag keine Stempelzeit, zählt die eingetragene Fortbildung als Arbeitszeit.
//    Mit Stempelzeit liegt die Fortbildung schon in der Stempelzeit und wird nicht doppelt gezählt.
//  • Schlechtwetter-Abschnitte werden zur Arbeitszeit dazugezählt (Summe), weil sie die Lücke bis zum Soll füllen.
//  • Soll je Tag: eigene Vorgabe je Wochentag (Mo–Fr) des Mitarbeiters; ohne Vorgabe Wochenstunden ÷ 5; ohne beides kein Soll.
//    Samstag und Sonntag haben kein Soll. Feiertage sind nicht hinterlegt (wie im Zeitkonto).
//  • Genehmigter Urlaub, Krankheit, Schulung und Sonstiges setzen das Soll des Tages auf 0 (wie im Zeitkonto).
//  • Gerechnet wird in Minuten, damit z. B. 6,43 Stunden nicht durch Rundung verfälscht werden.
// ============================================================

import { berlinDatum, minutenZwischen } from './zeit-abschnitte'
import { feiertageFuer, type BundeslandCode } from './feiertage'

export const WOCHENTAG_KEYS = ['mo', 'di', 'mi', 'do', 'fr'] as const
export type WochentagKey = (typeof WOCHENTAG_KEYS)[number]
export const WOCHENTAG_LABEL: Record<WochentagKey, string> = { mo: 'Montag', di: 'Dienstag', mi: 'Mittwoch', do: 'Donnerstag', fr: 'Freitag' }
export const WOCHENTAG_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']

export type TagesSoll = Partial<Record<WochentagKey, number>>

/** Prüft die Eingabe für das Tages-Soll: je Wochentag 0–24 Stunden, mehrere Dezimalstellen erlaubt. Leer/null = zurücksetzen. */
export function pruefeTagesSoll(roh: unknown): { ok: true; wert: TagesSoll | null } | { ok: false; fehler: string } {
  if (roh === null || roh === undefined || roh === '') return { ok: true, wert: null }
  if (typeof roh !== 'object' || Array.isArray(roh)) return { ok: false, fehler: 'Das Soll je Wochentag ist ungültig.' }
  const eingabe = roh as Record<string, unknown>
  const aus: TagesSoll = {}
  for (const k of WOCHENTAG_KEYS) {
    const v = eingabe[k]
    if (v === undefined || v === null || v === '') continue
    const n = Number(String(v).replace(',', '.'))
    if (!Number.isFinite(n) || n < 0 || n > 24) return { ok: false, fehler: `${WOCHENTAG_LABEL[k]}: bitte Stunden zwischen 0 und 24 eingeben.` }
    aus[k] = Math.round(n * 100) / 100
  }
  return { ok: true, wert: Object.keys(aus).length ? aus : null }
}

/** Soll in Minuten für ein Datum (JJJJ-MM-TT). null = kein Soll bekannt. Wochenende = 0. */
export function sollMinutenAm(datum: string, tagesSoll: unknown, wochenstunden: number | null | undefined): number | null {
  const w = new Date(datum + 'T12:00:00Z').getUTCDay()
  if (w === 0 || w === 6) return 0
  const key = WOCHENTAG_KEYS[w - 1]
  const eigen = tagesSoll && typeof tagesSoll === 'object' ? (tagesSoll as Record<string, unknown>)[key] : undefined
  if (typeof eigen === 'number' && Number.isFinite(eigen)) return Math.round(eigen * 60)
  const ws = Number(wochenstunden)
  if (Number.isFinite(ws) && ws > 0) return Math.round((ws * 60) / 5)
  return null
}

export interface UebMitarbeiter { id: string; first_name: string; last_name: string; weekly_hours?: number | null; tages_soll?: unknown }
export interface UebEintrag { employee_id: string; work_date: string; hours?: number | string | null }
export interface UebAbschnitt { employee_id: string; work_date?: string | null; art: string; start_time: string; end_time: string }
export interface UebAbwesenheit { employee_id: string; start_date: string; end_date: string; type: string; status?: string | null }

export interface UebTag {
  employee_id: string; name: string; datum: string; wochentag: string
  stempelMin: number; fortbildungMin: number; schlechtwetterMin: number
  /** Arbeitszeit + Schlechtwetter */
  summeMin: number
  sollMin: number | null
  /** summe − soll; negativ = fehlt zum Soll. null ohne Soll */
  differenzMin: number | null
  abwesenheit: string | null
  /** Name des gesetzlichen Feiertags (Mo–Fr), sonst null; Soll ist dann 0 */
  feiertag: string | null
  /** an dem Tag gibt es weder Stempelzeit noch Abschnitt noch Abwesenheit */
  leer: boolean
}
export interface UebSumme { employee_id: string; name: string; tage: number; summeMin: number; sollMin: number; differenzMin: number; fehltMin: number }

/** Abwesenheitsarten, die das Soll auf 0 setzen (wie lib/zeitkonto.ts). */
const SOLL_NULL = ['vacation', 'vacation_unpaid', 'sick', 'sick_unpaid', 'rehab', 'special_leave', 'training', 'other']

const tagPlus = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const nameVon = (m: UebMitarbeiter) => `${m.last_name}, ${m.first_name}`

export interface UebEingabe {
  mitarbeiter: UebMitarbeiter[]
  eintraege: UebEintrag[]
  abschnitte: UebAbschnitt[]
  abwesenheiten: UebAbwesenheit[]
  von: string
  bis: string
  /** heutiges Datum (Berlin); Werktage danach werden nicht als „leer“ aufgeführt */
  heute: string
  /** Auswahl; leer = alle */
  employeeIds?: string[]
  /** Bundesland für die Feiertage; leer = NRW */
  land?: BundeslandCode | null
}

export function baueUebersicht(e: UebEingabe, abwesenheitLabel: (t: string) => string = (t) => t): { tage: UebTag[]; summen: UebSumme[] } {
  const auswahl = e.employeeIds?.length ? new Set(e.employeeIds) : null
  const land = e.land ?? 'NW'
  const feiertagsCache = new Map<number, Map<string, string>>()
  const feiertagAm = (datum: string): string | null => {
    const j = Number(datum.slice(0, 4))
    let fm = feiertagsCache.get(j)
    if (!fm) { fm = feiertageFuer(j, land); feiertagsCache.set(j, fm) }
    return fm.get(datum) ?? null
  }
  const stempel = new Map<string, number>()
  for (const x of e.eintraege) {
    const h = Number(x.hours)
    if (!Number.isFinite(h)) continue
    const k = `${x.employee_id}|${x.work_date}`
    stempel.set(k, (stempel.get(k) ?? 0) + Math.round(h * 60))
  }
  const fort = new Map<string, number>(), wetter = new Map<string, number>()
  for (const a of e.abschnitte) {
    if (a.art !== 'fortbildung' && a.art !== 'schlechtwetter') continue
    const min = Math.max(0, minutenZwischen(a.start_time, a.end_time))
    const k = `${a.employee_id}|${a.work_date || berlinDatum(a.start_time)}`
    const ziel = a.art === 'fortbildung' ? fort : wetter
    ziel.set(k, (ziel.get(k) ?? 0) + min)
  }
  const tage: UebTag[] = []
  for (const m of e.mitarbeiter) {
    if (auswahl && !auswahl.has(m.id)) continue
    const abw = e.abwesenheiten.filter((a) => a.employee_id === m.id && (a.status === 'approved' || a.type === 'sick'))
    for (let d = e.von; d <= e.bis; d = tagPlus(d, 1)) {
      const k = `${m.id}|${d}`
      const st = stempel.get(k) ?? 0, fo = fort.get(k) ?? 0, sw = wetter.get(k) ?? 0
      const a = abw.find((x) => x.start_date <= d && d <= x.end_date)
      const w = new Date(d + 'T12:00:00Z').getUTCDay()
      const werktag = w !== 0 && w !== 6
      const feiertag = werktag ? feiertagAm(d) : null
      const hatDaten = st > 0 || fo > 0 || sw > 0 || !!a
      // Werktage ohne Daten nur bis heute zeigen (damit fehlende Erfassung auffällt), Wochenende nur mit Daten
      if (!hatDaten && (!werktag || d > e.heute || feiertag)) continue
      const arbeit = st > 0 ? st : fo
      const summe = arbeit + sw
      let soll = sollMinutenAm(d, m.tages_soll, m.weekly_hours)
      if (soll !== null && a && SOLL_NULL.includes(a.type)) soll = 0
      if (soll !== null && feiertag) soll = 0
      tage.push({
        employee_id: m.id, name: nameVon(m), datum: d, wochentag: WOCHENTAG_KURZ[w],
        stempelMin: st, fortbildungMin: fo, schlechtwetterMin: sw, summeMin: summe,
        sollMin: soll, differenzMin: soll === null ? null : summe - soll,
        abwesenheit: a ? abwesenheitLabel(a.type) : null, feiertag, leer: !hatDaten,
      })
    }
  }
  tage.sort((x, y) => x.name.localeCompare(y.name, 'de') || x.datum.localeCompare(y.datum))
  const sm = new Map<string, UebSumme>()
  for (const t of tage) {
    const s = sm.get(t.employee_id) ?? { employee_id: t.employee_id, name: t.name, tage: 0, summeMin: 0, sollMin: 0, differenzMin: 0, fehltMin: 0 }
    if (t.summeMin > 0) s.tage += 1
    s.summeMin += t.summeMin
    if (t.sollMin !== null) { s.sollMin += t.sollMin; s.differenzMin += t.differenzMin ?? 0; if ((t.differenzMin ?? 0) < 0) s.fehltMin += -(t.differenzMin as number) }
    sm.set(t.employee_id, s)
  }
  return { tage, summen: [...sm.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')) }
}

/** Minuten als Dezimalstunden (zwei Stellen), z. B. 386 → 6,43 */
export const stundenDezimal = (min: number) => Math.round((min / 60) * 100) / 100
/** Minuten als h:mm */
export const stundenMinuten = (min: number) => { const a = Math.abs(min); return `${min < 0 ? '−' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}` }

export const UEBERSICHT_KOPF = ['Mitarbeiter', 'Datum', 'Tag', 'Abwesenheit', 'Stempel (h)', 'Fortbildung (h)', 'Schlechtwetter (h)', 'Summe (h)', 'Soll (h)', 'Differenz (h)']
export const uebersichtZeilen = (tage: UebTag[]): (string | number)[][] =>
  tage.map((t) => [t.name, t.datum.split('-').reverse().join('.'), t.wochentag, t.abwesenheit ?? t.feiertag ?? '', stundenDezimal(t.stempelMin), stundenDezimal(t.fortbildungMin), stundenDezimal(t.schlechtwetterMin), stundenDezimal(t.summeMin), t.sollMin === null ? '' : stundenDezimal(t.sollMin), t.differenzMin === null ? '' : stundenDezimal(t.differenzMin)])
