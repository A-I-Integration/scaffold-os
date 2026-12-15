// ============================================================
// SCAFFOLD OS – Stundenlohn je Mitarbeiter mit Gültigkeitsdatum (Personal, Bundle 1, reine Logik)
//
// Der Betrieb pflegt je Mitarbeiter den aktuellen Stundenlohn selbst; es gibt keine vorbelegten Werte und keine Tarifwerte im Code.
// Eine Lohnänderung ist ein neuer Eintrag ab einem Datum (Verlauf), ältere Einträge bleiben für die Nachrechnung erhalten.
// Rechnerisch gilt für einen Tag der Eintrag mit dem jüngsten Beginn, der nicht nach diesem Tag liegt.
// ============================================================
import { istIso } from './vorhaltung'
import { zahlAusEingabeStreng } from './zahl-eingabe'

export const LOHN_GRENZEN = { min: 0.01, max: 500 } as const
export const GEHALT_GRENZEN = { min: 1, max: 100000 } as const
/** Wochen je Monat im Jahresdurchschnitt (52 ÷ 12), Grundlage für den Stundenwert eines Monatsgehalts. */
export const WOCHEN_PRO_MONAT = 52 / 12

export type Lohnart = 'stunde' | 'gehalt'

export interface Stundenlohn {
  id: string
  employee_id: string
  stundenlohn: number
  gueltig_ab: string
  notiz?: string | null
}

export type LohnEingabe = { stundenlohn?: unknown; gueltig_ab: unknown; notiz?: unknown; lohnart?: unknown; monatsgehalt?: unknown }
export type LohnPruefung =
  | { ok: true; lohnart: Lohnart; stundenlohn: number | null; monatsgehalt: number | null; gueltig_ab: string; notiz: string | null }
  | { ok: false; fehler: string }

/** Gespeicherter Lohneintrag: je nach Lohnart steht entweder der Stundenlohn oder das Monatsgehalt darin. */
export interface LohnEintrag {
  id?: string
  employee_id?: string
  lohnart?: Lohnart | null
  stundenlohn?: number | string | null
  monatsgehalt?: number | string | null
  gueltig_ab: string
  notiz?: string | null
}

/** Stundenwert eines Monatsgehalts: Monatsgehalt ÷ (Wochenstunden × 52 ÷ 12). Ohne Wochenstunden kein Wert (kein Raten). */
export function stundensatzAusGehalt(monatsgehalt: unknown, wochenstunden: unknown): number | null {
  const g = Number(monatsgehalt), w = Number(wochenstunden)
  if (!Number.isFinite(g) || g <= 0 || !Number.isFinite(w) || w <= 0) return null
  return Math.round((g / (w * WOCHEN_PRO_MONAT)) * 10000) / 10000
}

/** Eintrag → Stundenwert für die Lohnkosten (Stundenlohn direkt, Gehalt umgerechnet; null, wenn nicht berechenbar). */
export function wirksamerStundenwert(e: LohnEintrag, wochenstunden: unknown): number | null {
  if (e.lohnart === 'gehalt') return stundensatzAusGehalt(e.monatsgehalt, wochenstunden)
  const n = Number(e.stundenlohn)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Lohnverlauf für die Kostenrechnung; Gehaltseinträge ohne Wochenstunden entfallen (die Stunden erscheinen dann als „ohne Lohn“). */
export function wirksameLoehne(eintraege: LohnEintrag[], wochenstunden: unknown): { stundenlohn: number; gueltig_ab: string }[] {
  const aus: { stundenlohn: number; gueltig_ab: string }[] = []
  for (const e of eintraege) { const w = wirksamerStundenwert(e, wochenstunden); if (w !== null) aus.push({ stundenlohn: w, gueltig_ab: e.gueltig_ab }) }
  return aus
}

/** Prüft die Eingabe eines neuen Lohneintrags (Komma oder Punkt, 2 Nachkommastellen, Datum JJJJ-MM-TT). */
export function pruefeLohnEingabe(e: LohnEingabe): LohnPruefung {
  if (e.lohnart === 'gehalt') {
    const g = zahlAusEingabeStreng(e.monatsgehalt)
    if (!Number.isFinite(g)) return { ok: false, fehler: 'Bitte das Monatsgehalt als Zahl angeben (z. B. 3.500,00).' }
    if (g < GEHALT_GRENZEN.min || g > GEHALT_GRENZEN.max) return { ok: false, fehler: `Das Monatsgehalt muss zwischen ${GEHALT_GRENZEN.min} und ${GEHALT_GRENZEN.max.toLocaleString('de-DE')} € liegen.` }
    if (!istIso(e.gueltig_ab)) return { ok: false, fehler: 'Bitte das Datum angeben, ab dem das Gehalt gilt.' }
    const notizG = typeof e.notiz === 'string' ? e.notiz.trim().slice(0, 300) : ''
    return { ok: true, lohnart: 'gehalt', stundenlohn: null, monatsgehalt: Math.round(g * 100) / 100, gueltig_ab: e.gueltig_ab, notiz: notizG || null }
  }
  const n = zahlAusEingabeStreng(e.stundenlohn)
  if (!Number.isFinite(n)) return { ok: false, fehler: 'Bitte den Stundenlohn als Zahl angeben (z. B. 18,50).' }
  if (n < LOHN_GRENZEN.min || n > LOHN_GRENZEN.max) return { ok: false, fehler: `Der Stundenlohn muss zwischen ${LOHN_GRENZEN.min.toLocaleString('de-DE')} und ${LOHN_GRENZEN.max} € liegen.` }
  if (!istIso(e.gueltig_ab)) return { ok: false, fehler: 'Bitte das Datum angeben, ab dem der Lohn gilt.' }
  const notiz = typeof e.notiz === 'string' ? e.notiz.trim().slice(0, 300) : ''
  return { ok: true, lohnart: 'stunde', stundenlohn: Math.round(n * 100) / 100, monatsgehalt: null, gueltig_ab: e.gueltig_ab, notiz: notiz || null }
}

/** Stundenlohn, der an einem Tag gilt (null, wenn für diesen Tag noch kein Lohn hinterlegt ist). */
export function stundenlohnAm(historie: Pick<Stundenlohn, 'stundenlohn' | 'gueltig_ab'>[], tag: string): number | null {
  const passend = historie.filter((h) => h.gueltig_ab <= tag).sort((a, b) => (a.gueltig_ab < b.gueltig_ab ? 1 : -1))[0]
  return passend ? Number(passend.stundenlohn) : null
}

/** Verlauf, neueste zuerst. */
export const lohnVerlauf = <T extends Pick<Stundenlohn, 'gueltig_ab'>>(h: T[]): T[] => [...h].sort((a, b) => (a.gueltig_ab < b.gueltig_ab ? 1 : -1))
