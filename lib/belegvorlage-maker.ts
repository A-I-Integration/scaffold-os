// ============================================================
// SCAFFOLD OS – Belegvorlagen-Maker (reine Logik, ohne Datenbank)
//
// Je Dokumentart eine Vorlage: Texte, Reihenfolge der Hinweisblöcke und Schalter für feste Abschnitte.
// Die Vorlage entsteht aus einer hochgeladenen Datei (KI liest die Texte, ersetzt Beispielwerte durch Platzhalter)
// oder von Hand. Gespeichert in company_settings.belegvorlagen (jsonb). Zahlen, Positionen und Summen stehen nie
// in der Vorlage; sie kommen beim Erstellen des Belegs aus der Software.
// ============================================================

export const VORLAGE_ARTEN = ['angebot_gewerblich', 'angebot_privat', 'ab_mit_bestellnr', 'ab_ohne_bestellnr', 'lieferschein', 'rechnung'] as const
export type VorlageArt = (typeof VORLAGE_ARTEN)[number]
export const VORLAGE_ART_LABEL: Record<VorlageArt, string> = {
  angebot_gewerblich: 'Angebot – gewerbliche Kunden',
  angebot_privat: 'Angebot – Privatkunden',
  ab_mit_bestellnr: 'Auftragsbestätigung – mit Bestellnummer',
  ab_ohne_bestellnr: 'Auftragsbestätigung – ohne Bestellnummer',
  lieferschein: 'Lieferschein',
  rechnung: 'Rechnung',
}

export const SCHALTER = ['aufAbschlaege', 'abzueglichRechnungen', 'zahlungsaufstellung', 'unterschrift'] as const
export type SchalterName = (typeof SCHALTER)[number]
export const SCHALTER_LABEL: Record<SchalterName, string> = {
  aufAbschlaege: 'Zeilen „Auf-/Abschläge vor Steuer“ und „nach Steuer“',
  abzueglichRechnungen: 'Tabelle „Abzüglich Rechnungen“',
  zahlungsaufstellung: 'Tabelle „Rechnungs- und Zahlungsaufstellung“',
  unterschrift: 'Unterschriftszeile für den Auftraggeber (Ort, Datum, Unterschrift)',
}

export const EINSAETZE = ['regel', 'immer', 'nie'] as const
export type Einsatz = (typeof EINSAETZE)[number]
/** Regel je Dokumentart in Worten (steht neben der Auswahl) */
export const REGEL_TEXT: Record<VorlageArt, string> = {
  angebot_gewerblich: 'wenn der Kunde als Unternehmen / Gewerbe angelegt ist',
  angebot_privat: 'wenn der Kunde als Privatperson angelegt ist',
  ab_mit_bestellnr: 'wenn am Auftrag eine Bestellnummer des Kunden steht',
  ab_ohne_bestellnr: 'wenn am Auftrag keine Bestellnummer steht',
  lieferschein: 'bei jedem Lieferschein',
  rechnung: 'bei jeder Rechnung',
}
/** Dokumentarten, die sich einen Beleg teilen: pro Beleg kommt genau eine Vorlage der Gruppe zum Zug */
export const GRUPPEN: readonly (readonly VorlageArt[])[] = [['angebot_gewerblich', 'angebot_privat'], ['ab_mit_bestellnr', 'ab_ohne_bestellnr'], ['lieferschein'], ['rechnung']]
export const gruppeVon = (art: VorlageArt): readonly VorlageArt[] => GRUPPEN.find((g) => g.includes(art)) ?? [art]

export interface HinweisBlock { titel: string; text: string }
export interface Belegvorlage {
  einleitung: string
  hinweise: HinweisBlock[]
  schluss: string
  /** Satz, der farbig hervorgehoben vor der Unterschrift steht */
  hervorgehoben: string
  /** Zeile ganz am Ende, z. B. Hinweistexte zu §§ 35a EStG und 14b UStG */
  fusshinweis: string
  /** Zeilen rechts oben unter dem Datum, je Zeile ein Eintrag */
  sachbearbeiter: string
  schalter: Record<SchalterName, boolean>
  /** Wann die Vorlage verwendet wird: nach der Regel der Dokumentart, immer (für alle Belege dieser Gruppe) oder nie */
  einsatz: Einsatz
}
export type BelegvorlagenSatz = Partial<Record<VorlageArt, Belegvorlage>>

export const LIMITS = { text: 6000, kurz: 600, titel: 120, hinweise: 8 } as const
export const PLATZHALTER = ['kunde', 'anrede', 'bestellnummer', 'ab_nummer', 'angebot_nummer', 'rechnungsnummer', 'kundennummer', 'datum', 'projekt', 'objekt', 'sachbearbeiter', 'firmenname', 'zahlungsziel'] as const

export const LEERE_VORLAGE: Belegvorlage = {
  einleitung: '', hinweise: [], schluss: '', hervorgehoben: '', fusshinweis: '', sachbearbeiter: '',
  schalter: { aufAbschlaege: false, abzueglichRechnungen: false, zahlungsaufstellung: false, unterschrift: false },
  einsatz: 'regel',
}

const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/\r\n?/g, '\n').slice(0, max) : '')

