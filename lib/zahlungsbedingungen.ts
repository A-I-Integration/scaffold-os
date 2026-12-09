// ============================================================
// SCAFFOLD OS – Zahlungsbedingungen (reine Logik, ohne Datenbank)
//
// Standard-Zahlungstext mit Platzhaltern. Rechnungen (PDF, Versand-Mail) nehmen den Text als Vorlage,
// können ihn aber je Rechnung überschreiben. Je Beleg bleibt zudem das Zahlungsziel in Tagen flexibel.
// ============================================================

export interface Zahlungsbedingungen {
  zielTage: number
  text: string
  skontoProzent: number
  skontoTage: number
}

export const LEER: Zahlungsbedingungen = { zielTage: 14, text: '', skontoProzent: 0, skontoTage: 0 }
export const STANDARD_TEXT = 'Bitte überweisen Sie den Rechnungsbetrag bis zum {faelligkeit} unter Angabe der Rechnungsnummer {rechnungsnummer}.'

export interface ZahlungsFelder { faelligkeit: string; rechnungsnummer: string; betrag: string; skontoProzent: string; skontoTage: string }

const ERSATZ = ['faelligkeit', 'rechnungsnummer', 'betrag', 'skonto_prozent', 'skonto_tage'] as const
const toSchluessel = (s: string) => s.replace(/_(\w)/g, (_, c) => c.toUpperCase()) as keyof ZahlungsFelder

/** Platzhalter im Text ersetzen. Unbekannte Platzhalter bleiben stehen. */
export function erstelleZahlungstext(vorlage: string | null | undefined, felder: Partial<ZahlungsFelder>): string {
  const t = (vorlage ?? '').trim() || STANDARD_TEXT
  return t.replace(/\{([a-z_]+)\}/g, (_match, name: string) => {
    if (!(ERSATZ as readonly string[]).includes(name)) return `{${name}}`
    const key = toSchluessel(name)
    if (!(key in felder)) return `{${name}}`
    const v = felder[key]
    return typeof v === 'string' ? v : v == null ? '' : String(v)
  })
}

/** Validierung einer Eingabe. Fehler als Satz oder null. */
export function pruefeZahlungsbedingungen(b: Partial<Zahlungsbedingungen>): string | null {
  if (b.zielTage !== undefined && (!Number.isInteger(b.zielTage) || b.zielTage < 0 || b.zielTage > 120)) return 'Das Zahlungsziel muss zwischen 0 und 120 Tagen liegen.'
  if (b.skontoProzent !== undefined && !(b.skontoProzent >= 0 && b.skontoProzent <= 20)) return 'Der Skonto-Satz muss zwischen 0 und 20 % liegen.'
  if (b.skontoTage !== undefined && (!Number.isInteger(b.skontoTage) || b.skontoTage < 0 || b.skontoTage > 60)) return 'Die Skonto-Frist muss zwischen 0 und 60 Tagen liegen.'
  if (b.text !== undefined && typeof b.text !== 'string') return 'Der Zahlungstext ist ungültig.'
  if (b.text !== undefined && b.text.length > 2000) return 'Der Zahlungstext ist zu lang (höchstens 2000 Zeichen).'
  return null
}

// ============================================================
// Mehrere Zahlungsbedingungen (Phase 170)
//
// Die Firma legt beliebige eigene Bedingungen an (Name, Zahlungsziel, Skonto, Text). Genau eine ist der Standard.
// Einem Kunden kann eine Bedingung zugeordnet werden; neue Rechnungen dieses Kunden übernehmen sie.
// ============================================================

export interface Zahlungsbedingung {
  id: string
  name: string
  zielTage: number
  skontoProzent: number
  skontoTage: number
  text: string
  standard: boolean
}

export const MAX_BEDINGUNGEN = 30
const ID = /^[a-z0-9-]{1,40}$/
const ganz = (v: unknown, min: number, max: number, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d }

