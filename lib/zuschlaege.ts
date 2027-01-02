// ============================================================
// SCAFFOLD OS – Zuschläge und Lohnausgleich je Betrieb (Einstellungen → Planung & Betrieb), reine Logik
//
// Jeder Betrieb stellt selbst ein, welche Zuschläge die Brutto-Vorschau aus den Stempelzeiten rechnet. Ohne Einstellung ist alles AUS.
//  • feiertag:  Zuschlag auf den Stundenlohn für Stunden an gesetzlichen Feiertagen (Bundesland der Firma).
//               prozent gilt Mo–Sa sowie Oster-/Pfingstsonntag, 1. Mai und 1. Weihnachtstag am Sonntag; prozentSonntag für die übrigen Feiertage am Sonntag.
//  • sonntag:   Zuschlag für Stunden an Sonntagen, die kein Feiertag sind.
//  • lohnausgleich: Tage (MM-TT, z. B. 12-24), für die der Betrieb Lohn ohne Arbeit zahlt: Tages-Soll abzüglich gearbeiteter Stunden, zum Stundenlohn.
// Gespeichert in company_settings.zuschlaege (jsonb, SQL phase-252).
// ============================================================

export interface ZuschlagEinstellungen {
  feiertag: { aktiv: boolean; prozent: number; prozentSonntag: number }
  sonntag: { aktiv: boolean; prozent: number }
  lohnausgleich: { aktiv: boolean; tage: string[] }
}

export const ZUSCHLAG_AUS: ZuschlagEinstellungen = {
  feiertag: { aktiv: false, prozent: 0, prozentSonntag: 0 },
  sonntag: { aktiv: false, prozent: 0 },
  lohnausgleich: { aktiv: false, tage: [] },
}

/** Vorschlag für die Lohnausgleichs-Tage (Weihnachten und Jahreswechsel), nur zum Ankreuzen in der Oberfläche. */
export const LOHNAUSGLEICH_VORSCHLAG = ['12-24', '12-25', '12-26', '12-31', '01-01']

const MAX_PROZENT = 500
const TAG = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const tagGueltig = (t: unknown): t is string => {
  if (typeof t !== 'string' || !TAG.test(t)) return false
  const [m, d] = t.split('-').map(Number)
  return d <= new Date(Date.UTC(2024, m, 0)).getUTCDate() // 2024 ist ein Schaltjahr: 02-29 ist erlaubt
}
const prozentOk = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_PROZENT
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** Streng für das Speichern: gibt eine Fehlermeldung zurück oder null. */
export function pruefeZuschlaege(roh: unknown): string | null {
  const r = obj(roh)
  const f = obj(r.feiertag), s = obj(r.sonntag), l = obj(r.lohnausgleich)
  if (typeof f.aktiv !== 'boolean' || typeof s.aktiv !== 'boolean' || typeof l.aktiv !== 'boolean') return 'Zuschläge: Ein/Aus ungültig.'
  if (!prozentOk(f.prozent) || !prozentOk(f.prozentSonntag)) return `Feiertagszuschlag: bitte Prozent zwischen 0 und ${MAX_PROZENT} eingeben.`
  if (!prozentOk(s.prozent)) return `Sonntagszuschlag: bitte Prozent zwischen 0 und ${MAX_PROZENT} eingeben.`
  if (!Array.isArray(l.tage) || l.tage.length > 30 || !l.tage.every(tagGueltig)) return 'Lohnausgleich: Tage bitte als Monat und Tag angeben (z. B. 24.12.).'
  return null
}

/** Tolerant zum Lesen: fehlende oder kaputte Werte werden AUS. */
export function normalisiereZuschlaege(roh: unknown): ZuschlagEinstellungen {
  const r = obj(roh)
  const f = obj(r.feiertag), s = obj(r.sonntag), l = obj(r.lohnausgleich)
  const p = (v: unknown) => (prozentOk(v) ? (v as number) : 0)
  const tage = Array.isArray(l.tage) ? [...new Set(l.tage.filter(tagGueltig))].sort() : []
  return {
    feiertag: { aktiv: f.aktiv === true, prozent: p(f.prozent), prozentSonntag: p(f.prozentSonntag) },
    sonntag: { aktiv: s.aktiv === true, prozent: p(s.prozent) },
    lohnausgleich: { aktiv: l.aktiv === true, tage },
  }
}

export const zuschlagSpalteFehlt = (text: string) => /\bzuschlaege\b/.test(text) && /(column|schema cache|PGRST204|42703)/i.test(text)

/** „12-24“ → „24.12.“ */
export const tagAnzeige = (t: string) => `${t.slice(3)}.${t.slice(0, 2)}.`
