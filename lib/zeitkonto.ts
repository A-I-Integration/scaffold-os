// ============================================================
// SCAFFOLD OS – Zeitkonto (Plus-/Minusstunden), reine Logik
//
// Je Tag: Ist = gebuchte Netto-Stunden, Soll = Wochenstunden ÷ 5 an jedem Werktag (Mo–Fr).
// Annahmen (bewusst einfach, im Reiter sichtbar):
//  • Das Konto beginnt am ersten Tag mit einer Zeitbuchung des Mitarbeiters (davor entsteht kein Minus).
//  • Genehmigter Urlaub, Krankheit, Schulung und „Sonstiges“ setzen das Soll des Tages auf 0 (kein Minus).
//    Gleitzeit-Tage und Schlechtwetter-Anträge bekommen keine automatische Gutschrift: Das Soll bleibt.
//  • Feiertage sind nicht hinterlegt: ein Feiertag unter der Woche zählt als Werktag mit Soll.
//  • Der heutige Tag läuft noch: sein Soll zählt erst ab morgen.
// ============================================================

export interface KontoBuchung { work_date: string; hours?: number | string | null }
export interface KontoAbwesenheit { start_date: string; end_date: string; type: string; status?: string | null }
export interface KontoTag { datum: string; ist_min: number; soll_min: number; saldo_min: number; laeuft: boolean; abwesenheit: string | null }

/** Abwesenheitsarten, die das Soll des Tages auf 0 setzen. */
export const SOLL_NULL_ARTEN = ['vacation', 'sick', 'training', 'other'] as const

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
}
export interface KontoErgebnis {
  tage: KontoTag[]
  /** Saldo aller Tage vor dem Monat (seit Kontobeginn) */
  uebertrag_min: number
  monat: { ist_min: number; soll_min: number; saldo_min: number }
  gesamt_min: number
  konto_start: string | null
}

export function berechneZeitkonto(e: KontoEingabe): KontoErgebnis {
  const sollTag = sollMinutenJeTag(e.wochenstunden)
  const istJeTag = new Map<string, number>()
  for (const b of e.buchungen) istJeTag.set(b.work_date, (istJeTag.get(b.work_date) ?? 0) + Math.round(zahl(b.hours) * 60))
  const start = [...istJeTag.keys()].sort()[0] ?? null
  const frei = (tag: string): string | null => {
    const a = e.abwesenheiten.find((x) => (x.status === 'approved' || x.type === 'sick') && (SOLL_NULL_ARTEN as readonly string[]).includes(x.type) && x.start_date <= tag && tag <= x.end_date)
    return a ? a.type : null
  }
  const tag = (datum: string): KontoTag => {
    const ist = istJeTag.get(datum) ?? 0
    const laeuft = datum >= e.heute
    const abw = frei(datum)
    const soll = !start || datum < start || laeuft || !istWerktag(datum) || abw ? 0 : sollTag
    return { datum, ist_min: ist, soll_min: soll, saldo_min: laeuft ? 0 : ist - soll, laeuft: datum === e.heute, abwesenheit: abw }
  }
  // Übertrag: alle Tage ab Kontobeginn bis zum Tag vor dem Monat
  let uebertrag = 0
  if (start && start < e.von) {
    for (let d = start; d < e.von; d = tagPlus(d, 1)) uebertrag += tag(d).saldo_min
  }
  const tage: KontoTag[] = []
  for (let d = e.von; d <= e.bis; d = tagPlus(d, 1)) tage.push(tag(d))
  const monat = tage.reduce((s, t) => ({ ist_min: s.ist_min + t.ist_min, soll_min: s.soll_min + t.soll_min, saldo_min: s.saldo_min + t.saldo_min }), { ist_min: 0, soll_min: 0, saldo_min: 0 })
  return { tage, uebertrag_min: uebertrag, monat, gesamt_min: uebertrag + monat.saldo_min, konto_start: start }
}

/** „+1:30“ / „−0:45“ */
export function fmtSaldo(min: number): string {
  const a = Math.abs(min)
  return `${min < 0 ? '−' : '+'}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`
}
