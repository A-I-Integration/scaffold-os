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
