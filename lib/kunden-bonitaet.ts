// ============================================================
// SCAFFOLD OS – Kundenbewertung, Kreditlimit und Vorkasse (reine Logik, ohne Datenbank)
//
// • Bewertung: feste Stufen AAA bis C, von Hand gesetzt. Es gibt keine automatische Berechnung;
//   die Stufe ist eine Einschätzung des Betriebs und wird nur angezeigt.
// • Kreditlimit: Betrag in Euro. Übersteigen die offenen Forderungen plus die beauftragten, noch nicht
//   abgerechneten Leistungen das Limit, zeigt die Kundenakte einen Hinweis. Es wird nichts gesperrt – Angebote und Aufträge laufen wie bisher.
// • Vorkasse: Kennzeichen. Die Kundenakte weist darauf hin; mehr nicht.
// Offene Forderung kommt ausschließlich aus lib/forderung.ts (keine eigene Formel hier).
// ============================================================

export const BEWERTUNGEN = ['AAA', 'AA', 'A', 'B', 'C'] as const
export type Bewertung = (typeof BEWERTUNGEN)[number]

export const BEWERTUNG_LABEL: Record<Bewertung, string> = {
  AAA: 'AAA – sehr gut',
  AA: 'AA – gut',
  A: 'A – solide',
  B: 'B – mit Vorsicht',
  C: 'C – kritisch',
}

export const BONITAET_FELDER = ['bewertung', 'kreditlimit', 'vorkasse'] as const
export const KREDITLIMIT_MAX = 999_999_999.99

export interface BonitaetWerte {
  bewertung?: string | null
  kreditlimit?: number | string | null
  vorkasse?: boolean | null
}

const eur = (n: number) => `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

/** Liest eine Zahl aus Eingabe („1.500,00“, „1500.5“, 1500); leer → null; unlesbar → NaN */
export function liesBetrag(v: unknown): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN
  const t = String(v).replace(/\s|€/g, '').trim()
  if (!t) return null
  // deutsches Format: Punkt als Tausender, Komma als Dezimal
  const norm = /,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')
  const n = Number(norm)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN
}

/**
 * Bereinigt die drei Felder im übergebenen Objekt (nur die, die gesetzt sind) und liefert einen Fehlertext oder null.
 * bewertung → eine der Stufen oder null · kreditlimit → Zahl ≥ 0 oder null · vorkasse → boolean
 */
export function pruefeBonitaet(clean: Record<string, unknown>): string | null {
  if (clean.bewertung !== undefined) {
    const b = String(clean.bewertung ?? '').trim().toUpperCase()
    if (b && !(BEWERTUNGEN as readonly string[]).includes(b)) return 'Bewertung unbekannt (erlaubt: AAA, AA, A, B, C).'
    clean.bewertung = b || null
  }
  if (clean.kreditlimit !== undefined) {
    const n = liesBetrag(clean.kreditlimit)
    if (n !== null && Number.isNaN(n)) return 'Kreditlimit ist keine Zahl.'
    if (n !== null && n < 0) return 'Kreditlimit darf nicht negativ sein.'
    if (n !== null && n > KREDITLIMIT_MAX) return 'Kreditlimit ist zu hoch.'
    clean.kreditlimit = n
  }
  if (clean.vorkasse !== undefined) {
    const v = clean.vorkasse
    clean.vorkasse = v === true || v === 'true' || v === 1 || v === '1'
  }
  return null
}

export interface BonitaetHinweis {
  /** 'limit' = Kreditlimit überschritten · 'vorkasse' = nur Vorkasse · 'ok' = Limit gesetzt, nicht überschritten */
  art: 'limit' | 'vorkasse' | 'ok'
  text: string
}

/**
 * Hinweise für die Kundenakte. Reihenfolge: Limit überschritten zuerst, dann Vorkasse.
 * `offen` ist die offene Forderung des Kunden (brutto, aus lib/forderung.ts). Ohne geladene Forderung (null) kein Limit-Hinweis.
 * `beauftragtOffenNetto` (optional): beauftragte, noch nicht abgerechnete Leistungen (netto, lib/kreditlimit-risiko.ts).
 * Sie zählen zum Risiko dazu; die beiden Beträge stehen im Text getrennt, weil brutto und netto nicht vermischt werden.
 */
export function bonitaetHinweise(k: BonitaetWerte, offen: number | null, beauftragtOffenNetto: number | null = null): BonitaetHinweis[] {
  const aus: BonitaetHinweis[] = []
  const limit = liesBetrag(k.kreditlimit)
  if (limit !== null && !Number.isNaN(limit) && offen !== null) {
    const auftraege = beauftragtOffenNetto !== null && beauftragtOffenNetto > 0 ? beauftragtOffenNetto : 0
    const risiko = offen + auftraege
    const teile = auftraege > 0 ? `${eur(offen)} offen + ${eur(auftraege)} beauftragt, noch nicht abgerechnet (netto) = ${eur(risiko)}` : `${eur(offen)} offen`
    if (risiko > limit) aus.push({ art: 'limit', text: `Kreditlimit ${eur(limit)} überschritten: ${teile} (${eur(risiko - limit)} darüber).` })
    else aus.push({ art: 'ok', text: `Kreditlimit ${eur(limit)} · ${teile}.` })
  }
  if (k.vorkasse) aus.push({ art: 'vorkasse', text: 'Nur gegen Vorkasse.' })
  return aus
}

/** Bewertung, Kreditlimit und Vorkasse sehen und ändern nur Admins. Für alle anderen Rollen werden die Felder entfernt (Antwort und Eingabe). */
export function ohneBonitaetFuerNichtAdmin<T extends Record<string, unknown>>(daten: T, rolle: string | null | undefined): T {
  if (rolle === 'admin') return daten
  const kopie: Record<string, unknown> = { ...daten }
  for (const f of BONITAET_FELDER) delete kopie[f]
  return kopie as T
}
