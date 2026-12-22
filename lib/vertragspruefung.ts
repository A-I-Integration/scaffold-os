// ============================================================
// SCAFFOLD OS – Vertragsprüfung bei Auftragserteilung (reine Logik)
// Gespeichert in projects.data.vertragspruefung = { punkte: { <schluessel>: true }, notiz, abgeschlossen, geprueftAm }.
// Es ist eine Checkliste mit Abschluss, keine Sperre: Wer „Auftrag erteilt“ wählt, bevor sie abgeschlossen ist, bekommt einen Hinweis und
// kann trotzdem fortfahren.
// ============================================================

export const VERTRAGSPUNKTE = [
  { key: 'leistung', text: 'Leistungsumfang und Gerüstart entsprechen dem Angebot' },
  { key: 'preise', text: 'Preise, Mengen und Zuschläge stimmen mit dem Angebot überein' },
  { key: 'termine', text: 'Aufbau-, Standzeit- und Abbautermine sind geprüft' },
  { key: 'zahlung', text: 'Zahlungsbedingungen, Abschläge und Sicherheitseinbehalt sind geprüft' },
  { key: 'sonderklauseln', text: 'Vertragsstrafe, Haftung und Sonderklauseln sind geprüft' },
  { key: 'statik', text: 'Statik, Genehmigungen und Zufahrt sind geklärt' },
  { key: 'adressen', text: 'Rechnungsadresse, Ansprechpartner und Baustellenadresse sind geklärt' },
  { key: 'bonitaet', text: 'Kreditlimit und offene Forderungen des Kunden sind gesichtet' },
] as const

export type VertragsPunktKey = (typeof VERTRAGSPUNKTE)[number]['key']
export const NOTIZ_MAX = 2000

export interface Vertragspruefung {
  punkte: Partial<Record<VertragsPunktKey, boolean>>
  notiz: string
  abgeschlossen: boolean
  geprueftAm: string | null
}

export type VertragsStand = 'offen' | 'teilweise' | 'abgeschlossen'

export const LEERE_PRUEFUNG = (): Vertragspruefung => ({ punkte: {}, notiz: '', abgeschlossen: false, geprueftAm: null })

const ISO = /^\d{4}-\d{2}-\d{2}$/
const schluessel = VERTRAGSPUNKTE.map((p) => p.key) as readonly string[]

export const alleGeprueft = (punkte: Vertragspruefung['punkte']): boolean => VERTRAGSPUNKTE.every((p) => punkte[p.key] === true)

/** Liest die Prüfung aus projects.data; unbekannte Punkte fallen weg, „abgeschlossen“ gilt nur, wenn wirklich alles abgehakt ist */
export function vertragspruefungAusData(data: unknown): Vertragspruefung {
  const roh = (data as { vertragspruefung?: unknown } | null | undefined)?.vertragspruefung
  if (!roh || typeof roh !== 'object') return LEERE_PRUEFUNG()
  const r = roh as Record<string, unknown>
  const punkte: Vertragspruefung['punkte'] = {}
  const p = r.punkte && typeof r.punkte === 'object' ? (r.punkte as Record<string, unknown>) : {}
  for (const k of Object.keys(p)) if (schluessel.includes(k) && p[k] === true) punkte[k as VertragsPunktKey] = true
  const geprueftAm = typeof r.geprueftAm === 'string' && ISO.test(r.geprueftAm) ? r.geprueftAm : null
  return { punkte, notiz: typeof r.notiz === 'string' ? r.notiz.slice(0, NOTIZ_MAX) : '', abgeschlossen: r.abgeschlossen === true && alleGeprueft(punkte), geprueftAm: r.abgeschlossen === true && alleGeprueft(punkte) ? geprueftAm : null }
}

export function vertragsStand(v: Vertragspruefung): VertragsStand {
  if (v.abgeschlossen) return 'abgeschlossen'
  return Object.values(v.punkte).some(Boolean) ? 'teilweise' : 'offen'
}

/** Neuer Speicherstand; abschliessen ist nur möglich, wenn alle Punkte abgehakt sind */
export function speichereStand(punkte: Vertragspruefung['punkte'], notiz: string, abschliessen: boolean, heuteIso: string): { ok: true; wert: Vertragspruefung } | { ok: false; fehler: string } {
  if (abschliessen && !alleGeprueft(punkte)) return { ok: false, fehler: 'Zum Abschließen bitte alle Punkte abhaken.' }
  const sauber: Vertragspruefung['punkte'] = {}
  for (const p of VERTRAGSPUNKTE) if (punkte[p.key] === true) sauber[p.key] = true
  return { ok: true, wert: { punkte: sauber, notiz: notiz.slice(0, NOTIZ_MAX), abgeschlossen: abschliessen, geprueftAm: abschliessen ? heuteIso : null } }
}

/** Hinweis vor „Auftrag erteilt“; null, wenn die Prüfung abgeschlossen ist */
export function vertragsHinweis(stand: VertragsStand): string | null {
  if (stand === 'abgeschlossen') return null
  return stand === 'teilweise' ? 'Die Vertragsprüfung ist noch nicht abgeschlossen.' : 'Die Vertragsprüfung wurde noch nicht begonnen.'
}

export const VERTRAGS_STAND_TEXT: Record<VertragsStand, string> = { offen: 'nicht begonnen', teilweise: 'in Arbeit', abgeschlossen: 'abgeschlossen' }