export const neueBedingungId = (): string => `zb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

/** Macht aus beliebiger Eingabe eine gültige Liste: gültige Werte, eindeutige ids, genau ein Standard (sofern die Liste nicht leer ist). */
export function normalisiereBedingungen(roh: unknown): Zahlungsbedingung[] {
  const ids = new Set<string>()
  const liste: Zahlungsbedingung[] = []
  for (const r of Array.isArray(roh) ? roh : []) {
    if (!r || typeof r !== 'object' || liste.length >= MAX_BEDINGUNGEN) continue
    const e = r as Record<string, unknown>
    const name = typeof e.name === 'string' ? e.name.trim().slice(0, 80) : ''
    if (!name) continue
    let id = typeof e.id === 'string' && ID.test(e.id) ? e.id : neueBedingungId()
    while (ids.has(id)) id = neueBedingungId()
    ids.add(id)
    const prozent = Number(e.skontoProzent)
    liste.push({
      id, name,
      zielTage: ganz(e.zielTage, 0, 120, 14),
      skontoProzent: Number.isFinite(prozent) ? Math.min(20, Math.max(0, Math.round(prozent * 100) / 100)) : 0,
      skontoTage: ganz(e.skontoTage, 0, 60, 0),
      text: typeof e.text === 'string' ? e.text.slice(0, 2000) : '',
      standard: e.standard === true,
    })
  }
  const erster = liste.findIndex((b) => b.standard)
  liste.forEach((b, i) => { b.standard = i === (erster < 0 ? 0 : erster) })
  return liste
}

/** Liste der Firma. Ist noch keine gespeichert, entsteht eine Bedingung „Standard“ aus den Feldern der Phase 167. */
export function bedingungenDerFirma(cs: Record<string, any> | null | undefined): Zahlungsbedingung[] {
  const liste = normalisiereBedingungen(cs?.zahlungsbedingungen)
  if (liste.length) return liste
  return normalisiereBedingungen([{ id: 'standard', name: 'Standard', zielTage: cs?.default_zahlungsziel_tage ?? 14, skontoProzent: cs?.default_skonto_prozent ?? 0, skontoTage: cs?.default_skonto_tage ?? 0, text: cs?.default_zahlungstext ?? '', standard: true }])
}

/** Die gewünschte Bedingung; unbekannte oder leere id → Standard. */
export function waehleBedingung(liste: Zahlungsbedingung[], id: string | null | undefined): Zahlungsbedingung | null {
  return liste.find((b) => b.id === id) ?? liste.find((b) => b.standard) ?? liste[0] ?? null
}

/** Kurzbeschreibung für Auswahllisten, z. B. „14 Tage netto“ oder „30 Tage, 2 % Skonto bei Zahlung in 10 Tagen“. */
export function bedingungKurz(b: Zahlungsbedingung): string {
  const ziel = b.zielTage === 0 ? 'sofort fällig' : `${b.zielTage} Tage`
  return b.skontoProzent > 0 && b.skontoTage > 0 ? `${ziel}, ${String(b.skontoProzent).replace('.', ',')} % Skonto bei Zahlung in ${b.skontoTage} Tagen` : `${ziel} netto`
}

/** Skonto-Angabe für eine Rechnung: Frist-Datum, Skontobetrag und Zahlbetrag; null ohne Skonto. */
export function skontoAngabe(bruttoEur: number, rechnungsdatumIso: string, skontoProzent: unknown, skontoTage: unknown): { bisIso: string; skontoEur: number; zahlbetragEur: number; prozent: number } | null {
  const p = Number(skontoProzent), t = Math.round(Number(skontoTage))
  if (!(p > 0) || !(t > 0) || !(bruttoEur > 0) || !/^\d{4}-\d{2}-\d{2}/.test(rechnungsdatumIso)) return null
  const d = new Date(rechnungsdatumIso.slice(0, 10) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + t)
  const skontoEur = Math.round(bruttoEur * p) / 100
  return { bisIso: d.toISOString().slice(0, 10), skontoEur, zahlbetragEur: Math.round((bruttoEur - skontoEur) * 100) / 100, prozent: p }
}
