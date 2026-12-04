import { istIso, tageBis } from '@/lib/miete'

// ============================================================
// SCAFFOLD OS – Abgabe-/Submissionstermine bei Anfragen
// Erinnerung 14, 7 und 3 Tage vorher sowie am Abgabetag selbst, solange die Anfrage noch offen ist.
// Reine Rechenlogik.
// ============================================================

/** Erinnerungsstufen in Tagen vor der Abgabe; 0 = am Abgabetag */
export const ABGABE_STUFEN = [14, 7, 3, 0] as const
export const ABGABE_VORLAUF = ABGABE_STUFEN[0]

export type AbgabeStatus = 'offen' | 'bald' | 'heute' | 'ueberschritten'

export function abgabeStatus(datum: string, heute: string): { status: AbgabeStatus; tage: number } {
  const tage = tageBis(datum, heute)
  if (tage < 0) return { status: 'ueberschritten', tage }
  if (tage === 0) return { status: 'heute', tage }
  return { status: tage <= ABGABE_VORLAUF ? 'bald' : 'offen', tage }
}

export function abgabeText(tage: number, uhrzeit?: string | null): string {
  const uhr = uhrzeit ? `, ${uhrzeit} Uhr` : ''
  if (tage < 0) return `seit ${-tage} ${-tage === 1 ? 'Tag' : 'Tagen'} überschritten`
  if (tage === 0) return `heute${uhr}`
  if (tage === 1) return `morgen${uhr}`
  return `in ${tage} Tagen${uhr}`
}

/** Welche Erinnerung ist fällig? Nur für offene Anfragen; kleinste erreichte Stufe, jede nur einmal. null = nichts zu tun. */
export function faelligeAbgabeStufe(datum: string | null | undefined, heute: string, offen: boolean, gesendet: Record<string, string> | null | undefined): number | null {
  if (!offen || !datum || !istIso(datum)) return null
  const tage = tageBis(datum, heute)
  if (tage < 0) return null
  const stufe = [...ABGABE_STUFEN].reverse().find((s) => tage <= s)
  if (stufe === undefined) return null
  return gesendet?.[String(stufe)] ? null : stufe
}

/** Nach dem Versand markieren: die Stufe und alle weiter entfernten. */
export function markiereAbgabe(gesendet: Record<string, string> | null | undefined, stufe: number, heute: string): Record<string, string> {
  const neu = { ...(gesendet ?? {}) }
  for (const s of ABGABE_STUFEN) if (s >= stufe) neu[String(s)] = neu[String(s)] || heute
  return neu
}

export function pruefeAbgabe(b: { abgabedatum?: unknown; abgabe_uhrzeit?: unknown }): { ok: true; datum: string | null; uhrzeit: string | null } | { ok: false; fehler: string } {
  const d = typeof b.abgabedatum === 'string' ? b.abgabedatum.trim() : ''
  if (d && !istIso(d)) return { ok: false, fehler: 'Das Abgabedatum ist ungültig.' }
  const u = typeof b.abgabe_uhrzeit === 'string' ? b.abgabe_uhrzeit.trim() : ''
  if (u && !/^([01]\d|2[0-3]):[0-5]\d$/.test(u)) return { ok: false, fehler: 'Die Uhrzeit ist ungültig (z. B. 12:00).' }
  if (u && !d) return { ok: false, fehler: 'Eine Uhrzeit braucht ein Abgabedatum.' }
  return { ok: true, datum: d || null, uhrzeit: u || null }
}
