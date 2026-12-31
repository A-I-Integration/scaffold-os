// ============================================================
// SCAFFOLD OS – Einstellbare Bewertungsstufen und Score-Schwellen des Betriebs (reine Logik, ohne Datenbank)
//
// Ablage: company_settings.bonitaet_einstellungen (JSON). Fehlt etwas, gelten die Standardwerte.
// • Bezeichnung je Stufe (AAA bis C): frei benennbar, die Stufen selbst bleiben fest.
// • Abzug je Stufe im Score (0–100 Punkte).
// • Ampel: grün ab / orange ab (0–100, grün muss über orange liegen).
// ============================================================
import { BEWERTUNGEN, BEWERTUNG_LABEL, type Bewertung } from './kunden-bonitaet'

export const BEZEICHNUNG_MAX = 40
export const STANDARD_ABZUG: Record<Bewertung, number> = { AAA: 0, AA: 0, A: 5, B: 15, C: 30 }
export const STANDARD_GRUEN_AB = 75
export const STANDARD_ORANGE_AB = 50

export interface BonitaetEinstellungen {
  bezeichnungen: Record<Bewertung, string>
  abzuege: Record<Bewertung, number>
  gruenAb: number
  orangeAb: number
}

export const STANDARD_EINSTELLUNGEN: BonitaetEinstellungen = {
  bezeichnungen: { ...BEWERTUNG_LABEL },
  abzuege: { ...STANDARD_ABZUG },
  gruenAb: STANDARD_GRUEN_AB,
  orangeAb: STANDARD_ORANGE_AB,
}

const zahl = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : NaN
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : null
}

/** Liest beliebige gespeicherte Werte; Ungültiges oder Fehlendes fällt je Feld auf den Standard zurück. */
export function normalisiereBonitaetEinstellungen(roh: unknown): BonitaetEinstellungen {
  const o = roh && typeof roh === 'object' && !Array.isArray(roh) ? (roh as Record<string, unknown>) : {}
  const bez = o.bezeichnungen && typeof o.bezeichnungen === 'object' ? (o.bezeichnungen as Record<string, unknown>) : {}
  const abz = o.abzuege && typeof o.abzuege === 'object' ? (o.abzuege as Record<string, unknown>) : {}
  const bezeichnungen = {} as Record<Bewertung, string>
  const abzuege = {} as Record<Bewertung, number>
  for (const b of BEWERTUNGEN) {
    const t = typeof bez[b] === 'string' ? (bez[b] as string).trim().slice(0, BEZEICHNUNG_MAX) : ''
    bezeichnungen[b] = t || BEWERTUNG_LABEL[b]
    abzuege[b] = zahl(abz[b], 0, 100) ?? STANDARD_ABZUG[b]
  }
  let gruenAb = zahl(o.gruenAb, 1, 100) ?? STANDARD_GRUEN_AB
  let orangeAb = zahl(o.orangeAb, 0, 99) ?? STANDARD_ORANGE_AB
  if (orangeAb >= gruenAb) { gruenAb = STANDARD_GRUEN_AB; orangeAb = STANDARD_ORANGE_AB }
  return { bezeichnungen, abzuege, gruenAb, orangeAb }
}

/** Prüft eine Eingabe streng (für Speichern): Fehlertext oder null. */
export function pruefeBonitaetEinstellungen(roh: unknown): string | null {
  if (roh === null) return null
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return 'Einstellungen unlesbar.'
  const o = roh as Record<string, unknown>
  const abz = (o.abzuege && typeof o.abzuege === 'object' ? o.abzuege : {}) as Record<string, unknown>
  for (const b of BEWERTUNGEN) if (abz[b] !== undefined && zahl(abz[b], 0, 100) === null) return `Abzug für Stufe ${b}: bitte eine ganze Zahl von 0 bis 100.`
  const g = o.gruenAb === undefined ? STANDARD_GRUEN_AB : zahl(o.gruenAb, 1, 100)
  const r = o.orangeAb === undefined ? STANDARD_ORANGE_AB : zahl(o.orangeAb, 0, 99)
  if (g === null) return 'Grün ab: bitte eine ganze Zahl von 1 bis 100.'
  if (r === null) return 'Orange ab: bitte eine ganze Zahl von 0 bis 99.'
  if (r >= g) return 'Orange ab muss kleiner sein als Grün ab.'
  return null
}

/** Bezeichnung einer Stufe nach den Einstellungen des Betriebs. */
export function bewertungLabel(b: string | null | undefined, e: BonitaetEinstellungen = STANDARD_EINSTELLUNGEN): string {
  return b && (BEWERTUNGEN as readonly string[]).includes(b) ? e.bezeichnungen[b as Bewertung] : (b ?? '')
}
