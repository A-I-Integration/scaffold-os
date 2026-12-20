// ============================================================
// SCAFFOLD OS – Gesprächs- und Telefonnotizen je Kunde (reine Logik, ohne Datenbank)
//
// Jede Notiz ist ein eigener Eintrag mit Datum, Art, Verfasser und optionaler Zuordnung zu
// Baustelle und Ansprechpartner. Das freie Notizfeld am Kunden bleibt daneben bestehen.
// ============================================================

export const NOTIZ_ARTEN = ['telefon', 'gespraech', 'termin', 'sonstiges'] as const
export type NotizArt = (typeof NOTIZ_ARTEN)[number]

export const NOTIZ_ART_LABEL: Record<NotizArt, string> = {
  telefon: 'Telefonat',
  gespraech: 'Gespräch',
  termin: 'Termin vor Ort',
  sonstiges: 'Sonstiges',
}

export const NOTIZ_TEXT_MAX = 4000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface KundenNotiz {
  id: string
  customer_id: string
  project_id: string | null
  kontakt_id: string | null
  art: NotizArt
  datum: string
  text: string
  verfasser_id: string | null
  verfasser_name: string | null
  created_at: string
  updated_at: string
}

export interface NotizEingabe {
  art: NotizArt
  datum: string
  text: string
  project_id: string | null
  kontakt_id: string | null
}

/**
 * Prüft die Eingabe einer Notiz (neu oder geändert). Liefert die bereinigten Werte oder einen Fehlertext.
 * `jetzt` ist das Datum, das gilt, wenn keines angegeben ist.
 */
export function pruefeNotiz(b: unknown, jetzt: string): { ok: true; wert: NotizEingabe } | { ok: false; fehler: string } {
  if (!b || typeof b !== 'object') return { ok: false, fehler: 'Ungültige Anfrage.' }
  const o = b as Record<string, unknown>
  const text = String(o.text ?? '').replace(/\r\n/g, '\n').trim()
  if (!text) return { ok: false, fehler: 'Die Notiz braucht einen Text.' }
  if (text.length > NOTIZ_TEXT_MAX) return { ok: false, fehler: `Die Notiz ist zu lang (höchstens ${NOTIZ_TEXT_MAX} Zeichen).` }
  const art = String(o.art ?? 'gespraech')
  if (!(NOTIZ_ARTEN as readonly string[]).includes(art)) return { ok: false, fehler: 'Unbekannte Art der Notiz.' }
  let datum = jetzt
  if (o.datum !== undefined && o.datum !== null && String(o.datum).trim() !== '') {
    const d = new Date(String(o.datum))
    if (Number.isNaN(d.getTime())) return { ok: false, fehler: 'Das Datum ist ungültig.' }
    datum = d.toISOString()
  }
  const idOderNull = (v: unknown): string | null | undefined => {
    if (v === undefined || v === null || v === '') return null
    return UUID.test(String(v)) ? String(v) : undefined
  }
  const project_id = idOderNull(o.project_id)
  if (project_id === undefined) return { ok: false, fehler: 'Ungültige Baustellen-ID.' }
  const kontakt_id = idOderNull(o.kontakt_id)
  if (kontakt_id === undefined) return { ok: false, fehler: 'Ungültige Ansprechpartner-ID.' }
  return { ok: true, wert: { art: art as NotizArt, datum, text, project_id, kontakt_id } }
}

/** Datum und Uhrzeit für die Anzeige (de-DE), z. B. „20.12.2026, 14:05“ */
export function notizZeit(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** Wert für <input type="datetime-local"> in lokaler Zeit (ohne Sekunden) */
export function notizFeldwert(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** Notizen nach Datum absteigend; gleiche Zeit → neuere Anlage zuerst */
export function sortiereNotizen<T extends Pick<KundenNotiz, 'datum' | 'created_at'>>(liste: T[]): T[] {
  return [...liste].sort((a, b) => (b.datum.localeCompare(a.datum)) || b.created_at.localeCompare(a.created_at))
}
