// ============================================================
// SCAFFOLD OS – RWE: Verbindung zu Disposition und Zeiterfassung (reine Logik)
// 1) Projektzeitraum: Die Disposition plant nur innerhalb von Projektbeginn und Projektende (Aufmaß Schritt 1).
//    Ein RWE-Projekt bekommt den Zeitraum seiner Einsätze. Er wird nur erweitert, nie verkürzt.
// 2) Regiezettel-Vorschläge: Stunden aus der Zeiterfassung (Einträge mit diesem Projekt), je Tag und Mitarbeiter.
//    Vorgeschlagen wird nur. Übernommen wird, was bestätigt wird. Bereits erfasste Zettel (gleicher Tag, gleicher Mitarbeiter) werden nicht doppelt vorgeschlagen.
// ============================================================

const ISO = /^\d{4}-\d{2}-\d{2}/
const tag = (v: unknown): string | null => (typeof v === 'string' && ISO.test(v) ? v.slice(0, 10) : null)
const runde2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export interface ProjektZeitraum { beginn: string | null; ende: string | null }

/** Neuer Projektzeitraum: der bisherige, erweitert um alle Einsatz-Zeiträume. `geaendert` ist nur true, wenn sich etwas ändert. */
export function zeitraumErweitern(bisher: { projektbeginn?: unknown; projektende?: unknown } | null | undefined, einsaetze: { von?: string | null; bis?: string | null }[]): ProjektZeitraum & { geaendert: boolean } {
  const b0 = tag(bisher?.projektbeginn), e0 = tag(bisher?.projektende)
  const tage = einsaetze.flatMap((x) => { const v = tag(x.von), b = tag(x.bis); return [v ?? b, b ?? v].filter((t): t is string => !!t) }).sort()
  if (!tage.length) return { beginn: b0, ende: e0, geaendert: false }
  const beginn = [b0, tage[0]].filter((t): t is string => !!t).sort()[0]
  const ende = [e0, tage[tage.length - 1]].filter((t): t is string => !!t).sort().slice(-1)[0]
  return { beginn, ende, geaendert: beginn !== b0 || ende !== e0 }
}

export interface ZeitEintrag { employee_id?: string | null; project_id?: string | null; work_date?: string | null; hours?: number | string | null; end_time?: string | null; employee?: { first_name?: string | null; last_name?: string | null } | null }
export interface ZettelVorschlag { datum: string; mitarbeiter: string; stunden: number }

const name = (e: ZeitEintrag) => [e.employee?.first_name, e.employee?.last_name].map((x) => (x || '').trim()).filter(Boolean).join(' ')

export function zettelVorschlaege(eintraege: ZeitEintrag[], projektId: string, von: string | null, bis: string | null, vorhanden: { datum?: string | null; mitarbeiter?: string | null }[]): { vorschlaege: ZettelVorschlag[]; offen: number; fremd: number } {
  const summe = new Map<string, ZettelVorschlag>()
  let offen = 0, fremd = 0
  for (const e of eintraege) {
    if (e.project_id !== projektId) { fremd++; continue }
    const d = tag(e.work_date); if (!d) continue
    if (von && d < von) continue
    if (bis && d > bis) continue
    const n = name(e) || 'Unbekannt'
    const h = e.hours === null || e.hours === undefined || e.hours === '' ? null : Number(e.hours)
    if (h === null || !Number.isFinite(h) || (!e.end_time && !(h > 0))) { offen++; continue }
    if (h <= 0) continue
    const k = `${d}|${n.toLowerCase()}`
    const alt = summe.get(k)
    summe.set(k, { datum: d, mitarbeiter: n, stunden: runde2((alt?.stunden || 0) + h) })
  }
  const schon = new Set(vorhanden.map((z) => `${tag(z.datum) || ''}|${(z.mitarbeiter || '').trim().toLowerCase()}`))
  const vorschlaege = [...summe.values()].filter((v) => !schon.has(`${v.datum}|${v.mitarbeiter.toLowerCase()}`)).sort((a, b) => a.datum.localeCompare(b.datum) || a.mitarbeiter.localeCompare(b.mitarbeiter))
  return { vorschlaege, offen, fremd }
}
