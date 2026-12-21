// Zentrale Rückmeldung nach „Speichern“: Knopftext erkennen und die Antwort des Servers bewerten.

/** Ist das ein Speichern-Knopf? (Speichern, Entwurf speichern, Speichern & weiter …) */
export function istSpeicherText(text: string | null | undefined): boolean {
  return /speicher/i.test((text || '').replace(/\s+/g, ' ').trim()) && !/speicherort/i.test(text || '')
}

/** Schreibende Anfragen, die zu einem Klick auf Speichern gehören können (eigene Seite, keine Anmeldung/Tracking). */
export function istSchreibAnfrage(methode: string, url: string, eigeneHerkunft: string): boolean {
  if (!['POST', 'PATCH', 'PUT'].includes(methode.toUpperCase())) return false
  let u: URL
  try { u = new URL(url, eigeneHerkunft) } catch { return false }
  if (u.origin !== eigeneHerkunft) return false
  return !/^\/(api\/auth|_next|monitoring)\b/.test(u.pathname)
}

export type Rueckmeldung = { ok: boolean; text: string }

/** Bewertet die Antwort: ok nur bei 2xx ohne success:false und ohne error-Text im Body. */
export function bewerteAntwort(status: number, body: unknown): Rueckmeldung {
  const b = (body && typeof body === 'object' ? body : null) as { success?: unknown; error?: unknown } | null
  const fehlerText = b && typeof b.error === 'string' && b.error.trim() ? b.error.trim().slice(0, 240) : ''
  const erfolg = status >= 200 && status < 300 && !(b && b.success === false) && !fehlerText
  if (erfolg) return { ok: true, text: 'Gespeichert' }
  if (fehlerText) return { ok: false, text: fehlerText }
  if (status === 401) return { ok: false, text: 'Die Anmeldung ist abgelaufen. Bitte neu anmelden.' }
  if (status === 403) return { ok: false, text: 'Dafür fehlt die Berechtigung.' }
  return { ok: false, text: `Der Server hat den Fehler ${status} gemeldet.` }
}

export const KEINE_VERBINDUNG = 'Keine Verbindung zum Server. Bitte erneut versuchen.'
