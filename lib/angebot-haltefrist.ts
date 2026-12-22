// ============================================================
// SCAFFOLD OS – Angebotshaltefrist (reine Logik, ohne Datenbank)
//
// • Firmen-Standard: company_settings.angebot_haltefrist_tage (leer = 30 Tage wie bisher auf dem Angebots-PDF)
//   und company_settings.angebot_erinnerung_tage (Erinnerung so viele Tage vor Ablauf; leer = 5).
// • Je Angebot: projects.data.angebotGueltigBis = 'JJJJ-MM-TT'. Fehlt es, gilt Datum + Firmen-Standard.
// • Erinnerung: eine Aufgabe (bezug_art 'angebot', bezug_id = Projekt) mit Fälligkeit = Gültig-bis − Erinnerungstage.
// Nichts läuft automatisch ab: die Frist wird nur angezeigt und erinnert; der Angebotsstatus bleibt, wie er ist.
// ============================================================

export const HALTEFRIST_STANDARD_TAGE = 30
export const ERINNERUNG_STANDARD_TAGE = 5
export const HALTEFRIST_MIN = 1
export const HALTEFRIST_MAX = 365

const ISO = /^\d{4}-\d{2}-\d{2}$/
export const istIsoTag = (s: unknown): s is string => typeof s === 'string' && ISO.test(s) && !Number.isNaN(new Date(s + 'T00:00:00Z').getTime())

type Firma = Record<string, unknown> | null | undefined

function ganzzahl(v: unknown, min: number, max: number): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  if (!Number.isInteger(n) || n < min || n > max) return null
  return n
}

/** Haltefrist in Tagen aus dem Firmenprofil; außerhalb 1..365 oder leer → 30 */
export function haltefristAusFirma(firma: Firma): number {
  return ganzzahl(firma?.angebot_haltefrist_tage, HALTEFRIST_MIN, HALTEFRIST_MAX) ?? HALTEFRIST_STANDARD_TAGE
}

/** Erinnerungstage vor Ablauf aus dem Firmenprofil; 0 = keine Erinnerung; leer → 5 */
export function erinnerungAusFirma(firma: Firma): number {
  return ganzzahl(firma?.angebot_erinnerung_tage, 0, HALTEFRIST_MAX) ?? ERINNERUNG_STANDARD_TAGE
}

/** Prüft eine Eingabe für die Firmen-Einstellung; liefert den Wert, null für „leer = Standard“ oder einen Fehlertext */
export function pruefeHaltefristEingabe(v: unknown, art: 'haltefrist' | 'erinnerung'): { ok: true; wert: number | null } | { ok: false; fehler: string } {
  if (v === null || v === undefined || String(v).trim() === '') return { ok: true, wert: null }
  const min = art === 'haltefrist' ? HALTEFRIST_MIN : 0
  const n = ganzzahl(String(v).trim(), min, HALTEFRIST_MAX)
  if (n === null) return { ok: false, fehler: art === 'haltefrist' ? `Die Haltefrist muss eine ganze Zahl zwischen ${HALTEFRIST_MIN} und ${HALTEFRIST_MAX} Tagen sein.` : `Die Erinnerung muss eine ganze Zahl zwischen 0 und ${HALTEFRIST_MAX} Tagen sein (0 = keine Erinnerung).` }
  return { ok: true, wert: n }
}

/** Datum plus Tage als JJJJ-MM-TT (Kalendertage, UTC-sicher) */
export function plusTage(iso: string, tage: number): string {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + tage)
  return d.toISOString().slice(0, 10)
}

/** Gültig-bis aus Datum und Haltefrist */
export const gueltigBisAb = (datumIso: string, tage: number): string => plusTage(datumIso, tage)

/** Liest das je Angebot gespeicherte Gültig-bis aus projects.data; ungültig → null */
export function leseAngebotGueltigBis(data: Record<string, unknown> | null | undefined): string | null {
  const v = data?.angebotGueltigBis
  return istIsoTag(v) ? v : null
}

/** Gültig-bis für Anzeige und PDF: gespeicherter Wert, sonst Angebotsdatum + Firmen-Standard */
export function wirksamesGueltigBis(data: Record<string, unknown> | null | undefined, firma: Firma, angebotsDatumIso: string): string {
  return leseAngebotGueltigBis(data) ?? gueltigBisAb(angebotsDatumIso, haltefristAusFirma(firma))
}

