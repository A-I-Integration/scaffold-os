// ============================================================
// SCAFFOLD OS – Versand des Angebots von Hand eintragen (Datum und Weg), z. B. wenn das Angebot über ein
// Kundenportal, per Post oder persönlich zum Kunden geht und nicht aus SCAFFOLD OS per E-Mail.
// Gespeichert in projects.data.angebotVersand = { am: 'JJJJ-MM-TT', weg } zusammen mit angebotsStatus = 'versendet'.
// ============================================================

/** Wege zum Kunden; „E-Mail“ trägt der Versand aus dem Projekt selbst ein */
export const VERSAND_WEGE = ['Kundenportal', 'E-Mail', 'Post', 'Persönlich'] as const
export interface AngebotVersand { am: string; weg: string }

const ISO = /^\d{4}-\d{2}-\d{2}$/
const gueltigesDatum = (s: string) => ISO.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s
export const datumDe = (iso: string) => iso.split('-').reverse().join('.')

/** Liest den Versand-Eintrag aus projects.data; ungültige oder fehlende Werte ergeben null */
export function leseAngebotVersand(d: Record<string, unknown> | null | undefined): AngebotVersand | null {
  const v = d?.angebotVersand
  if (!v || typeof v !== 'object') return null
  const am = String((v as Record<string, unknown>).am ?? '')
  if (!gueltigesDatum(am)) return null
  const weg = String((v as Record<string, unknown>).weg ?? '').trim().slice(0, 40)
  return { am, weg }
}

/** Prüft die Eingabe: gültiges Datum, nicht in der Zukunft, Weg aus der Liste */
export function pruefeVersand(am: string, weg: string, heute: string): { fehler: string } | { wert: AngebotVersand } {
  if (!gueltigesDatum(am)) return { fehler: 'Bitte ein gültiges Datum eintragen.' }
  if (am > heute) return { fehler: 'Das Datum liegt in der Zukunft.' }
  if (!(VERSAND_WEGE as readonly string[]).includes(weg)) return { fehler: 'Bitte den Weg zum Kunden wählen.' }
  return { wert: { am, weg } }
}

/** Text für die Anzeige, z. B. „versendet am 15.12.2026 · Kundenportal“ */
export const versandText = (v: AngebotVersand) => `versendet am ${datumDe(v.am)}${v.weg ? ` · ${v.weg}` : ''}`
