import { istKrankArt } from './abwesenheit'
import { feiertageFuer, type BundeslandCode } from './feiertage'
// ============================================================
// SCAFFOLD OS – Zeitkonto (Plus-/Minusstunden), reine Logik
//
// Je Tag: Ist = gebuchte Netto-Stunden, Soll = Wochenstunden ÷ 5 an jedem Werktag (Mo–Fr).
// Annahmen (bewusst einfach, im Reiter sichtbar):
//  • Plus-/Minusstunden gibt es nur mit eingerichtetem Arbeitszeitkonto: Der Betrieb trägt je Mitarbeiter das Datum „Arbeitszeitkonto ab“ ein.
//    Ohne Konto zeigt der Stundenzettel nur Ist und Soll, aber keinen Saldo (Arbeitsmangel ist Sache des Betriebs, § 615 BGB).
//    Ab dem Datum zählt jeder Werktag mit Soll, auch ohne Buchung. Davor entsteht kein Minus.
//  • Grenzen laut TV Mindestlohn Gerüstbau § 2 Abs. 2: Arbeitszeitschuld höchstens 30 Stunden, Guthaben höchstens 150 Stunden,
//    Ausgleichszeitraum höchstens 12 Monate. Beides wird nur angezeigt/gewarnt, nichts wird abgeschnitten.
//  • Genehmigter Urlaub, Krankheit, Schulung und „Sonstiges“ setzen das Soll des Tages auf 0 (kein Minus).
//    Gleitzeit-Tage und Schlechtwetter-Anträge bekommen keine automatische Gutschrift: Das Soll bleibt.
//  • Gesetzliche Feiertage des Bundeslands (aus den Firmendaten) unter der Woche haben Soll 0: kein Minus, der Tag ist bezahlt.
//    Wer am Feiertag arbeitet, bekommt die gebuchten Stunden als Plus. Tarifzuschläge sind Sache der Lohnabrechnung, nicht des Kontos.
//    Ohne erkanntes Bundesland gilt NRW (wie im Urlaubskonto).
//  • Der heutige Tag läuft noch: sein Soll zählt erst ab morgen.
// ============================================================

export interface KontoBuchung { work_date: string; hours?: number | string | null }
export interface KontoAbwesenheit { start_date: string; end_date: string; type: string; status?: string | null }
export interface KontoTag { datum: string; ist_min: number; soll_min: number; saldo_min: number; laeuft: boolean; abwesenheit: string | null; feiertag?: string | null }

/** Abwesenheitsarten, die das Soll des Tages auf 0 setzen. */
export const SOLL_NULL_ARTEN = ['vacation', 'vacation_unpaid', 'sick', 'sick_unpaid', 'rehab', 'special_leave', 'training', 'other'] as const

const zahl = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const tagPlus = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const istWerktag = (iso: string) => { const w = new Date(iso + 'T12:00:00Z').getUTCDay(); return w !== 0 && w !== 6 }

/** Soll in Minuten für einen Werktag. */
export const sollMinutenJeTag = (wochenstunden: number) => Math.round((Math.max(0, wochenstunden) * 60) / 5)

export interface KontoEingabe {
  buchungen: KontoBuchung[]
  abwesenheiten: KontoAbwesenheit[]
  wochenstunden: number
  /** erster Tag des angezeigten Monats und letzter Tag (YYYY-MM-DD) */
  von: string
  bis: string
  /** heutiges Datum (Berlin) */
  heute: string
  /** Datum, ab dem das Arbeitszeitkonto geführt wird; leer = kein Konto, kein Saldo */
  kontoAb?: string | null
  /** Bundesland für die Feiertage; leer = NRW */
  land?: BundeslandCode | null
}
export interface KontoErgebnis {
  tage: KontoTag[]
  /** Saldo aller Tage vor dem Monat (seit Kontobeginn) */
  uebertrag_min: number
  monat: { ist_min: number; soll_min: number; saldo_min: number }
  gesamt_min: number
  konto_start: string | null
  /** gibt es ein Arbeitszeitkonto? Wenn nein, sind Saldo und Übertrag 0 und werden nicht angezeigt. */
  aktiv: boolean
  /** Ende des laufenden Ausgleichszeitraums (12 Monate ab Kontobeginn, fortlaufend) */
  ausgleich_bis: string | null
  schuld_ueber_grenze: boolean
  guthaben_ueber_grenze: boolean
}

