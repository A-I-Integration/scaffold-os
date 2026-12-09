import { plusMonate } from '@/lib/fahrzeug-fristen'

// ============================================================
// SCAFFOLD OS – Mitarbeiterakte: Probezeit-Rechner, Kündigung, Notizen (reine Logik, ohne Datenzugriff)
// Die Probezeit richtet sich nach dem Arbeitsvertrag. Gerechnet wird hier nur das Datum aus Eintritt und Monaten.
// ============================================================

const ISO = /^\d{4}-\d{2}-\d{2}$/
export const istIso = (s: unknown): s is string => typeof s === 'string' && ISO.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s

const tageZwischen = (von: string, bis: string) => Math.round((Date.parse(bis + 'T00:00:00Z') - Date.parse(von + 'T00:00:00Z')) / 86400000)
const minusEinTag = (iso: string) => new Date(Date.parse(iso + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10)

export const PROBEZEIT_MONATE = [1, 2, 3, 4, 5, 6] as const
export type ProbezeitStand = { ende: string; tageRest: number; status: 'laeuft' | 'endet_heute' | 'beendet' | 'noch_nicht_begonnen' }

/** Letzter Tag der Probezeit: Eintritt + Monate − 1 Tag (Eintritt 01.03., 6 Monate → 31.08.). */
export function probezeitEnde(eintritt: string, monate: number): string | null {
  if (!istIso(eintritt) || !Number.isInteger(monate) || monate < 1 || monate > 12) return null
  return minusEinTag(plusMonate(eintritt, monate))
}

export function probezeitStand(eintritt: string, monate: number, heute: string): ProbezeitStand | null {
  const ende = probezeitEnde(eintritt, monate)
  if (!ende) return null
  const tageRest = tageZwischen(heute, ende)
  const status = heute < eintritt ? 'noch_nicht_begonnen' : tageRest > 0 ? 'laeuft' : tageRest === 0 ? 'endet_heute' : 'beendet'
  return { ende, tageRest, status }
}

export const KUENDIGUNG_DURCH = [{ value: 'arbeitgeber', label: 'Arbeitgeber' }, { value: 'arbeitnehmer', label: 'Mitarbeiter' }, { value: 'aufhebung', label: 'Aufhebungsvertrag' }] as const

export interface AkteInfoEingabe { probezeit_monate?: unknown; kuendigung_am?: unknown; kuendigung_durch?: unknown; beendigung_zum?: unknown; kuendigung_notiz?: unknown }
export type AkteInfo = { probezeit_monate: number | null; kuendigung_am: string | null; kuendigung_durch: string | null; beendigung_zum: string | null; kuendigung_notiz: string | null }

const leer = (v: unknown) => v === undefined || v === null || String(v).trim() === ''

/** Prüft die Angaben zu Probezeit und Kündigung; leere Felder werden zu null. */
export function pruefeAkteInfo(e: AkteInfoEingabe): { ok: true; werte: AkteInfo } | { ok: false; fehler: string } {
  let monate: number | null = null
  if (!leer(e.probezeit_monate)) {
    const n = Number(e.probezeit_monate)
    if (!Number.isInteger(n) || n < 0 || n > 12) return { ok: false, fehler: 'Die Probezeit muss zwischen 0 und 12 Monaten liegen.' }
    monate = n === 0 ? null : n
  }
  const datum = (v: unknown, name: string): { wert: string | null } | { fehler: string } => (leer(v) ? { wert: null } : istIso(String(v).trim()) ? { wert: String(v).trim() } : { fehler: `${name} ist kein gültiges Datum.` })
  const am = datum(e.kuendigung_am, 'Das Datum der Kündigung'); if ('fehler' in am) return { ok: false, fehler: am.fehler }
  const zum = datum(e.beendigung_zum, 'Das Beendigungsdatum'); if ('fehler' in zum) return { ok: false, fehler: zum.fehler }
  if (am.wert && zum.wert && zum.wert < am.wert) return { ok: false, fehler: 'Das Ende des Arbeitsverhältnisses darf nicht vor dem Datum der Kündigung liegen.' }
  const durch = leer(e.kuendigung_durch) ? null : String(e.kuendigung_durch)
  if (durch !== null && !KUENDIGUNG_DURCH.some((k) => k.value === durch)) return { ok: false, fehler: 'Bitte angeben, wer gekündigt hat.' }
  if ((am.wert || zum.wert) && !durch) return { ok: false, fehler: 'Bitte angeben, wer gekündigt hat.' }
  const notiz = leer(e.kuendigung_notiz) ? null : String(e.kuendigung_notiz).trim().slice(0, 500)
  return { ok: true, werte: { probezeit_monate: monate, kuendigung_am: am.wert, kuendigung_durch: durch, beendigung_zum: zum.wert, kuendigung_notiz: notiz } }
}

export function pruefeNotiz(text: unknown): { ok: true; text: string } | { ok: false; fehler: string } {
  const t = String(text ?? '').replace(/\u0000/g, '').trim()
  if (!t) return { ok: false, fehler: 'Bitte einen Text eingeben.' }
  if (t.length > 4000) return { ok: false, fehler: 'Die Notiz ist zu lang (höchstens 4000 Zeichen).' }
  return { ok: true, text: t }
}
