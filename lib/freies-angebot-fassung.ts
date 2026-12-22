// ============================================================
// SCAFFOLD OS – Freies Angebot: Stand bei Annahme sichern (reine Logik).
// Ändert das Büro die Positionen, nachdem der Kunde angenommen hat (nachverhandelt), bleibt der Stand bei Annahme in
// freie_angebote.positionen_angebot erhalten: Das Angebots-PDF zeigt weiter diesen Stand, Auftragsbestätigung und Abrechnung nutzen die geänderten Positionen.
// ============================================================
import { rechne, type FreiePosition } from '@/lib/freies-angebot'

/** Muss beim Ändern der Positionen der Stand bei Annahme gesichert werden? Gibt die zu sichernden Positionen zurück, sonst null. */
export function sicherungNoetig(alt: { status?: unknown; positionen?: unknown; positionen_angebot?: unknown } | null | undefined, neuePositionen: unknown): unknown[] | null {
  if (!alt || alt.status !== 'angenommen' || alt.positionen_angebot || !Array.isArray(alt.positionen)) return null
  return JSON.stringify(alt.positionen) === JSON.stringify(neuePositionen) ? null : alt.positionen
}

/** Gesicherte Positionen aus der Antwort der API, sonst null. */
export function leseAngebotsstand(v: unknown): FreiePosition[] | null {
  return Array.isArray(v) && v.length > 0 ? (v as FreiePosition[]) : null
}

/** Vergleich der Nettosummen (Euro): Stand bei Annahme gegen aktuelle Positionen. */
export function nettoVergleich(angebot: FreiePosition[], aktuell: FreiePosition[]): { angebotEur: number; aktuellEur: number } {
  return { angebotEur: rechne(angebot, 0).nettoCent / 100, aktuellEur: rechne(aktuell, 0).nettoCent / 100 }
}
