// ============================================================
// SCAFFOLD OS – Ausschreibungsformulare vorbelegen (reine Logik)
//
// Schlägt für leere Textfelder eines Formblatts Werte aus dem Firmenprofil, dem Bieterprofil und der Ausschreibung vor.
// Erkannt wird ein Feld an seinem Namen im Dokument oder an der Beschriftung daneben/darüber. Vorgeschlagen wird nur bei
// eindeutiger Beschriftung; Ankreuzfelder (Erklärungen) werden nie vorbelegt, und bereits gefüllte Felder bleiben, wie sie sind.
// Jeder Vorschlag ist in der Oberfläche markiert und muss vom Bearbeiter geprüft werden.
// ============================================================

import type { Feld } from '@/lib/word-formular'

export const BIETERPROFIL_FELDER = [
  ['rechtsform', 'Rechtsform'], ['geschaeftsfuehrer', 'Geschäftsführung / Inhaber (unterschreibt Erklärungen)'], ['handelsregister', 'Handelsregister-Nr.'], ['registergericht', 'Registergericht'],
  ['fax', 'Fax'], ['praequalifikation', 'Präqualifikations-Nr. (PQ-VOB)'], ['berufsgenossenschaft', 'Berufsgenossenschaft'], ['bg_nummer', 'Mitgliedsnummer der Berufsgenossenschaft'], ['finanzamt', 'Zuständiges Finanzamt'],
] as const
export type BieterprofilSchluessel = (typeof BIETERPROFIL_FELDER)[number][0]
export type Bieterprofil = Partial<Record<BieterprofilSchluessel, string>>

export function normalisiereBieterprofil(roh: unknown): Bieterprofil {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const aus: Bieterprofil = {}
  for (const [k] of BIETERPROFIL_FELDER) { const v = typeof r[k] === 'string' ? (r[k] as string).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200) : ''; if (v) aus[k] = v }
  return aus
}

export interface VorbelegungDaten {
  firma: Record<string, any> | null | undefined
  ausschreibung: { vergabenummer?: string | null; massnahme?: string | null; leistung?: string | null } | null | undefined
  /** Angebotssumme brutto aus dem kalkulierten Leistungsverzeichnis, fertig formatiert (z. B. 12.345,67); leer, solange nicht kalkuliert */
  angebotssummeBrutto?: string
  /** heutiges Datum, TT.MM.JJJJ */
  heute: string
}
export interface Vorschlag { wert: string; quelle: string }

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').replace(/[:*]+\s*$/, '').trim()

/** Bedeutung eines Textfelds, erkannt am Namen im Dokument oder an der Beschriftung daneben/darüber. */
export interface FeldTreffer { index: number; schluessel: string; ueberName: boolean }
const NAME: [RegExp, string][] = [[/^bietername$/i, 'firma'], [/^bieterstra(ss|ß)e$/i, 'strasse'], [/^bieterort$/i, 'plzOrt'], [/^vnr$/i, 'vergabenummer']]
const DANEBEN: [RegExp, string][] = [
  [/^ort$/, 'ort'], [/^datum$/, 'datum'], [/^(tel\.?|telefon|telefonnummer)$/, 'telefon'], [/^(fax|telefax)$/, 'fax'], [/^e-?mail(-adresse)?$/, 'email'],
  [/^(hr-?nr\.?|handelsregister(-?nr\.?|nummer)?)$/, 'hrNr'], [/^registergericht$/, 'registergericht'],
  [/^(ust\.?-?id\.?-?nr\.?|ust\.?-?id\.?|umsatzsteuer-?(id|identifikations)-?(nr\.?|nummer))$/, 'ustId'], [/^steuer-?(nr\.?|nummer)$/, 'steuerNr'],
  [/angebots(end)?summe des hauptangebot(e)?s.*einschl\. umsatzsteuer beträgt$/, 'angebotssumme'],
  [/^(firma|firmenname|name des (bieters|unternehmens))$/, 'firma'], [/^(straße|strasse)(,? ?(haus-?nr\.?|hausnummer))?$/, 'strasse'], [/^plz,? ?ort$/, 'plzOrt'],
]
const DARUEBER: [RegExp, string][] = [[/^vergabenummer$/, 'vergabenummer'], [/^(bau)?maßnahme$/, 'massnahme'], [/^leistung$/, 'leistung']]

