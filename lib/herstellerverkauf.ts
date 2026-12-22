// ============================================================
// SCAFFOLD OS – Herstellerverkauf (reine Logik): Material direkt vom Hersteller mit Angebotsablauf.
// Ablauf: Entwurf (Angebot erstellen) -> Angebot versendet -> vom Kunden angenommen -> Rechnung. Die Rechnung gibt es erst nach der Annahme.
// Der bisherige Materialverkauf im Lager (art = 'lager') bleibt unverändert und braucht kein Angebot.
// ============================================================

export const ARTEN = ['lager', 'hersteller'] as const
export type VerkaufArt = (typeof ARTEN)[number]
export const ANGEBOT_STATUS = ['versendet', 'angenommen', 'abgelehnt'] as const
export type AngebotStatus = (typeof ANGEBOT_STATUS)[number]
/** null = es wurde noch kein Angebot versendet */
export type AngebotStand = AngebotStatus | null

export const ANGEBOT_TEXT: Record<AngebotStatus, string> = { versendet: 'Angebot versendet', angenommen: 'Vom Kunden angenommen', abgelehnt: 'Vom Kunden abgelehnt' }

/** Unbekannte oder fehlende Art zählt als Lager-Verkauf (Verkäufe vor Phase 192). */
export const artVon = (v: unknown): VerkaufArt => (v === 'hersteller' ? 'hersteller' : 'lager')

/** Text für Liste und Kopfzeile. */
export function verkaufStatusText(art: VerkaufArt, status: string, angebot: AngebotStand): string {
  if (status === 'abgerechnet') return 'Abgerechnet'
  if (status === 'abrechnung') return 'Wird abgerechnet'
  if (art === 'hersteller') return angebot ? ANGEBOT_TEXT[angebot] : 'Entwurf (Angebot noch nicht versendet)'
  return angebot === 'versendet' ? 'Entwurf (Angebot versendet)' : 'Entwurf'
}

/** Rechnung beim Herstellerverkauf erst nach Annahme; beim Lager-Verkauf wie bisher immer. */
export function darfAbrechnen(art: VerkaufArt, angebot: AngebotStand): { ok: true } | { ok: false; grund: string } {
  if (art !== 'hersteller') return { ok: true }
  if (angebot === 'angenommen') return { ok: true }
  if (angebot === 'abgelehnt') return { ok: false, grund: 'Der Kunde hat das Angebot abgelehnt. Bitte zuerst das Angebot wieder öffnen oder den Entwurf verwerfen.' }
  return { ok: false, grund: 'Die Rechnung gibt es erst, wenn der Kunde das Angebot angenommen hat. Bitte zuerst das Angebot versenden und die Annahme eintragen.' }
}

/**
 * Erlaubte Wechsel des Angebotsstands: versenden (auch erneut nach Änderung), annehmen oder ablehnen nur nach dem Versand,
 * eine Entscheidung kann zurückgenommen werden („wieder offen“ = zurück auf versendet). Annahme ohne Versand ist nicht möglich.
 */
export function angebotWechsel(von: AngebotStand, nach: AngebotStatus | 'offen'): { ok: true; neu: AngebotStand } | { ok: false; fehler: string } {
  if (nach === 'versendet') return { ok: true, neu: 'versendet' }
  if (nach === 'offen') {
    if (von === 'angenommen' || von === 'abgelehnt') return { ok: true, neu: 'versendet' }
    return { ok: false, fehler: 'Es gibt keine Entscheidung zurückzunehmen.' }
  }
  if (von === null) return { ok: false, fehler: 'Das Angebot wurde noch nicht versendet. Bitte zuerst versenden.' }
  return { ok: true, neu: nach }
}
