// SCAFFOLD OS – Serienbrief an Mitarbeiter (firmeninterner Schriftverkehr)
// Ein Text mit Platzhaltern, der für jeden gewählten Zugang einmal ausgefüllt wird.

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