/** Macht aus beliebiger Eingabe (KI-Antwort, Formular, Datenbank) eine gültige Vorlage. */
export function normalisiereVorlage(roh: unknown): Belegvorlage {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, any>
  const s = (r.schalter && typeof r.schalter === 'object' ? r.schalter : {}) as Record<string, unknown>
  const hinweise: HinweisBlock[] = (Array.isArray(r.hinweise) ? r.hinweise : [])
    .map((h: any) => ({ titel: txt(h?.titel, LIMITS.titel).trim(), text: txt(h?.text, LIMITS.text).trim() }))
    .filter((h: HinweisBlock) => h.text || h.titel)
    .slice(0, LIMITS.hinweise)
  return {
    einleitung: txt(r.einleitung, LIMITS.text).trim(),
    hinweise,
    schluss: txt(r.schluss, LIMITS.text).trim(),
    hervorgehoben: txt(r.hervorgehoben, LIMITS.kurz).trim(),
    fusshinweis: txt(r.fusshinweis, LIMITS.kurz).trim(),
    sachbearbeiter: txt(r.sachbearbeiter, LIMITS.kurz).trim(),
    schalter: { aufAbschlaege: s.aufAbschlaege === true, abzueglichRechnungen: s.abzueglichRechnungen === true, zahlungsaufstellung: s.zahlungsaufstellung === true, unterschrift: s.unterschrift === true },
    einsatz: (EINSAETZE as readonly string[]).includes(r.einsatz) ? (r.einsatz as Einsatz) : 'regel',
  }
}

export function normalisiereSatz(roh: unknown): BelegvorlagenSatz {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const out: BelegvorlagenSatz = {}
  for (const art of VORLAGE_ARTEN) if (r[art] && typeof r[art] === 'object') out[art] = normalisiereVorlage(r[art])
  return out
}

export const istLeer = (v: Belegvorlage): boolean => !v.einleitung && !v.hinweise.length && !v.schluss && !v.hervorgehoben && !v.fusshinweis && !v.sachbearbeiter

/** Vorlage aus den einzelnen Textfeldern der Phase 168 (gilt, solange für die Art keine eigene Vorlage gespeichert ist). */
export function vorlageAusAltfeldern(art: VorlageArt, cs: Record<string, any> | null | undefined): Belegvorlage {
  const c = cs ?? {}
  const v: Belegvorlage = { ...LEERE_VORLAGE, hinweise: [], schalter: { ...LEERE_VORLAGE.schalter } }
  if (art === 'angebot_gewerblich') v.einleitung = txt(c.angebotstext_gewerblich, LIMITS.text)
  else if (art === 'angebot_privat') v.einleitung = txt(c.angebotstext_privat, LIMITS.text)
  else if (art === 'lieferschein') v.einleitung = txt(c.lieferschein_begleittext, LIMITS.text)
  else if (art === 'ab_mit_bestellnr' || art === 'ab_ohne_bestellnr') {
    v.einleitung = txt(c.ab_begleittext, LIMITS.text)
    if (c.ab_hinweis_diebstahl) v.hinweise.push({ titel: 'Maßnahmen zur Verhinderung von Diebstählen', text: txt(c.ab_hinweis_diebstahl, LIMITS.text) })
    if (c.ab_hinweis_parabolspiegel) v.hinweise.push({ titel: '', text: txt(c.ab_hinweis_parabolspiegel, LIMITS.text) })
    v.schluss = txt(c.ab_grussformel, LIMITS.text)
    v.schalter.unterschrift = true
  }
  return v
}

/** Die für einen Beleg gültige Vorlage: gespeicherte Vorlage der Art, sonst die Textfelder der Phase 168. */
export function vorlageFuer(art: VorlageArt, cs: Record<string, any> | null | undefined): Belegvorlage {
  const satz = normalisiereSatz(cs?.belegvorlagen)
  return satz[art] ?? vorlageAusAltfeldern(art, cs)
}

/**
 * Welche Vorlage der Gruppe gilt für einen Beleg? `nachRegel` ist die Art, die die Regel ergibt (z. B. mit/ohne Bestellnummer).
 * „immer“ an einer Vorlage der Gruppe gewinnt; steht die Regel-Vorlage auf „nie“, gilt die andere der Gruppe.
 */
export function waehleArt(nachRegel: VorlageArt, cs: Record<string, any> | null | undefined): VorlageArt {
  const satz = normalisiereSatz(cs?.belegvorlagen)
  const gruppe = gruppeVon(nachRegel)
  const immer = gruppe.find((a) => satz[a]?.einsatz === 'immer')
  if (immer) return immer
  if (satz[nachRegel]?.einsatz === 'nie') return gruppe.find((a) => a !== nachRegel && satz[a]?.einsatz !== 'nie') ?? nachRegel
  return nachRegel
}

export const abArt = (bestellnummer: string | null | undefined): VorlageArt => ((bestellnummer ?? '').trim() ? 'ab_mit_bestellnr' : 'ab_ohne_bestellnr')

/** Setzt Platzhalter ein. Unbekannte bleiben stehen, bekannte ohne Wert werden leer. */
export function setzeEin(text: string, werte: Partial<Record<(typeof PLATZHALTER)[number], string | null | undefined>>): string {
  return text.replace(/\{([a-z_]+)\}/g, (ganz, name: string) => ((PLATZHALTER as readonly string[]).includes(name) ? String((werte as Record<string, unknown>)[name] ?? '') : ganz))
}
