// ============================================================
// SCAFFOLD OS – Rücklauf der Auftragsbestätigung (reine Logik)
// Die Auftragsbestätigung (AB) wird erstellt (data.abErstelltAm), geht an den Kunden (versendet) und kommt unterschrieben zurück.
// Gespeichert in projects.data.abRuecklauf = { versendetAm?, unterschriebenAm? } über /api/auftragsbestaetigung/[projectId] (POST).
// ============================================================
export type AbStand = 'erstellt' | 'versendet' | 'unterschrieben'
export interface AbRuecklauf { stand: AbStand; versendetAm?: string; unterschriebenAm?: string }

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const zeit = (v: unknown): string | undefined => (typeof v === 'string' && v.length >= 10 && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : undefined)

/** Stand der Auftragsbestätigung aus den Projektdaten; null, solange keine AB erstellt wurde. */
export function leseAbRuecklauf(data: unknown): AbRuecklauf | null {
  const d = obj(data)
  if (!zeit(d.abErstelltAm)) return null
  const r = obj(d.abRuecklauf)
  const unterschriebenAm = zeit(r.unterschriebenAm)
  const versendetAm = zeit(r.versendetAm)
  if (unterschriebenAm) return { stand: 'unterschrieben', ...(versendetAm ? { versendetAm } : {}), unterschriebenAm }
  if (versendetAm) return { stand: 'versendet', versendetAm }
  return { stand: 'erstellt' }
}

/** Neuer Wert für data.abRuecklauf oder ein Fehlertext. „erstellt“ nimmt den Rücklauf zurück (z. B. nach versehentlichem Eintrag). */
export function setzeAbRuecklauf(data: unknown, stand: AbStand, jetzt: string): { fehler: string } | { abRuecklauf: Record<string, string> } {
  const bisher = leseAbRuecklauf(data)
  if (!bisher) return { fehler: 'Es gibt noch keine Auftragsbestätigung für dieses Projekt.' }
  if (!['erstellt', 'versendet', 'unterschrieben'].includes(stand)) return { fehler: 'Unbekannter Stand.' }
  if (stand === 'erstellt') return { abRuecklauf: {} }
  if (stand === 'versendet') return { abRuecklauf: { versendetAm: bisher.versendetAm ?? jetzt } }
  return { abRuecklauf: { ...(bisher.versendetAm ? { versendetAm: bisher.versendetAm } : {}), unterschriebenAm: bisher.unterschriebenAm ?? jetzt } }
}

export const AB_STAND_TEXT: Record<AbStand, string> = {
  erstellt: 'Auftragsbestätigung erstellt, noch nicht beim Kunden',
  versendet: 'Auftragsbestätigung beim Kunden, Rücklauf offen',
  unterschrieben: 'Auftragsbestätigung unterschrieben zurück',
}
