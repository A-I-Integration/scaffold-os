// ============================================================
// SCAFFOLD OS – Terminanfragen: Lead aus der Terminbuchung als Kunde übernehmen (reine Logik)
// Die Terminbuchung holt KEINE Newsletter-Einwilligung ein (nur Datenschutz-Hinweis);
// übernommene Kunden bekommen deshalb nie automatisch eine Einwilligung.
// ============================================================

import { interessenLabels } from './lead-interessen'

export interface LeadTermin {
  id: string
  datum: string
  uhrzeit: string
  art: string
  name: string
  firma: string
  email: string
  telefon: string | null
  nachricht: string | null
  interessen?: string[] | null
  kunde_id?: string | null
  uebernommen_am?: string | null
}

const de = (d: string) => d.split('-').reverse().join('.')

/** Notiztext für die Kundenakte: Termin, Interessen und Nachricht aus der Buchung. */
export function leadNotiz(l: LeadTermin): string {
  const teile = [`Aus Terminbuchung: ${l.art === 'telefon' ? 'Telefonat' : 'Videocall'} am ${de(l.datum)}, ${l.uhrzeit} Uhr.`]
  const interessen = interessenLabels(l.interessen ?? [])
  if (interessen.length) teile.push(`Interessen: ${interessen.join(', ')}.`)
  if (l.nachricht && l.nachricht.trim()) teile.push(`Nachricht: ${l.nachricht.trim()}`)
  return teile.join('\n')
}

/** Felder für POST /api/kunden (Firma = Kundenname, Person = Ansprechpartner). */
export function leadZuKunde(l: LeadTermin): Record<string, string> {
  const k: Record<string, string> = {
    name: l.firma.trim(),
    contact_person: l.name.trim(),
    email: l.email.trim().toLowerCase(),
    notes: leadNotiz(l),
  }
  if (l.telefon && l.telefon.trim()) k.phone = l.telefon.trim()
  return k
}

export type LeadStatus = 'neu' | 'uebernommen'
export const leadStatus = (l: Pick<LeadTermin, 'kunde_id' | 'uebernommen_am'>): LeadStatus =>
  l.kunde_id || l.uebernommen_am ? 'uebernommen' : 'neu'

export const istUuid = (s: unknown): s is string =>
  typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)

/** Neue zuerst, danach nach Termin (jüngster oben). */
export function sortiereLeads<T extends LeadTermin>(liste: T[]): T[] {
  return [...liste].sort((a, b) => {
    const sa = leadStatus(a) === 'neu' ? 0 : 1
    const sb = leadStatus(b) === 'neu' ? 0 : 1
    if (sa !== sb) return sa - sb
    return `${b.datum} ${b.uhrzeit}`.localeCompare(`${a.datum} ${a.uhrzeit}`)
  })
}
