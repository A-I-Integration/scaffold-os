// ============================================================
// SCAFFOLD OS – Anmeldung mit Benutzername statt E-Mail
//
// Mitarbeiter ohne Firmen-E-Mail melden sich mit einem Benutzernamen an
// (z. B. „max.mustermann“). Intern ist das eine Kennung auf einer Domain,
// die nur dafür dient und kein Postfach hat: max.mustermann@login.scaffoldos.de.
// Eine Eingabe mit „@“ bleibt unverändert, normale E-Mail-Logins laufen wie bisher.
// Konten mit Benutzername können keine „Passwort vergessen“-Mail erhalten;
// der Admin setzt das Passwort unter Mitarbeiter → Zugänge neu.
// ============================================================

export const LOGIN_DOMAIN = 'login.scaffoldos.de'

const UMLAUTE: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }

/** Benutzername bereinigen: Kleinbuchstaben, Umlaute ausgeschrieben, Leerzeichen als Punkt, nur a–z 0–9 . _ - */
export function bereinigeBenutzername(eingabe: string): string {
  return eingabe
    .trim()
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => UMLAUTE[c])
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
}

/** Kennung für die Anmeldung: E-Mail bleibt E-Mail, ein Benutzername wird zur internen Kennung. Leer, wenn nichts Brauchbares übrig bleibt. */
export function loginKennung(eingabe: string): string {
  const roh = (eingabe || '').trim()
  if (!roh) return ''
  if (roh.includes('@')) return roh
  const name = bereinigeBenutzername(roh)
  return name ? `${name}@${LOGIN_DOMAIN}` : ''
}

export const istBenutzernameKennung = (email: string | null | undefined): boolean =>
  !!email && email.toLowerCase().endsWith(`@${LOGIN_DOMAIN}`)

/** Für die Anzeige: bei Benutzername-Konten ohne die interne Domain. */
export function anzeigeKennung(email: string | null | undefined): string {
  const e = email || ''
  return istBenutzernameKennung(e) ? e.slice(0, e.length - LOGIN_DOMAIN.length - 1) : e
}