/** Höchstgrenzen in Minuten (TV Mindestlohn Gerüstbau § 2 Abs. 2) */
export const MAX_SCHULD_MIN = 30 * 60
export const MAX_GUTHABEN_MIN = 150 * 60

const monatePlus = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10) }

/** Ende des Ausgleichszeitraums (12 Monate), der den Tag „bezug“ enthält. */
export function ausgleichszeitraumEnde(kontoAb: string, bezug: string): string {
  let ende = monatePlus(kontoAb, 12)
  while (ende <= bezug) ende = monatePlus(ende, 12)
  return tagPlus(ende, -1)
}

export function berechneZeitkonto(e: KontoEingabe): KontoErgebnis {
  const sollTag = sollMinutenJeTag(e.wochenstunden)
  const land = e.land ?? 'NW'
  const feiertagsCache = new Map<number, Map<string, string>>()
  const feiertagAm = (datum: string): string | null => {
    const j = Number(datum.slice(0, 4))
    let m = feiertagsCache.get(j)
    if (!m) { m = feiertageFuer(j, land); feiertagsCache.set(j, m) }
    return m.get(datum) ?? null
  }
  const istJeTag = new Map<string, number>()
  for (const b of e.buchungen) istJeTag.set(b.work_date, (istJeTag.get(b.work_date) ?? 0) + Math.round(zahl(b.hours) * 60))
  const start = e.kontoAb && /^\d{4}-\d{2}-\d{2}$/.test(e.kontoAb) ? e.kontoAb : null
  const aktiv = !!start
  const frei = (tag: string): string | null => {
    const a = e.abwesenheiten.find((x) => (x.status === 'approved' || istKrankArt(x.type)) && (SOLL_NULL_ARTEN as readonly string[]).includes(x.type) && x.start_date <= tag && tag <= x.end_date)
    return a ? a.type : null
  }
  const tag = (datum: string): KontoTag => {
    const ist = istJeTag.get(datum) ?? 0
    const laeuft = datum >= e.heute
    const abw = frei(datum)
    // Ohne Konto wird das Soll nur zur Anzeige geführt, ein Saldo entsteht nicht
    const feiertag = istWerktag(datum) ? feiertagAm(datum) : null
    const sollGilt = !laeuft && istWerktag(datum) && !abw && !feiertag
    const soll = sollGilt ? sollTag : 0
    const imKonto = aktiv && datum >= (start as string)
    return { datum, ist_min: ist, soll_min: soll, saldo_min: imKonto && !laeuft ? ist - soll : 0, laeuft: datum === e.heute, abwesenheit: abw, feiertag }
  }
  let uebertrag = 0
  if (aktiv && (start as string) < e.von) {
    for (let d = start as string; d < e.von; d = tagPlus(d, 1)) uebertrag += tag(d).saldo_min
  }
  const tage: KontoTag[] = []
  for (let d = e.von; d <= e.bis; d = tagPlus(d, 1)) tage.push(tag(d))
  const monat = tage.reduce((s, t) => ({ ist_min: s.ist_min + t.ist_min, soll_min: s.soll_min + t.soll_min, saldo_min: s.saldo_min + t.saldo_min }), { ist_min: 0, soll_min: 0, saldo_min: 0 })
  const gesamt = uebertrag + monat.saldo_min
  return {
    tage, uebertrag_min: uebertrag, monat, gesamt_min: gesamt, konto_start: start, aktiv,
    ausgleich_bis: aktiv ? ausgleichszeitraumEnde(start as string, e.von) : null,
    schuld_ueber_grenze: aktiv && gesamt < -MAX_SCHULD_MIN,
    guthaben_ueber_grenze: aktiv && gesamt > MAX_GUTHABEN_MIN,
  }
}

/** „+1:30“ / „−0:45“ */
export function fmtSaldo(min: number): string {
  const a = Math.abs(min)
  return `${min < 0 ? '−' : '+'}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`
}
