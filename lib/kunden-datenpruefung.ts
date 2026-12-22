// ============================================================
// SCAFFOLD OS – Daten prüfen: Korrekturvorschläge für gespeicherte Kunden
//
// Prüft den vorhandenen Kundenstamm mit denselben Regeln wie die Eingabe
// (Telefon, E-Mail, PLZ). Ein Befund mit „vorschlag“ lässt sich mit einem
// Klick übernehmen, einer ohne ist nur ein Hinweis zum Nacharbeiten.
// Nichts wird automatisch geändert. Geprüft wird nur, ob die Angabe
// formal stimmig ist, nicht ob eine Adresse oder Nummer wirklich existiert.
// ============================================================

import { emailGueltig, formatiereTelefon, plzGueltig, telefonGueltig } from '@/lib/kunden-stammdaten'

export interface DatenKunde {
  id: string
  name: string
  email?: string | null
  rechnungs_email?: string | null
  phone?: string | null
  mobil?: string | null
  street?: string | null
  hausnummer?: string | null
  zip?: string | null
  city?: string | null
  land?: string | null
  is_active?: boolean | null
}

export type BefundFeld = 'name' | 'email' | 'rechnungs_email' | 'phone' | 'mobil' | 'zip' | 'street' | 'city' | 'kontakt'

export interface Befund {
  /** eindeutig je Kunde und Feld */
  id: string
  kundeId: string
  kundeName: string
  feld: BefundFeld
  label: string
  aktuell: string
  /** neuer Wert zum Übernehmen; fehlt er, ist es nur ein Hinweis */
  vorschlag?: string
  grund: string
}

const LABEL: Record<BefundFeld, string> = {
  name: 'Name', email: 'E-Mail', rechnungs_email: 'Rechnungs-E-Mail', phone: 'Telefon', mobil: 'Mobil', zip: 'PLZ', street: 'Straße', city: 'Ort', kontakt: 'Kontakt',
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '')

function mailVorschlag(roh: string): string {
  return roh.trim().replace(/^mailto:/i, '').replace(/^<|>$/g, '').replace(/\s+/g, '').toLowerCase()
}

export function pruefeKunde(k: DatenKunde): Befund[] {
  if (k.is_active === false) return []
  const aus: Befund[] = []
  const neu = (feld: BefundFeld, aktuell: string, grund: string, vorschlag?: string) =>
    aus.push({ id: `${k.id}:${feld}`, kundeId: k.id, kundeName: k.name || '(ohne Name)', feld, label: LABEL[feld], aktuell, grund, ...(vorschlag !== undefined ? { vorschlag } : {}) })

  const name = text(k.name)
  const nameSauber = name.replace(/\s+/g, ' ').trim()
  if (name && nameSauber && nameSauber !== name) neu('name', name, 'Überflüssige Leerzeichen', nameSauber)

  for (const feld of ['email', 'rechnungs_email'] as const) {
    const roh = text(k[feld])
    if (!roh.trim()) continue
    const v = mailVorschlag(roh)
    if (v !== roh && emailGueltig(v)) neu(feld, roh, 'Leerzeichen oder Großbuchstaben', v)
    else if (!emailGueltig(roh)) neu(feld, roh, 'Die Adresse ist formal ungültig')
  }

  for (const feld of ['phone', 'mobil'] as const) {
    const roh = text(k[feld])
    if (!roh.trim()) continue
    if (!telefonGueltig(roh)) { neu(feld, roh, 'Die Nummer hat zu wenige oder zu viele Ziffern'); continue }
    const f = formatiereTelefon(roh, k.land || 'Deutschland')
    if (f && f !== roh.trim() && f.startsWith('+')) neu(feld, roh, 'Einheitliche Schreibweise mit Ländervorwahl', f)
  }

  const zip = text(k.zip)
  if (zip.trim() && !plzGueltig(zip, k.land || 'Deutschland')) {
    const ohne = zip.replace(/\s+/g, '')
    if (plzGueltig(ohne, k.land || 'Deutschland')) neu('zip', zip, 'Leerzeichen in der PLZ', ohne)
    else neu('zip', zip, 'Die PLZ passt nicht zum Land')
  }
  if (zip.trim() && !text(k.city).trim()) neu('city', '', 'Zur PLZ fehlt der Ort')
  if (!zip.trim() && text(k.city).trim()) neu('zip', '', 'Zum Ort fehlt die PLZ')

  const street = text(k.street).trim()
  if (street && !text(k.hausnummer).trim() && !/\d/.test(street) && !/^postfach/i.test(street)) neu('street', street, 'Hausnummer fehlt vermutlich')

  if (!text(k.email).trim() && !text(k.rechnungs_email).trim() && !text(k.phone).trim() && !text(k.mobil).trim()) neu('kontakt', '', 'Weder E-Mail noch Telefon hinterlegt')

  return aus
}

export function pruefeAlle(kunden: DatenKunde[]): Befund[] {
  return kunden.flatMap(pruefeKunde)
}

/** Vorschläge je Kunde zusammenfassen, für eine Änderung je Kunde */
export function aenderungenJeKunde(befunde: Befund[]): Map<string, Record<string, string>> {
  const m = new Map<string, Record<string, string>>()
  for (const b of befunde) {
    if (b.vorschlag === undefined) continue
    m.set(b.kundeId, { ...(m.get(b.kundeId) ?? {}), [b.feld]: b.vorschlag })
  }
  return m
}
