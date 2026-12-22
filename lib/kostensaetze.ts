// ============================================================
// SCAFFOLD OS – Kostensätze für den Deckungsbeitrag (reine Logik)
//
// Alle Sätze sind Eingaben des Betriebs. Es gibt KEINE Vorgabewerte: 0 heißt „nicht angesetzt“.
//   lohnnebenProzent    Aufschlag auf den Stundensatz (Lohnnebenkosten), in %
//   fahrzeugProStunde   Fahrzeugkosten je gebuchter Arbeitsstunde, in €
//   gemeinkostenProzent Gemeinkosten-Zuschlag auf die Personalkosten (inkl. Lohnnebenkosten), in %
// ============================================================

export interface Kostensaetze {
  lohnnebenProzent: number
  fahrzeugProStunde: number
  gemeinkostenProzent: number
}

export const KEINE_KOSTENSAETZE: Kostensaetze = { lohnnebenProzent: 0, fahrzeugProStunde: 0, gemeinkostenProzent: 0 }

const GRENZE = { lohnnebenProzent: 200, fahrzeugProStunde: 1000, gemeinkostenProzent: 500 } as const

function zahl(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (typeof v !== 'string') return 0
  const t = v.trim().replace(/\s/g, '').replace(/\./g, '').replace(',', '.')
  const n = Number(t)
  return Number.isFinite(n) ? n : 0
}

/** Macht aus beliebiger Eingabe gültige Sätze: nie negativ, nach oben begrenzt (Tippfehler-Schutz), auf 2 Stellen gerundet. */
export function normalisiereKostensaetze(roh: unknown): Kostensaetze {
  const o = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const f = (k: keyof Kostensaetze) => Math.round(Math.min(GRENZE[k], Math.max(0, zahl(o[k]))) * 100) / 100
  return { lohnnebenProzent: f('lohnnebenProzent'), fahrzeugProStunde: f('fahrzeugProStunde'), gemeinkostenProzent: f('gemeinkostenProzent') }
}

/** Prüft die Eingabe der Maske: Fehlertext oder null. */
export function pruefeKostensaetze(roh: unknown): string | null {
  const o = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const namen: Record<keyof Kostensaetze, string> = { lohnnebenProzent: 'Lohnnebenkosten (%)', fahrzeugProStunde: 'Fahrzeugkosten (€/Std.)', gemeinkostenProzent: 'Gemeinkosten (%)' }
  for (const k of Object.keys(GRENZE) as (keyof Kostensaetze)[]) {
    const v = o[k]
    if (v === undefined || v === null || v === '') continue
    const t = typeof v === 'string' ? v.trim().replace(/\s/g, '').replace(/\./g, '').replace(',', '.') : v
    const n = Number(t)
    if (!Number.isFinite(n) || n < 0) return `${namen[k]}: bitte eine Zahl ab 0 eingeben.`
    if (n > GRENZE[k]) return `${namen[k]}: höchstens ${GRENZE[k]} erlaubt.`
  }
  return null
}

export const hatKostensaetze = (s: Kostensaetze) => s.lohnnebenProzent > 0 || s.fahrzeugProStunde > 0 || s.gemeinkostenProzent > 0
