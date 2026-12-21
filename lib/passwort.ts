// Startpasswort für neue Zugänge: zufällig aus dem Zufallsgenerator des Systems (nicht Math.random, das vorhersagbar ist).
// Ohne leicht verwechselbare Zeichen (0/O, 1/l/I). Rejection Sampling, damit alle Zeichen gleich wahrscheinlich sind.

const ZEICHEN = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function zufallsPasswort(laenge = 12): string {
  const grenze = 256 - (256 % ZEICHEN.length)
  let pw = ''
  while (pw.length < laenge) {
    const bytes = new Uint8Array(laenge * 2)
    crypto.getRandomValues(bytes)
    for (const b of bytes) {
      if (b < grenze && pw.length < laenge) pw += ZEICHEN[b % ZEICHEN.length]
    }
  }
  return pw
}

// ---------- Passwort eines bestehenden Zugangs neu setzen (nur Admin) ----------
/** Rollen, deren Passwort auch die Disposition neu setzen darf (nie Admin, Disposition oder externe Zugänge, sonst könnte sich die Disposition Admin-Rechte holen). */
export const DISPO_DARF_PASSWORT_SETZEN = ['mitarbeiter', 'lager', 'bauleiter'] as const
/** Darf `aufruferRolle` das Passwort eines Zugangs mit der Rolle `zielRolle` neu setzen? Admin: alle; Disposition: nur Mitarbeiter, Lager, Bauleitung. */
export function darfPasswortSetzen(aufruferRolle: string, zielRolle: string | null | undefined): boolean {
  if (aufruferRolle === 'admin') return true
  if (aufruferRolle === 'disponent') return (DISPO_DARF_PASSWORT_SETZEN as readonly string[]).includes(zielRolle || '')
  return false
}
export const PASSWORT_MIN = 8
/** bcrypt wertet höchstens 72 Bytes aus; längere Passwörter würden still abgeschnitten. */
export const PASSWORT_MAX_BYTES = 72
export function pruefeNeuesPasswort(pw: unknown): { ok: true; passwort: string } | { ok: false; fehler: string } {
  if (typeof pw !== 'string' || !pw) return { ok: false, fehler: 'Bitte ein neues Passwort eingeben.' }
  if (pw !== pw.trim()) return { ok: false, fehler: 'Das Passwort darf nicht mit einem Leerzeichen beginnen oder enden.' }
  if ([...pw].length < PASSWORT_MIN) return { ok: false, fehler: `Das Passwort braucht mindestens ${PASSWORT_MIN} Zeichen.` }
  if (new TextEncoder().encode(pw).length > PASSWORT_MAX_BYTES) return { ok: false, fehler: 'Das Passwort ist zu lang (höchstens 72 Zeichen).' }
  return { ok: true, passwort: pw }
}