/** Erkennt, welche Textfelder welche Angabe verlangen (Firma, Ort, Datum, Angebotssumme …). Unklare Felder fehlen in der Liste. */
export function erkenneFelder(felder: Feld[]): FeldTreffer[] {
  const vergeben = new Set<string>()
  const treffer: FeldTreffer[] = []
  for (const f of felder) {
    if (f.art !== 'text') continue
    let schluessel: string | undefined
    schluessel = NAME.find(([re]) => re.test(f.name))?.[1]
    // gleichnamige Felder (z. B. zwei Zeilen „Bieterort“): nur das erste zählt
    if (schluessel && vergeben.has(`name:${schluessel}`)) continue
    if (schluessel) vergeben.add(`name:${schluessel}`)
    if (!schluessel) { const l = norm(f.kontext.links || f.kontext.davor); if (l) schluessel = DANEBEN.find(([re]) => re.test(l))?.[1] }
    if (!schluessel && !f.kontext.links && !f.kontext.davor) { const o = norm(f.kontext.oben); if (o) schluessel = DARUEBER.find(([re]) => re.test(o))?.[1] }
    if (!schluessel && !f.name && /^name und (adresse|anschrift) des (unternehmens|bieters|bewerbers)/.test(norm(f.kontext.absatzDavor))) schluessel = 'anschrift'
    if (!schluessel && /^\(?vor- und zuname des erklärenden/.test(norm(f.kontext.absatzDanach))) schluessel = 'erklaerender'
    if (schluessel) treffer.push({ index: f.index, schluessel, ueberName: NAME.some(([re]) => re.test(f.name)) })
  }
  return treffer
}

/** Vorschläge je Feldnummer. Leere Quellwerte ergeben keinen Vorschlag. */
export function schlageVor(felder: Feld[], d: VorbelegungDaten): Record<number, Vorschlag> {
  const c = d.firma ?? {}, bp = normalisiereBieterprofil(c.bieterprofil), a = d.ausschreibung ?? {}
  const t = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const plzOrt = [t(c.zip), t(c.city)].filter(Boolean).join(' ')
  const werte: Record<string, Vorschlag> = {
    firma: { wert: t(c.company_name), quelle: 'Firmenprofil' }, strasse: { wert: t(c.street), quelle: 'Firmenprofil' }, plzOrt: { wert: plzOrt, quelle: 'Firmenprofil' },
    ort: { wert: t(c.city), quelle: 'Firmenprofil' }, telefon: { wert: t(c.phone), quelle: 'Firmenprofil' }, email: { wert: t(c.email), quelle: 'Firmenprofil' },
    ustId: { wert: t(c.ust_id), quelle: 'Firmenprofil' }, steuerNr: { wert: t(c.steuer_nr), quelle: 'Firmenprofil' },
    anschrift: { wert: [t(c.company_name), t(c.street), plzOrt].filter(Boolean).join('\n'), quelle: 'Firmenprofil' },
    fax: { wert: bp.fax ?? '', quelle: 'Bieterprofil' }, hrNr: { wert: bp.handelsregister ?? '', quelle: 'Bieterprofil' }, registergericht: { wert: bp.registergericht ?? '', quelle: 'Bieterprofil' },
    erklaerender: { wert: bp.geschaeftsfuehrer ?? '', quelle: 'Bieterprofil' },
    datum: { wert: d.heute, quelle: 'heutiges Datum' },
    angebotssumme: { wert: t(d.angebotssummeBrutto), quelle: 'Leistungsverzeichnis (brutto)' },
    vergabenummer: { wert: t(a.vergabenummer), quelle: 'Ausschreibung' }, massnahme: { wert: t(a.massnahme), quelle: 'Ausschreibung' }, leistung: { wert: t(a.leistung), quelle: 'Ausschreibung' },
  }
  const aus: Record<number, Vorschlag> = {}
  const treffer = erkenneFelder(felder.filter((f) => !f.wert))
  // Steht dieselbe Firmenangabe mehrfach im Formular (z. B. eine Zeile je Mitglied einer Bietergemeinschaft oder je Nachunternehmer),
  // ist nicht klar, welche Zeile der eigene Betrieb ist: dann wird keine davon vorbelegt.
  const MEHRFACH_ERLAUBT = new Set(['datum', 'ort', 'vergabenummer', 'massnahme', 'leistung'])
  const anzahl = new Map<string, number>()
  for (const x of treffer) if (!x.ueberName) anzahl.set(x.schluessel, (anzahl.get(x.schluessel) ?? 0) + 1)
  for (const x of treffer) {
    if (!x.ueberName && !MEHRFACH_ERLAUBT.has(x.schluessel) && (anzahl.get(x.schluessel) ?? 0) > 1) continue
    const v = werte[x.schluessel]
    if (v?.wert) aus[x.index] = v
  }
  return aus
}
