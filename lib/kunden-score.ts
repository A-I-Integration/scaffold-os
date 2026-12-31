// ============================================================
// SCAFFOLD OS – Zahlungs-Score eines Kunden (reine Logik, nur aus eigenen Daten)
//
// Der Score ist ein VORSCHLAG aus den Daten, die die App selbst hat. Er ersetzt keine Auskunft (Creditreform o. ä.).
// Start 100 Punkte, Abzüge nach den Regeln in SCORE_REGELN (Schwellen sind Annahmen und stehen hier an einer Stelle,
// damit sie später einstellbar gemacht werden können):
// • Überfällige Forderung vorhanden (zusätzlich nach Anteil an der offenen Forderung und nach Höhe) · Mahnungen · Ø Zahlungsdauer (absolute Tage, ohne Zahlungsziel verglichen)
// • Auslastung des Kreditlimits (offen brutto + beauftragt, noch nicht abgerechnet netto) · Vorkasse gesetzt · eigene Bewertung
// Ampel: grün ab 75, orange ab 50, sonst rot. Gibt es weder Rechnungen noch Bewertung noch Limit: Ampel „grau“ (zu wenig Daten).
// ============================================================
import type { Bewertung } from './kunden-bonitaet'
import { STANDARD_EINSTELLUNGEN, type BonitaetEinstellungen } from './bonitaet-einstellungen'

export const SCORE_REGELN = {
  ueberfaellig: 20,
  // zusätzlich: Anteil des Überfälligen an der offenen Forderung und Höhe des überfälligen Betrags (Schwellen sind Annahmen)
  ueberfaelligAnteil: { ab: 0.5, abzug: 15 },
  ueberfaelligBetrag: [{ ab: 50000, abzug: 20 }, { ab: 10000, abzug: 10 }],
  mahnungProStueck: 10,
  mahnungenMax: 30,
  zahlungsdauer: [{ ab: 90, abzug: 25 }, { ab: 60, abzug: 15 }, { ab: 30, abzug: 5 }],
  limit: [{ ab: 1.0, abzug: 25 }, { ab: 0.8, abzug: 10 }],
  vorkasse: 10,
  bewertung: { AAA: 0, AA: 0, A: 5, B: 15, C: 30 } as Record<Bewertung, number>,
  gruenAb: 75,
  orangeAb: 50,
} as const

export type Ampel = 'gruen' | 'orange' | 'rot' | 'grau'
export interface ScoreEingabe {
  rechnungen: number
  ueberfaellig: number
  mahnungen: number
  zahlungsdauerTage: number | null
  offen: number
  beauftragtNetto: number
  kreditlimit: number | null
  vorkasse: boolean
  bewertung: Bewertung | null
  /** Abzug wegen hoher Absagequote (lib/absage-kunde: absageScoreAbzug) und sein Text; ohne Angabe kein Abzug */
  absageAbzug?: number
  absageText?: string
}
export interface ScorePosten { schluessel: string; text: string; abzug: number }
export interface ScoreErgebnis { score: number | null; ampel: Ampel; posten: ScorePosten[] }

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

export function berechneScore(e: ScoreEingabe, einst: BonitaetEinstellungen = STANDARD_EINSTELLUNGEN): ScoreErgebnis {
  if (e.rechnungen === 0 && !e.bewertung && e.kreditlimit === null && !e.vorkasse) return { score: null, ampel: 'grau', posten: [] }
  const R = SCORE_REGELN
  const posten: ScorePosten[] = []
  if (e.ueberfaellig > 0) posten.push({ schluessel: 'ueberfaellig', text: `Überfällig: ${eur(e.ueberfaellig)}`, abzug: R.ueberfaellig })
  if (e.ueberfaellig > 0 && e.offen > 0 && e.ueberfaellig / e.offen >= R.ueberfaelligAnteil.ab) posten.push({ schluessel: 'ueberfaellig-anteil', text: `${Math.round((e.ueberfaellig / e.offen) * 100)} % der offenen Forderung überfällig`, abzug: R.ueberfaelligAnteil.abzug })
  const betragsStufe = R.ueberfaelligBetrag.find((x) => e.ueberfaellig >= x.ab)
  if (betragsStufe) posten.push({ schluessel: 'ueberfaellig-betrag', text: `Überfälliger Betrag ab ${eur(betragsStufe.ab)}`, abzug: betragsStufe.abzug })
  if (e.mahnungen > 0) posten.push({ schluessel: 'mahnungen', text: `${e.mahnungen} Rechnung${e.mahnungen === 1 ? '' : 'en'} gemahnt`, abzug: Math.min(R.mahnungenMax, e.mahnungen * R.mahnungProStueck) })
  if (e.zahlungsdauerTage !== null) {
    const s = R.zahlungsdauer.find((x) => e.zahlungsdauerTage! >= x.ab)
    if (s) posten.push({ schluessel: 'zahlungsdauer', text: `Ø Zahlungsdauer ${e.zahlungsdauerTage} Tage`, abzug: s.abzug })
  }
  if (e.kreditlimit !== null && e.kreditlimit > 0) {
    const auslastung = (Math.max(0, e.offen) + Math.max(0, e.beauftragtNetto)) / e.kreditlimit
    const s = R.limit.find((x) => auslastung >= x.ab)
    if (s) posten.push({ schluessel: 'limit', text: `Kreditlimit zu ${Math.round(auslastung * 100)} % ausgelastet`, abzug: s.abzug })
  }
  if (e.vorkasse) posten.push({ schluessel: 'vorkasse', text: 'Nur gegen Vorkasse', abzug: R.vorkasse })
  if (e.bewertung && einst.abzuege[e.bewertung] > 0) posten.push({ schluessel: 'bewertung', text: `Eigene Bewertung ${e.bewertung}`, abzug: einst.abzuege[e.bewertung] })
  if (e.absageAbzug && e.absageAbzug > 0) posten.push({ schluessel: 'absagen', text: e.absageText || 'Hohe Absagequote bei Angeboten', abzug: e.absageAbzug })
  const score = Math.max(0, 100 - posten.reduce((s, p) => s + p.abzug, 0))
  return { score, ampel: score >= einst.gruenAb ? 'gruen' : score >= einst.orangeAb ? 'orange' : 'rot', posten }
}
