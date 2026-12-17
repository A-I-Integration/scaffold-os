// ============================================================
// SCAFFOLD OS – Status eines Nachunternehmer-Angebots: entwurf → beauftragt → freigemeldet
// Reine Regeln und Mailentwurf (Server und Oberfläche). Versendet wird nie ohne ausdrücklichen Klick.
// ============================================================

export type FremdStatus = 'entwurf' | 'beauftragt' | 'freigemeldet'
export type StatusAktion = 'beauftragen' | 'freimelden' | 'zuruecksetzen'

export const STATUS_TEXT: Record<FremdStatus, string> = { entwurf: 'Entwurf', beauftragt: 'Beauftragt', freigemeldet: 'Freigemeldet' }

/** Neuer Status oder Ablehnungsgrund (Text zum Anzeigen). */
export function naechsterStatus(aktuell: string, aktion: StatusAktion): { ok: true; status: FremdStatus } | { ok: false; fehler: string } {
  if (aktion === 'zuruecksetzen') return aktuell === 'entwurf' ? { ok: false, fehler: 'Das Angebot ist bereits im Entwurf.' } : { ok: true, status: 'entwurf' }
  if (aktion === 'beauftragen') {
    if (aktuell === 'entwurf') return { ok: true, status: 'beauftragt' }
    return { ok: false, fehler: aktuell === 'beauftragt' ? 'Das Angebot ist bereits beauftragt.' : 'Das Angebot ist bereits freigemeldet.' }
  }
  if (aktuell === 'beauftragt') return { ok: true, status: 'freigemeldet' }
  return { ok: false, fehler: aktuell === 'freigemeldet' ? 'Das Angebot ist bereits freigemeldet.' : 'Freimelden geht erst nach der Beauftragung.' }
}

export interface MailEntwurf { betreff: string; nachricht: string }

/** Vorschlag für die Mail an den Nachunternehmer; vollständig änderbar, ohne feste Firmennamen. */
export function mailEntwurf(aktion: 'beauftragen' | 'freimelden', e: { bezeichnung: string; baustelle: string | null; angebotsnummer?: string | null }): MailEntwurf {
  const ort = e.baustelle ? ` auf der Baustelle ${e.baustelle}` : ''
  const ref = e.angebotsnummer ? ` (Ihre Angebotsnummer ${e.angebotsnummer})` : ''
  if (aktion === 'beauftragen') {
    return {
      betreff: `Beauftragung: ${e.bezeichnung}${e.baustelle ? ` – ${e.baustelle}` : ''}`,
      nachricht: `Guten Tag,\n\nhiermit beauftragen wir Ihr Angebot „${e.bezeichnung}“${ref}${ort} zu den angebotenen Konditionen.\n\nBitte bestätigen Sie uns den Auftrag und nennen Sie uns einen Montagetermin.\n\nMit freundlichen Grüßen`,
    }
  }
  return {
    betreff: `Freimeldung: ${e.bezeichnung}${e.baustelle ? ` – ${e.baustelle}` : ''}`,
    nachricht: `Guten Tag,\n\nwir melden die Leistung „${e.bezeichnung}“${ref}${ort} hiermit frei. Bitte stimmen Sie die Demontage mit uns ab.\n\nMit freundlichen Grüßen`,
  }
}

export const MAIL_PRUEFUNG = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Nachunternehmer-Angebote, die noch beauftragt werden können (Status „Entwurf“), neueste zuerst wie geliefert. */
export function nochZuBeauftragen<T extends { status?: string | null }>(liste: readonly T[] | null | undefined): T[] {
  return (liste ?? []).filter((x) => (x.status || 'entwurf') === 'entwurf')
}
