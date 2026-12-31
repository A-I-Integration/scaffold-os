// ============================================================
// SCAFFOLD OS – Absagen und Aufträge je Kunde (reine Logik, ohne Datenbank)
//
// Grundlage sind die Projekte des Kunden:
// • Auftrag    = Angebot angenommen (projects.data.angebotsStatus = 'angenommen')
// • Absage     = abgelegt als „Kunde hat abgesagt“ oder „Submissionsergebnis“ (projects.data.nichtBeauftragt)
// • „Kein Angebot abgegeben“ und „Sonstiges“ zählen nicht: dort hat der Kunde unser Angebot nicht abgelehnt.
// Daraus: Absagequote = Absagen / (Absagen + Aufträge), mittlerer Preisabstand (positiv = wir waren teurer), häufigster Grund.
// Die Zahlen werden angezeigt (Kundenprofil, Angebot) und fließen mit kleinem Abzug in den Score ein (lib/kunden-score).
// ============================================================
import { nichtBeauftragtAusData, nbText } from '@/lib/nicht-beauftragt'

/** Ab so vielen entschiedenen Angeboten (Absagen + Aufträge) ist die Quote aussagekräftig genug für Hinweis und Score. */
export const ABSAGE_MIN_ENTSCHIEDEN = 3

export interface AbsageKennzahlen {
  absagen: number
  auftraege: number
  entschieden: number
  /** 0–1; null = noch nichts entschieden */
  quote: number | null
  /** Mittel über die Absagen mit eingetragenem Preisabstand, in Prozent; null = keine Angabe */
  preisabstandMittel: number | null
  preisabstandAnzahl: number
  /** Häufigster Absagegrund (Text), null ohne Absagen */
  haeufigsterGrund: { text: string; anzahl: number } | null
  /** genug Entscheidungen für Hinweis/Score */
  belastbar: boolean
}

export function absageKennzahlen(projekte: ReadonlyArray<{ data?: unknown } | null | undefined>): AbsageKennzahlen {
  let absagen = 0, auftraege = 0
  const abst: number[] = []
  const gruende = new Map<string, number>()
  for (const p of projekte) {
    const d = p?.data
    const nb = nichtBeauftragtAusData(d)
    if (nb) {
      if (nb.grund === 'absage_kunde' || nb.grund === 'submission') {
        absagen += 1
        if (typeof nb.preisabstandProzent === 'number') abst.push(nb.preisabstandProzent)
        const t = nbText(nb)
        gruende.set(t, (gruende.get(t) ?? 0) + 1)
      }
      continue
    }
    if ((d as { angebotsStatus?: unknown } | null | undefined)?.angebotsStatus === 'angenommen') auftraege += 1
  }
  const entschieden = absagen + auftraege
  const top = [...gruende.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de'))[0]
  return {
    absagen, auftraege, entschieden,
    quote: entschieden > 0 ? absagen / entschieden : null,
    preisabstandMittel: abst.length ? Math.round((abst.reduce((s, x) => s + x, 0) / abst.length) * 10) / 10 : null,
    preisabstandAnzahl: abst.length,
    haeufigsterGrund: top ? { text: top[0], anzahl: top[1] } : null,
    belastbar: entschieden >= ABSAGE_MIN_ENTSCHIEDEN,
  }
}

const proz = (q: number) => Math.round(q * 100)
const abstText = (p: number) => `${p > 0 ? '+' : ''}${p.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`

/** Hinweis für die Vorkalkulation/das Angebot; null, wenn es nichts Belastbares zu sagen gibt. */
export function absageHinweis(k: AbsageKennzahlen): string | null {
  if (k.absagen === 0 || !k.belastbar || k.quote === null) return null
  let t = `Dieser Kunde hat bei ${k.absagen} von ${k.entschieden} entschiedenen Angeboten abgesagt (${proz(k.quote)} %).`
  if (k.preisabstandMittel !== null) t += ` Ø Preisabstand bei den Absagen: ${abstText(k.preisabstandMittel)}${k.preisabstandMittel > 0 ? ' (wir waren teurer)' : k.preisabstandMittel < 0 ? ' (wir waren günstiger)' : ''}.`
  if (k.haeufigsterGrund && k.absagen > 1 && k.haeufigsterGrund.anzahl > 1) t += ` Häufigster Grund: ${k.haeufigsterGrund.text}.`
  return t
}

/** Abzug im Zahlungs-Score: ab 50 % Absagequote 5 Punkte, ab 75 % 10 Punkte; nur bei belastbarer Zahl. */
export const ABSAGE_SCORE = [{ ab: 0.75, abzug: 10 }, { ab: 0.5, abzug: 5 }] as const
export function absageScoreAbzug(k: Pick<AbsageKennzahlen, 'quote' | 'belastbar'> | null | undefined): number {
  if (!k || !k.belastbar || k.quote === null) return 0
  return ABSAGE_SCORE.find((s) => k.quote! >= s.ab)?.abzug ?? 0
}
