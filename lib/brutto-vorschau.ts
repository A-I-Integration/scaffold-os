// ============================================================
// SCAFFOLD OS – Brutto-Vorschau je Mitarbeiter und Monat (reine Logik)
//
// KEINE Lohnabrechnung: keine Steuer, keine Sozialversicherung, kein Netto, keine Meldungen.
// Sie zeigt nur, was sich aus den vorhandenen Daten ergibt:
//  • Lohn = Netto-Stunden × Stundenlohn, der am Arbeitstag galt (wie bei den Lohnkosten je Baustelle)
//  • Zulagen und Sonderzahlungen mit Betrag (Vorschuss wird getrennt gezeigt und nicht addiert)
//  • Spesen getrennt (nicht im Brutto)
//  • Abwesenheiten als Kalendertage (nicht bewertet – dafür fehlen Soll-Arbeitszeit und Regeln)
// Stunden ohne hinterlegten Lohn werden nicht mit 0 € bewertet, sondern ausgewiesen.
// ============================================================
import { istKrankArt } from './abwesenheit'
import { berechneLohnkosten, type ZeitBuchung } from './stundenzettel'
import type { Stundenlohn } from './stundenlohn'
import { feiertageFuer, type BundeslandCode } from './feiertage'

export interface SonderEingabe { employee_id: string; art: string; art_label: string; bezeichnung?: string | null; betrag: number | null }
export interface AbwesenheitEingabe { employee_id: string; start_date: string; end_date: string; type: string; status?: string | null }
export interface MitarbeiterName { id: string; name: string }

export interface BruttoZeile {
  employeeId: string
  name: string
  stunden: number
  stundenOhneLohn: number
  lohn: number
  zulagen: { label: string; betrag: number }[]
  zulagenSumme: number
  zulagenOhneBetrag: string[]
  vorschuss: number
  spesen: number
  abwesenheiten: { art: string; tage: number }[]
  /** Lohn + Zulagen (ohne Spesen, ohne Vorschuss). Vorläufig, kein Bruttolohn im Sinne der Abrechnung. */
  summe: number
  hinweise: string[]
}

const runde2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const TYP: Record<string, string> = { vacation: 'Urlaub', urlaub: 'Urlaub', vacation_unpaid: 'Urlaub unbezahlt', sick_unpaid: 'Krank ohne Lohnfortzahlung', rehab: 'Reha / Kur mit Entgeltfortzahlung', special_leave: 'Sonderurlaub', sick: 'Krank', sickness: 'Krank', krank: 'Krank', flextime: 'Gleitzeit', gleitzeit: 'Gleitzeit', schlechtwetter: 'Schlechtwetter' }

