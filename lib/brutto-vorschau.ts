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
import { stundenlohnAm, type Stundenlohn } from './stundenlohn'
import { feiertageFuer, type BundeslandCode } from './feiertage'
import { ZUSCHLAG_AUS, nachtStunden, type ZuschlagEinstellungen } from './zuschlaege'
import { sollMinutenAm } from './zeit-uebersicht'

export interface SonderEingabe { employee_id: string; art: string; art_label: string; bezeichnung?: string | null; betrag: number | null }
export interface AbwesenheitEingabe { employee_id: string; start_date: string; end_date: string; type: string; status?: string | null }
export interface MitarbeiterName { id: string; name: string; weekly_hours?: number | null; tages_soll?: unknown }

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

/** Art des Feiertags für den Zuschlag: „hoch“ = Mo–Sa sowie Oster-/Pfingstsonntag, 1. Mai, 1. Weihnachtstag am Sonntag; „sonntag“ = übrige Feiertage am Sonntag. */
export function feiertagsArt(datum: string, name: string): 'hoch' | 'sonntag' {
  const sonntag = new Date(datum + 'T12:00:00Z').getUTCDay() === 0
  if (!sonntag) return 'hoch'
  return ['Ostersonntag', 'Pfingstsonntag', 'Tag der Arbeit', '1. Weihnachtstag'].includes(name) ? 'hoch' : 'sonntag'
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
  /** Alle Buchungen der Kalenderwochen, die den Monat berühren (für Mehrarbeit über die Monatsgrenze); leer = nur die Buchungen des Monats */
  buchungenUmfeld?: ZeitBuchung[]
  /** Zuschläge und Lohnausgleich des Betriebs; leer = alles aus */
  zuschlaege?: ZuschlagEinstellungen | null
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
  const zs = e.zuschlaege ?? ZUSCHLAG_AUS
  const lohnausgleichOhneLohn = new Map<string, number>()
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
    // Zuschläge aus den Stempelzeiten, Basis = hinterlegter Stundenlohn am Arbeitstag (Einstellungen des Betriebs)
    const ftZeilen = new Map<string, { std: number; betrag: number; proz: number; ohneLohn: number }>()
    let soStd = 0, soBetrag = 0, soOhneLohn = 0
    let naStd = 0, naBetrag = 0, naOhneLohn = 0
    const stdJeTag = new Map<string, number>()
    for (const b of e.buchungen) {
      if (b.employee_id !== m.id) continue
      const h = Number(b.hours)
      if (!Number.isFinite(h) || h <= 0) continue
      stdJeTag.set(b.work_date, (stdJeTag.get(b.work_date) ?? 0) + h)
      const lohnSatz = stundenlohnAm(e.loehne[m.id] ?? [], b.work_date)
      if (zs.nacht.aktiv) {
        const n = Math.min(h, nachtStunden(b.start_time, b.end_time, zs.nacht.von, zs.nacht.bis))
        if (n > 0) { if (lohnSatz == null) naOhneLohn = runde2(naOhneLohn + n); else { naStd = runde2(naStd + n); naBetrag = runde2(naBetrag + n * lohnSatz * zs.nacht.prozent / 100) } }
      }
      const name = feiertagAm(b.work_date)
      if (name) {
        const proz = zs.feiertag.aktiv ? (feiertagsArt(b.work_date, name) === 'hoch' ? zs.feiertag.prozent : zs.feiertag.prozentSonntag) : 0
        const z = ftZeilen.get(name) ?? { std: 0, betrag: 0, proz, ohneLohn: 0 }
        z.std = runde2(z.std + h)
        if (lohnSatz == null) z.ohneLohn = runde2(z.ohneLohn + h); else z.betrag = runde2(z.betrag + h * lohnSatz * proz / 100)
        ftZeilen.set(name, z)
      } else if (zs.sonntag.aktiv && new Date(b.work_date + 'T12:00:00Z').getUTCDay() === 0) {
        if (lohnSatz == null) soOhneLohn = runde2(soOhneLohn + h); else { soStd = runde2(soStd + h); soBetrag = runde2(soBetrag + h * lohnSatz * zs.sonntag.prozent / 100) }
      }
    }
    for (const [name, z] of ftZeilen) {
      if (zs.feiertag.aktiv && z.betrag > 0) zulagen.push({ label: `Feiertagszuschlag ${z.proz} % (${name} ${(z.std - z.ohneLohn).toLocaleString('de-DE')} Std.)`, betrag: z.betrag })
    }
    if (naBetrag > 0) zulagen.push({ label: `Nachtzuschlag ${zs.nacht.prozent} % (${naStd.toLocaleString('de-DE')} Std., ${zs.nacht.von}–${zs.nacht.bis} Uhr)`, betrag: naBetrag })
    // Mehrarbeit: Stunden je Kalenderwoche (Mo–So) über der Grenze, dem Tag zugeordnet, an dem die Grenze überschritten wird
    let maStd = 0, maBetrag = 0, maOhneLohn = 0, maOhneGrenze = false, maGrenze: number | null = null
    if (zs.mehrarbeit.aktiv) {
      const grenze = zs.mehrarbeit.grenzeStunden ?? (Number(m.weekly_hours) > 0 ? Number(m.weekly_hours) : null)
      if (grenze == null) maOhneGrenze = true
      else {
        maGrenze = grenze
        const jeTag = new Map<string, number>()
        for (const b of e.buchungenUmfeld ?? e.buchungen) {
          if (b.employee_id !== m.id) continue
          const h = Number(b.hours)
          if (Number.isFinite(h) && h > 0) jeTag.set(b.work_date, (jeTag.get(b.work_date) ?? 0) + h)
        }
        const montag = (d: string) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10) }
        const wochenSumme = new Map<string, number>()
        for (const d of [...jeTag.keys()].sort()) {
          const wk = montag(d), vorher = wochenSumme.get(wk) ?? 0, nachher = vorher + (jeTag.get(d) ?? 0)
          wochenSumme.set(wk, nachher)
          const mehr = Math.max(0, nachher - grenze) - Math.max(0, vorher - grenze)
          if (mehr <= 0 || d.slice(0, 7) !== e.monat) continue
          const lohnSatz = stundenlohnAm(e.loehne[m.id] ?? [], d)
          if (lohnSatz == null) maOhneLohn = runde2(maOhneLohn + mehr); else { maStd = runde2(maStd + mehr); maBetrag = runde2(maBetrag + mehr * lohnSatz * zs.mehrarbeit.prozent / 100) }
        }
      }
    }
    if (maBetrag > 0) zulagen.push({ label: `Mehrarbeitszuschlag ${zs.mehrarbeit.prozent} % (${maStd.toLocaleString('de-DE')} Std. über ${(maGrenze ?? 0).toLocaleString('de-DE')} Std./Woche)`, betrag: maBetrag })
    if (soBetrag > 0) zulagen.push({ label: `Sonntagszuschlag ${zs.sonntag.prozent} % (${soStd.toLocaleString('de-DE')} Std.)`, betrag: soBetrag })
    // Lohnausgleich: an den eingestellten Tagen (Mo–Fr) Tages-Soll minus gearbeitete Stunden, ohne Tage mit Abwesenheit
    if (zs.lohnausgleich.aktiv && zs.lohnausgleich.tage.length) {
      let laStd = 0, laBetrag = 0, laTage = 0, laOhneLohn = 0
      const [jahr] = e.monat.split('-')
      for (const mmtt of zs.lohnausgleich.tage) {
        const d = `${jahr}-${mmtt}`
        if (d.slice(0, 7) !== e.monat) continue
        const w = new Date(d + 'T12:00:00Z').getUTCDay()
        if (w === 0 || w === 6) continue
        if (e.abwesenheiten.some((a) => a.employee_id === m.id && a.start_date <= d && d <= a.end_date && (!a.status || a.status === 'approved' || istKrankArt(a.type)))) continue
        const sollMin = sollMinutenAm(d, m.tages_soll, m.weekly_hours)
        if (!sollMin) continue
        const fehl = Math.max(0, sollMin / 60 - (stdJeTag.get(d) ?? 0))
        if (fehl <= 0) continue
        const lohnSatz = stundenlohnAm(e.loehne[m.id] ?? [], d)
        if (lohnSatz == null) { laOhneLohn = runde2(laOhneLohn + fehl); continue }
        laTage += 1; laStd = runde2(laStd + fehl); laBetrag = runde2(laBetrag + fehl * lohnSatz)
      }
      if (laBetrag > 0) zulagen.push({ label: `Lohnausgleich (${laTage} ${laTage === 1 ? 'Tag' : 'Tage'}, ${laStd.toLocaleString('de-DE')} Std.)`, betrag: laBetrag })
      if (laOhneLohn > 0) lohnausgleichOhneLohn.set(m.id, laOhneLohn)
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
    for (const [name, z] of ftZeilen) {
      if (!zs.feiertag.aktiv) hinweise.push(`An ${name} ${z.std.toLocaleString('de-DE')} Std. gearbeitet – Feiertagszuschlag ist nicht eingestellt (Einstellungen → Planung & Betrieb).`)
      else if (z.ohneLohn > 0) hinweise.push(`An ${name} ${z.ohneLohn.toLocaleString('de-DE')} Std. ohne hinterlegten Stundenlohn gearbeitet – Feiertagszuschlag nicht berechnet.`)
    }
    if (naOhneLohn > 0) hinweise.push(`${naOhneLohn.toLocaleString('de-DE')} Nachtstunden ohne hinterlegten Stundenlohn – Nachtzuschlag nicht berechnet.`)
    if (maOhneLohn > 0) hinweise.push(`${maOhneLohn.toLocaleString('de-DE')} Mehrarbeitsstunden ohne hinterlegten Stundenlohn – Mehrarbeitszuschlag nicht berechnet.`)
    if (maOhneGrenze) hinweise.push('Mehrarbeit: keine Wochenstunden hinterlegt und keine Grenze eingestellt – nicht berechnet.')
    if (soOhneLohn > 0) hinweise.push(`${soOhneLohn.toLocaleString('de-DE')} Sonntagsstunden ohne hinterlegten Stundenlohn – Sonntagszuschlag nicht berechnet.`)
    if (lohnausgleichOhneLohn.has(m.id)) hinweise.push(`Lohnausgleich für ${lohnausgleichOhneLohn.get(m.id)!.toLocaleString('de-DE')} Std. ohne hinterlegten Stundenlohn nicht berechnet.`)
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
      'Urlaub, Krank, Feiertage und Gleitzeit sind nicht bewertet (nur Kalendertage). Feiertags-, Sonntags-, Nacht- und Mehrarbeitszuschlag sowie Lohnausgleich werden nur gerechnet, wenn der Betrieb sie eingestellt hat (Einstellungen → Planung & Betrieb); Basis ist der hinterlegte Stundenlohn. Nacht- und Mehrarbeitszuschlag werden aus den Stempelzeiten gerechnet (Nacht ohne Pausenabzug).',
      'Ob eine Zulage steuer- oder beitragspflichtig ist, entscheidet die Lohnbuchhaltung.',
    ],
  }
}
