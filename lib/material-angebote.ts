// ============================================================
// SCAFFOLD OS – Material-Angebote (reine Logik): Verkaufs- und Mietangebote in einer Liste.
// Ein Verkauf zählt als Angebot, solange er noch nicht abgerechnet ist (Status Entwurf). „Versendet“ steht im Angebotsstand (angebot_status).
// Eine Miete zählt als Angebot, solange sie Entwurf oder „angeboten“ ist. „Verschickt am“ steht in angeboten_am; der Status der Miete bleibt Entwurf,
// damit sie bearbeitbar bleibt und sich weiter aktivieren lässt.
// ============================================================

export type MaterialAngebotArt = 'verkauf' | 'miete'
export interface MaterialAngebotZeile {
  art: MaterialAngebotArt
  id: string
  nummer: string
  kundeId: string | null
  kunde: string
  datum: string
  netto: number
  /** ISO-Zeitpunkt, an dem das Angebot als verschickt eingetragen wurde; null = noch nicht */
  versendetAm: string | null
  /** Kunde hat angenommen / abgelehnt (Verkauf: angebot_status, Miete: angebot_entscheidung) */
  entscheidung: 'angenommen' | 'abgelehnt' | null
}

export const ART_LABEL: Record<MaterialAngebotArt, string> = { verkauf: 'Verkauf', miete: 'Miete' }

type Roh = Record<string, unknown>
const s = (v: unknown) => (typeof v === 'string' ? v : '')
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }

export function verkaufZuZeile(r: Roh): MaterialAngebotZeile {
  const st = s(r.angebot_status)
  return {
    art: 'verkauf', id: s(r.id), nummer: s(r.nummer), kundeId: s(r.customer_id) || null, kunde: s(r.customer_name),
    datum: s(r.verkaufsdatum) || s(r.created_at).slice(0, 10), netto: n(r.netto),
    versendetAm: st ? (s(r.angebot_versendet_am) || s(r.created_at) || null) : null,
    entscheidung: st === 'angenommen' || st === 'abgelehnt' ? st : null,
  }
}

export function mieteZuZeile(r: Roh): MaterialAngebotZeile {
  return {
    art: 'miete', id: s(r.id), nummer: s(r.nummer), kundeId: s(r.customer_id) || null, kunde: s(r.customer_name),
    datum: s(r.created_at).slice(0, 10), netto: n(r.netto_vorschau),
    versendetAm: s(r.angeboten_am) || null,
    entscheidung: s(r.angebot_entscheidung) === 'angenommen' ? 'angenommen' : s(r.angebot_entscheidung) === 'abgelehnt' ? 'abgelehnt' : null,
  }
}

/** Neueste zuerst; nicht verschickte vor verschickten, damit offene Arbeit oben steht. */
export function sortiereAngebote(l: MaterialAngebotZeile[]): MaterialAngebotZeile[] {
  return [...l].sort((a, b) => (a.versendetAm ? 1 : 0) - (b.versendetAm ? 1 : 0) || b.datum.localeCompare(a.datum) || b.nummer.localeCompare(a.nummer))
}

export function standText(z: MaterialAngebotZeile): string {
  if (z.entscheidung === 'angenommen') return 'Angenommen'
  if (z.entscheidung === 'abgelehnt') return 'Abgelehnt'
  return z.versendetAm ? 'Versendet' : 'Entwurf'
}

/** Link zum Angebot beim Kunden (öffnet den passenden Reiter). */
export function kundenLink(z: MaterialAngebotZeile): string | null {
  if (!z.kundeId) return null
  return z.art === 'verkauf' ? `/kunden/${z.kundeId}?verkauf=${z.id}&tab=angebote` : `/kunden/${z.kundeId}?tab=mvermietung`
}

export function filtereAngebote(l: MaterialAngebotZeile[], q: string, art: MaterialAngebotArt | 'alle'): MaterialAngebotZeile[] {
  const t = q.trim().toLowerCase()
  return l.filter((z) => (art === 'alle' || z.art === art) && (!t || `${z.nummer} ${z.kunde}`.toLowerCase().includes(t)))
}