function tage(von: string, bis: string, monat: string): number {
  const [y, m] = monat.split('-').map(Number)
  const erster = `${monat}-01`
  const letzter = `${monat}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
  const a = von > erster ? von : erster, b = bis < letzter ? bis : letzter
  if (b < a) return 0
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1
}

export function bruttoVorschau(e: {
  monat: string
  mitarbeiter: MitarbeiterName[]
  buchungen: ZeitBuchung[]
  loehne: Record<string, Pick<Stundenlohn, 'stundenlohn' | 'gueltig_ab'>[]>
  sonder: SonderEingabe[]
  spesenJeMitarbeiter: Record<string, number>
  abwesenheiten: AbwesenheitEingabe[]
  /** Bundesland der Firma für die Feiertage; leer = NRW */
  land?: BundeslandCode | null
}): { zeilen: BruttoZeile[]; summe: { lohn: number; zulagen: number; spesen: number; stunden: number }; hinweise: string[] } {
  const k = berechneLohnkosten(e.buchungen, e.loehne)
  const lohnJe = new Map<string, { stunden: number; kosten: number }>()
  for (const b of k.baustellen) for (const m of b.mitarbeiter) {
    const z = lohnJe.get(m.employeeId) ?? { stunden: 0, kosten: 0 }
    z.stunden = runde2(z.stunden + m.stunden); z.kosten = runde2(z.kosten + m.kosten)
    lohnJe.set(m.employeeId, z)
  }
  const ohneJe = new Map(k.ohneLohn.mitarbeiter.map((m) => [m.employeeId, m.stunden]))

  const land = e.land ?? 'NW'
  const ftCache = new Map<number, Map<string, string>>()
  const feiertagAm = (d: string): string | null => {
    const j = Number(d.slice(0, 4)); let fm = ftCache.get(j)
    if (!fm) { fm = feiertageFuer(j, land); ftCache.set(j, fm) }
    return fm.get(d) ?? null
  }
  const zeilen: BruttoZeile[] = []
  for (const m of e.mitarbeiter) {
    const lohn = lohnJe.get(m.id)
    const ohne = ohneJe.get(m.id) ?? 0
    const eigene = e.sonder.filter((s) => s.employee_id === m.id)
    const zulagen: BruttoZeile['zulagen'] = []
    const ohneBetrag: string[] = []
    let vorschuss = 0
    for (const s of eigene) {
      const label = s.art_label + (s.bezeichnung ? `: ${s.bezeichnung}` : '')
      if (s.betrag == null) { ohneBetrag.push(label); continue }
      if (s.art === 'vorschuss') { vorschuss = runde2(vorschuss + s.betrag); continue }
      // Abzug (nur im Büro sichtbar): mindert die Summe, der Grund steht in der Bezeichnung
      if (s.art === 'abzug') { zulagen.push({ label, betrag: -Math.abs(s.betrag) }); continue }
      zulagen.push({ label, betrag: s.betrag })
    }
    const zulagenSumme = runde2(zulagen.reduce((s, z) => s + z.betrag, 0))
    const abwes = new Map<string, number>()
    for (const a of e.abwesenheiten) {
      if (a.employee_id !== m.id) continue
      if (a.status && a.status !== 'approved' && !istKrankArt(a.type) && TYP[a.type] !== 'Krank') continue
      const t = tage(a.start_date, a.end_date, e.monat)
      if (t > 0) abwes.set(TYP[a.type] || a.type, (abwes.get(TYP[a.type] || a.type) ?? 0) + t)
    }
    const spesen = runde2(e.spesenJeMitarbeiter[m.id] ?? 0)
    const stunden = runde2((lohn?.stunden ?? 0) + ohne)
    if (stunden === 0 && zulagen.length === 0 && ohneBetrag.length === 0 && vorschuss === 0 && spesen === 0 && abwes.size === 0) continue
    const hinweise: string[] = []
    const ftStd = new Map<string, number>()
    for (const b of e.buchungen) {
      if (b.employee_id !== m.id) continue
      const h = Number(b.hours); const name = feiertagAm(b.work_date)
      if (name && Number.isFinite(h) && h > 0) ftStd.set(name, runde2((ftStd.get(name) ?? 0) + h))
    }
    if (ftStd.size) hinweise.push(`An Feiertagen gearbeitet: ${[...ftStd.entries()].map(([n, h]) => `${n} ${h.toLocaleString('de-DE')} Std.`).join(', ')} – Feiertagszuschlag ist nicht berechnet, bitte in der Lohnabrechnung prüfen.`)
    if (ohne > 0) hinweise.push(`${ohne.toLocaleString('de-DE')} Stunden ohne hinterlegten Stundenlohn – nicht bewertet.`)
    if (ohneBetrag.length) hinweise.push(`Eintrag ohne Betrag: ${ohneBetrag.join(', ')}.`)
    if (vorschuss > 0) hinweise.push(`Vorschuss ${vorschuss.toLocaleString('de-DE', { minimumFractionDigits: 2 })} € ist nicht in der Summe (Verrechnung klärt die Lohnbuchhaltung).`)
    zeilen.push({
      employeeId: m.id, name: m.name, stunden, stundenOhneLohn: ohne, lohn: lohn?.kosten ?? 0,
      zulagen, zulagenSumme, zulagenOhneBetrag: ohneBetrag, vorschuss, spesen,
      abwesenheiten: [...abwes.entries()].map(([art, t]) => ({ art, tage: t })), summe: runde2((lohn?.kosten ?? 0) + zulagenSumme), hinweise,
    })
  }
  zeilen.sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return {
    zeilen,
    summe: {
      lohn: runde2(zeilen.reduce((s, z) => s + z.lohn, 0)),
      zulagen: runde2(zeilen.reduce((s, z) => s + z.zulagenSumme, 0)),
      spesen: runde2(zeilen.reduce((s, z) => s + z.spesen, 0)),
      stunden: runde2(zeilen.reduce((s, z) => s + z.stunden, 0)),
    },
    hinweise: [
      'Keine Lohnabrechnung: ohne Lohnsteuer, Sozialversicherung, Netto und Meldungen.',
      'Urlaub, Krank, Feiertage und Gleitzeit sind nicht bewertet (nur Kalendertage). Zuschläge für Nacht/Sonntag/Feiertag sind nicht berechnet; Stunden an Feiertagen werden je Mitarbeiter als Hinweis gezeigt.',
      'Ob eine Zulage steuer- oder beitragspflichtig ist, entscheidet die Lohnbuchhaltung.',
    ],
  }
}
