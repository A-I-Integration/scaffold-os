// ============================================================
// SCAFFOLD OS – Suche über alle Bereiche (Kunden, Baustellen, Rechnungen)
//
// Reine Logik: welche Rolle was durchsuchen darf, Suchbegriff bereinigen,
// Filter für die Datenbank bauen. Die Rechte folgen den Seitensperren
// (lib/seiten-rollen.ts): Kunden und Rechnungen nur Admin und Disposition,
// Baustellen alle Betriebsrollen. Externe Rollen (z. B. Statiker) bekommen nichts.
// ============================================================

export type SuchBereich = 'kunden' | 'baustellen' | 'rechnungen'

export const SUCH_BEREICHE: readonly SuchBereich[] = ['kunden', 'baustellen', 'rechnungen']

export const SUCH_LABEL: Record<SuchBereich, string> = { kunden: 'Kunden', baustellen: 'Baustellen', rechnungen: 'Rechnungen' }

/** Wer darf welchen Bereich durchsuchen (gleiche Rollen wie die jeweiligen Seiten). */
export const SUCH_ROLLEN: Record<SuchBereich, readonly string[]> = {
  kunden: ['admin', 'disponent'],
  rechnungen: ['admin', 'disponent'],
  baustellen: ['admin', 'disponent', 'bauleiter', 'mitarbeiter'],
}

export const SUCH_MIN_ZEICHEN = 2
export const SUCH_MAX_ZEICHEN = 60
export const SUCH_MAX_TREFFER = 6

export function bereicheFuerRolle(rolle: string | null | undefined): SuchBereich[] {
  if (!rolle) return []
  return SUCH_BEREICHE.filter((b) => SUCH_ROLLEN[b].includes(rolle))
}

/**
 * Macht aus der Eingabe einen sicheren Suchbegriff: Leerraum glätten, Zeichen entfernen,
 * die in Datenbank-Filtern eine Bedeutung haben (Komma, Klammern, Stern, Prozent, Backslash).
 * Leerer String = zu kurz.
 */
export function bereinigeSuchbegriff(roh: unknown): string {
  const s = String(roh ?? '').replace(/[,()*%\\_"'`;:&=?#<>{}|[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SUCH_MAX_ZEICHEN)
  return s.length >= SUCH_MIN_ZEICHEN ? s : ''
}

/** PostgREST-"or"-Filter: Begriff in einer der Spalten (ohne Groß-/Kleinschreibung). */
export function oderFilter(spalten: readonly string[], begriff: string): string {
  const b = encodeURIComponent(`*${begriff}*`)
  return `(${spalten.map((sp) => `${sp}.ilike.${b}`).join(',')})`
}

export const SUCH_SPALTEN: Record<SuchBereich, readonly string[]> = {
  kunden: ['name', 'kundennummer', 'contact_person', 'city', 'email', 'phone'],
  baustellen: ['name', 'adresse'],
  rechnungen: ['invoice_number', 'customer_name'],
}

export interface SuchTreffer { bereich: SuchBereich; id: string; titel: string; zusatz: string; href: string }

const teile = (...t: unknown[]) => t.map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ')

export function trefferAus(bereich: SuchBereich, zeile: Record<string, unknown>): SuchTreffer | null {
  const id = String(zeile.id ?? '')
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  if (bereich === 'kunden') {
    return { bereich, id, titel: String(zeile.name ?? '').trim() || 'Kunde', zusatz: teile(zeile.kundennummer, zeile.city), href: `/kunden/${id}` }
  }
  if (bereich === 'baustellen') {
    const adresse = String(zeile.adresse ?? '').trim()
    return { bereich, id, titel: String(zeile.name ?? '').trim() || 'Baustelle', zusatz: adresse === '(Adresse nachtragen)' ? '' : adresse, href: `/aufmass/cockpit/${id}` }
  }
  return { bereich, id, titel: String(zeile.invoice_number ?? '').trim() || 'Rechnung', zusatz: teile(zeile.customer_name), href: `/rechnungen/${id}` }
}
