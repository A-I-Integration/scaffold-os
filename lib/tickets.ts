// ============================================================
// SCAFFOLD OS – Tickets & Störungen: reine Logik (Prüfung, Sortierung, Texte)
// Tabelle: tickets / ticket_verlauf (SQL phase-247). Von der API-Route und der Seite gemeinsam genutzt.
// ============================================================

export const TICKET_ARTEN = [
  { id: 'stoerung', label: 'Störung' },
  { id: 'reklamation', label: 'Reklamation' },
  { id: 'schaden', label: 'Schaden' },
  { id: 'anfrage', label: 'Anfrage' },
  { id: 'sonstiges', label: 'Sonstiges' },
] as const
export const TICKET_PRIOS = [
  { id: 'niedrig', label: 'Niedrig' },
  { id: 'normal', label: 'Normal' },
  { id: 'hoch', label: 'Hoch' },
  { id: 'dringend', label: 'Dringend' },
] as const
export const TICKET_STATI = [
  { id: 'offen', label: 'Offen' },
  { id: 'in_bearbeitung', label: 'In Bearbeitung' },
  { id: 'wartet', label: 'Wartet auf Rückmeldung' },
  { id: 'erledigt', label: 'Erledigt' },
] as const

export type TicketArt = (typeof TICKET_ARTEN)[number]['id']
export type TicketPrio = (typeof TICKET_PRIOS)[number]['id']
export type TicketStatus = (typeof TICKET_STATI)[number]['id']

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ARTEN = new Set<string>(TICKET_ARTEN.map((a) => a.id))
const PRIOS = new Set<string>(TICKET_PRIOS.map((p) => p.id))
const STATI = new Set<string>(TICKET_STATI.map((s) => s.id))

export const artLabel = (id: string) => TICKET_ARTEN.find((a) => a.id === id)?.label ?? id
export const prioLabel = (id: string) => TICKET_PRIOS.find((p) => p.id === id)?.label ?? id
export const statusLabel = (id: string) => TICKET_STATI.find((s) => s.id === id)?.label ?? id

/** „T-0012“ */
export function ticketNummer(nr: number | string | null | undefined): string {
  const n = Number(nr)
  return Number.isFinite(n) && n > 0 ? `T-${String(Math.trunc(n)).padStart(4, '0')}` : 'T-?'
}

