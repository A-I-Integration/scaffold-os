// Änderungsprotokoll: wer hat wann was geändert (Kunden, Baustellen, Angebote, Rechnungen).
// Quelle: Tabelle aenderungsprotokoll (supabase/phase-223 und phase-229). Gespeichert werden nur Feldnamen, keine Inhalte.

export const PROTOKOLL_TABELLEN: Record<string, string> = {
  customers: 'Kunde',
  projects: 'Baustelle / Anfrage',
  invoices: 'Rechnung',
  freie_angebote: 'Angebot',
  fremd_angebote: 'Fremdangebot',
  employees: 'Mitarbeiter',
  profiles: 'Zugang',
}
export const AKTION_LABEL: Record<string, string> = { angelegt: 'angelegt', geaendert: 'geändert', geloescht: 'gelöscht' }

/** Felder, die das System selbst setzt und die nichts Eigenes bedeuten. */
const TECHNISCH = new Set(['zuletzt_bearbeitet_von', 'zuletzt_bearbeitet_am', 'updated_at', 'geaendert_am', 'created_at'])

const FELD_LABEL: Record<string, string> = {
  name: 'Name', contact_person: 'Ansprechpartner', email: 'E-Mail', phone: 'Telefon', street: 'Straße', zip: 'PLZ', city: 'Ort', notes: 'Notizen',
  is_active: 'Aktiv', adresse: 'Adresse', data: 'Projektdaten', status: 'Status', dispo_phase: 'Phase', archived: 'Archiv', customer_id: 'Kunde',
  invoice_number: 'Rechnungsnummer', invoice_date: 'Rechnungsdatum', due_date: 'Fälligkeit', invoice_type: 'Rechnungsart', leistungsdatum: 'Leistungsdatum',
  nummer: 'Nummer', role: 'Rolle', full_name: 'Name', hourly_rate: 'Stundensatz', positionen: 'Positionen', betrag: 'Betrag',
}

export interface ProtokollZeile { id: number; zeit: string; user_id: string | null; tabelle: string; aktion: string; datensatz_id: string | null; felder: string[] | null }
export interface ProtokollEintrag { id: number; zeit: string; wer: string; tabelle: string; art: string; aktion: string; datensatzId: string; datensatzName: string; felder: string[] }

export const feldLabel = (f: string) => FELD_LABEL[f] ?? f.replace(/_/g, ' ')

/** Lesbare Feldliste ohne technische Felder; leer, wenn nur Technisches geändert wurde. */
export function sichtbareFelder(felder: string[] | null | undefined): string[] {
  const aus = (felder ?? []).filter((f) => typeof f === 'string' && f && !TECHNISCH.has(f)).map(feldLabel)
  return Array.from(new Set(aus))
}

/** Baut die Anzeigezeile. Reine Technik-Änderungen ohne Inhalt werden verworfen (null). */
export function baueEintrag(z: ProtokollZeile, wer: string, name: string): ProtokollEintrag | null {
  if (!(z.tabelle in PROTOKOLL_TABELLEN)) return null
  const felder = sichtbareFelder(z.felder)
  if (z.aktion === 'geaendert' && felder.length === 0) return null
  return { id: z.id, zeit: z.zeit, wer: wer || 'Unbekannt (System oder Kundenseite)', tabelle: z.tabelle, art: PROTOKOLL_TABELLEN[z.tabelle], aktion: AKTION_LABEL[z.aktion] ?? z.aktion, datensatzId: z.datensatz_id ?? '', datensatzName: name, felder }
}

/** Eine Zeile Text: „angelegt“ oder „geändert: Adresse, E-Mail“. */
export const eintragText = (e: ProtokollEintrag) => (e.aktion === 'geändert' && e.felder.length ? `geändert: ${e.felder.join(', ')}` : e.aktion)

export function zeitDe(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })
}
