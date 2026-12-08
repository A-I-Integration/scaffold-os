// Personalnummer (DATEV-Lohn): eigenes Feld am Mitarbeiter; leer = bisheriges Kuerzel aus der Mitarbeiter-ID.
export const PERSONALNUMMER_MAX = 15

/** Prueft die Eingabe. Leer ist erlaubt (dann gilt das Kuerzel). */
export function pruefePersonalnummer(roh: unknown): { ok: true; wert: string | null } | { ok: false; fehler: string } {
  const t = String(roh ?? '').trim()
  if (!t) return { ok: true, wert: null }
  if (t.length > PERSONALNUMMER_MAX) return { ok: false, fehler: `Die Personalnummer darf höchstens ${PERSONALNUMMER_MAX} Zeichen haben.` }
  if (!/^[0-9A-Za-z-]+$/.test(t)) return { ok: false, fehler: 'Die Personalnummer darf nur Ziffern, Buchstaben und Bindestrich enthalten.' }
  return { ok: true, wert: t.toUpperCase() }
}

/** Personalnummer fuer Exporte: eingetragene Nummer, sonst stabiles Kuerzel aus der Mitarbeiter-ID (wie bisher). */
export const pnrVon = (id: string, personalnummer?: string | null): string => {
  const p = String(personalnummer ?? '').trim()
  return p || String(id).replace(/-/g, '').slice(0, 8).toUpperCase()
}

/** Liest Mitarbeiter mit Personalnummer; fehlt die Spalte noch (SQL phase-158), laeuft die Abfrage ohne sie. */
export async function leseMitPersonalnummer<T>(basis: string, lesen: (endpoint: string) => Promise<T[]>): Promise<T[]> {
  try { return await lesen(basis.replace('select=id,', 'select=id,personalnummer,')) } catch { return lesen(basis) }
}
