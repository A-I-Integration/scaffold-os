// SCAFFOLD OS – Serienbrief an Mitarbeiter (firmeninterner Schriftverkehr)
// Ein Text mit Platzhaltern, der für jeden gewählten Zugang einmal ausgefüllt wird.

import { bereinigeBenutzername, loginKennung } from '@/lib/benutzername'

export const PLATZHALTER = ['Name', 'Benutzername', 'Passwort', 'Firma', 'Datum', 'Adresse'] as const
export type Platzhalter = (typeof PLATZHALTER)[number]

export const STANDARD_BETREFF = 'Neue Zeiterfassung: Deine Zugangsdaten'
export const STANDARD_TEXT = `Hallo {{Name}},

ab sofort erfassen wir Arbeitszeiten, Touren und Berichte in unserer neuen Software.

So meldest du dich an:
1. Öffne {{Adresse}} im Browser, am Handy am besten als Lesezeichen auf dem Startbildschirm.
2. Benutzername: {{Benutzername}}
3. Passwort: {{Passwort}}

Bitte ändere das Passwort nach der ersten Anmeldung. Bei Fragen melde dich einfach bei uns.

Viele Grüße
{{Firma}}`

const norm = (s: string) => s.trim().toLowerCase()

/** Namen aller {{…}}-Platzhalter im Text */
export function platzhalterIn(text: string): string[] {
  return Array.from(text.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)).map((m) => m[1])
}
export function enthaelt(text: string, name: Platzhalter): boolean {
  return platzhalterIn(text).some((p) => norm(p) === norm(name))
}
/** Platzhalter, die es nicht gibt (Tippfehler), damit kein „{{Namee}}“ im Brief landet */
export function unbekannte(text: string): string[] {
  const bekannt = PLATZHALTER.map(norm)
  return Array.from(new Set(platzhalterIn(text).filter((p) => !bekannt.includes(norm(p)))))
}

export type Werte = Partial<Record<Platzhalter, string>>

/** Setzt die Werte ein; fehlt ein Wert, bleibt der Platzhalter sichtbar stehen. */
export function fuelle(text: string, werte: Werte): string {
  return text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (alles, name: string) => {
    const k = PLATZHALTER.find((p) => norm(p) === norm(name))
    const w = k ? werte[k] : undefined
    return w === undefined || w === '' ? alles : w
  })
}

export interface MitarbeiterOhneZugang { id: string; first_name: string | null; last_name: string | null; email: string | null; status: string; user_id: string | null; home_address?: string | null }

/** Mitarbeiter, für die es noch keinen Zugang gibt und die noch aktiv sind. */
export function ohneZugang(liste: MitarbeiterOhneZugang[]): MitarbeiterOhneZugang[] {
  return liste.filter((e) => !e.user_id && e.status === 'active' && `${e.first_name || ''}${e.last_name || ''}`.trim() !== '')
}
export const mitarbeiterName = (e: Pick<MitarbeiterOhneZugang, 'first_name' | 'last_name'>): string => `${e.first_name || ''} ${e.last_name || ''}`.trim()

/**
 * Login-Kennung für einen neuen Zugang: hat der Mitarbeiter eine E-Mail, ist es diese; sonst ein Benutzername aus Vor- und Nachname
 * („max.mustermann“). Ist die Kennung schon vergeben, zählt `versuch` hoch („max.mustermann2“).
 */
export function kennungFuerMitarbeiter(e: Pick<MitarbeiterOhneZugang, 'first_name' | 'last_name' | 'email'>, versuch = 0): string {
  const mail = (e.email || '').trim()
  if (versuch === 0 && mail.includes('@')) return mail
  const basis = bereinigeBenutzername(`${e.first_name || ''} ${e.last_name || ''}`)
  if (!basis) return ''
  return loginKennung(versuch > 1 ? `${basis}${versuch}` : basis)
}