/** Kalendertage von heute bis zum Datum (negativ = vorbei) */
export function tageBisIso(zielIso: string, heuteIso: string): number {
  return Math.round((new Date(zielIso + 'T00:00:00Z').getTime() - new Date(heuteIso + 'T00:00:00Z').getTime()) / 86400000)
}

export const datumDe = (iso: string) => iso.split('-').reverse().join('.')

export interface FristStand { stufe: 'ok' | 'bald' | 'abgelaufen'; tage: number; text: string }

/**
 * Stand der Haltefrist für die Anzeige. „bald“ = innerhalb der Erinnerungstage (mindestens 1 Tag, damit „heute“ sichtbar ist).
 * Gilt nur für Angebote, die noch offen sind (erstellt, versendet, gelesen, korrektur); der Aufrufer entscheidet das.
 */
export function fristStand(gueltigBis: string, heute: string, erinnerungTage = ERINNERUNG_STANDARD_TAGE): FristStand {
  const tage = tageBisIso(gueltigBis, heute)
  if (tage < 0) return { stufe: 'abgelaufen', tage, text: `Angebot seit ${-tage} Tag${tage === -1 ? '' : 'en'} abgelaufen (gültig bis ${datumDe(gueltigBis)})` }
  if (tage === 0) return { stufe: 'bald', tage, text: `Angebot läuft heute ab (gültig bis ${datumDe(gueltigBis)})` }
  if (tage <= Math.max(1, erinnerungTage)) return { stufe: 'bald', tage, text: `Angebot läuft in ${tage} Tag${tage === 1 ? '' : 'en'} ab (gültig bis ${datumDe(gueltigBis)})` }
  return { stufe: 'ok', tage, text: `gültig bis ${datumDe(gueltigBis)} (noch ${tage} Tage)` }
}

/** Angebotsstatus, bei denen die Haltefrist noch zählt */
export const FRIST_OFFEN_STATUS = ['erstellt', 'versendet', 'gelesen', 'korrektur'] as const
export const fristZaehlt = (angebotsStatus: unknown): boolean => (FRIST_OFFEN_STATUS as readonly string[]).includes(String(angebotsStatus || 'erstellt'))

/** Titel und Fälligkeit der Erinnerungs-Aufgabe; null, wenn keine Erinnerung gewünscht (0 Tage) */
export function erinnerungsAufgabe(gueltigBis: string, erinnerungTage: number, projektName: string): { titel: string; faellig: string; beschreibung: string } | null {
  if (erinnerungTage <= 0) return null
  return {
    titel: `Angebot nachfassen: ${projektName}`.slice(0, 200),
    faellig: plusTage(gueltigBis, -erinnerungTage),
    beschreibung: `Das Angebot ist gültig bis ${datumDe(gueltigBis)}. Beim Kunden nachfragen, verlängern oder als nicht beauftragt ablegen.`,
  }
}

/** Liest das Datum, an dem das Büro das Angebot als abgelaufen gekennzeichnet hat (projects.data.angebotAbgelaufenAm); leer oder ungültig → null */
export function leseAbgelaufenAm(data: Record<string, unknown> | null | undefined): string | null {
  const v = data?.angebotAbgelaufenAm
  return istIsoTag(v) ? v : null
}

/** Stand für die Liste: ein gekennzeichnetes Angebot zeigt dauerhaft „abgelaufen“, sonst gilt die Rechnung nach Datum */
export function fristStandMitKennzeichnung(gueltigBis: string, abgelaufenAm: string, heute: string, erinnerungTage = ERINNERUNG_STANDARD_TAGE): FristStand {
  if (istIsoTag(abgelaufenAm)) return { stufe: 'abgelaufen', tage: tageBisIso(abgelaufenAm, heute), text: `Als abgelaufen gekennzeichnet am ${datumDe(abgelaufenAm)}${gueltigBis ? ` (gültig bis ${datumDe(gueltigBis)})` : ''}` }
  return fristStand(gueltigBis, heute, erinnerungTage)
}