/** Echtes Kalenderdatum JJJJ-MM-TT? */
export function istDatum(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T12:00:00Z')
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

export type NeuesTicket = {
  titel: string
  beschreibung: string | null
  art: TicketArt
  prioritaet: TicketPrio
  kunde_id: string | null
  bezug_label: string | null
  zugewiesen_an: string | null
  faellig: string | null
}

const leer = (v: unknown) => v === undefined || v === null || String(v).trim() === ''

/** Prüft die Eingabe für ein neues Ticket. */
export function pruefeNeuesTicket(roh: unknown): { ok: true; daten: NeuesTicket } | { ok: false; fehler: string } {
  const b = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const titel = String(b.titel ?? '').trim()
  if (titel.length < 3) return { ok: false, fehler: 'Bitte einen Titel mit mindestens 3 Zeichen eingeben.' }
  if (titel.length > 200) return { ok: false, fehler: 'Der Titel ist zu lang (höchstens 200 Zeichen).' }
  const beschreibung = String(b.beschreibung ?? '').trim()
  if (beschreibung.length > 4000) return { ok: false, fehler: 'Die Beschreibung ist zu lang (höchstens 4000 Zeichen).' }
  const art = leer(b.art) ? 'sonstiges' : String(b.art)
  if (!ARTEN.has(art)) return { ok: false, fehler: 'Die Art ist ungültig.' }
  const prio = leer(b.prioritaet) ? 'normal' : String(b.prioritaet)
  if (!PRIOS.has(prio)) return { ok: false, fehler: 'Die Priorität ist ungültig.' }
  if (!leer(b.kunde_id) && !UUID.test(String(b.kunde_id))) return { ok: false, fehler: 'Der Kunde ist ungültig.' }
  if (!leer(b.zugewiesen_an) && !UUID.test(String(b.zugewiesen_an))) return { ok: false, fehler: 'Die zuständige Person ist ungültig.' }
  if (!leer(b.faellig) && !istDatum(String(b.faellig).trim())) return { ok: false, fehler: 'Das Fälligkeitsdatum ist ungültig.' }
  const bezug = String(b.bezug_label ?? '').trim()
  if (bezug.length > 200) return { ok: false, fehler: 'Der Bezug ist zu lang (höchstens 200 Zeichen).' }
  return {
    ok: true,
    daten: {
      titel,
      beschreibung: beschreibung || null,
      art: art as TicketArt,
      prioritaet: prio as TicketPrio,
      kunde_id: leer(b.kunde_id) ? null : String(b.kunde_id),
      bezug_label: bezug || null,
      zugewiesen_an: leer(b.zugewiesen_an) ? null : String(b.zugewiesen_an),
      faellig: leer(b.faellig) ? null : String(b.faellig).trim(),
    },
  }
}

export type TicketAenderung = Partial<{
  status: TicketStatus
  prioritaet: TicketPrio
  zugewiesen_an: string | null
  faellig: string | null
}>

/** Prüft eine Änderung an einem bestehenden Ticket. Nur diese vier Felder sind änderbar, alles andere wird ignoriert. */
export function pruefeAenderung(roh: unknown): { ok: true; patch: TicketAenderung } | { ok: false; fehler: string } {
  const b = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const patch: TicketAenderung = {}
  if (b.status !== undefined) {
    if (!STATI.has(String(b.status))) return { ok: false, fehler: 'Der Status ist ungültig.' }
    patch.status = String(b.status) as TicketStatus
  }
  if (b.prioritaet !== undefined) {
    if (!PRIOS.has(String(b.prioritaet))) return { ok: false, fehler: 'Die Priorität ist ungültig.' }
    patch.prioritaet = String(b.prioritaet) as TicketPrio
  }
  if (b.zugewiesen_an !== undefined) {
    if (leer(b.zugewiesen_an)) patch.zugewiesen_an = null
    else if (UUID.test(String(b.zugewiesen_an))) patch.zugewiesen_an = String(b.zugewiesen_an)
    else return { ok: false, fehler: 'Die zuständige Person ist ungültig.' }
  }
  if (b.faellig !== undefined) {
    if (leer(b.faellig)) patch.faellig = null
    else if (istDatum(String(b.faellig).trim())) patch.faellig = String(b.faellig).trim()
    else return { ok: false, fehler: 'Das Fälligkeitsdatum ist ungültig.' }
  }
  if (Object.keys(patch).length === 0) return { ok: false, fehler: 'Keine Änderung angegeben.' }
  return { ok: true, patch }
}

/** Prüft einen Kommentar im Verlauf. */
export function pruefeKommentar(roh: unknown): { ok: true; text: string } | { ok: false; fehler: string } {
  const t = String(roh ?? '').trim()
  if (!t) return { ok: false, fehler: 'Bitte einen Kommentar eingeben.' }
  if (t.length > 2000) return { ok: false, fehler: 'Der Kommentar ist zu lang (höchstens 2000 Zeichen).' }
  return { ok: true, text: t }
}

export type TicketFrist = 'erledigt' | 'ueberfaellig' | 'heute' | 'offen'

/** Fristlage; `heute` als JJJJ-MM-TT (Berlin). */
export function ticketFrist(t: { status: string; faellig: string | null }, heute: string): TicketFrist {
  if (t.status === 'erledigt') return 'erledigt'
  if (!t.faellig) return 'offen'
  if (t.faellig < heute) return 'ueberfaellig'
  if (t.faellig === heute) return 'heute'
  return 'offen'
}

const PRIO_RANG: Record<string, number> = { dringend: 0, hoch: 1, normal: 2, niedrig: 3 }

/** Offene zuerst; dann Priorität, dann Fälligkeit (ohne Datum zuletzt), dann neueste Nummer zuerst. */
export function sortiereTickets<T extends { status: string; prioritaet: string; faellig: string | null; ticket_nr: number }>(liste: T[]): T[] {
  return [...liste].sort((a, b) => {
    const ea = a.status === 'erledigt' ? 1 : 0
    const eb = b.status === 'erledigt' ? 1 : 0
    if (ea !== eb) return ea - eb
    const pa = PRIO_RANG[a.prioritaet] ?? 2
    const pb = PRIO_RANG[b.prioritaet] ?? 2
    if (pa !== pb) return pa - pb
    if (a.faellig !== b.faellig) {
      if (!a.faellig) return 1
      if (!b.faellig) return -1
      return a.faellig < b.faellig ? -1 : 1
    }
    return b.ticket_nr - a.ticket_nr
  })
}

/** Text für den Verlauf bei einer Statusänderung. */
export const statusVerlaufText = (alt: string, neu: string) => `Status: ${statusLabel(alt)} → ${statusLabel(neu)}`
/** Text für den Verlauf bei geänderter Priorität. */
export const prioVerlaufText = (alt: string, neu: string) => `Priorität: ${prioLabel(alt)} → ${prioLabel(neu)}`
