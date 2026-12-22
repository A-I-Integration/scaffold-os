// ============================================================
// SCAFFOLD OS – Telefonnummern vergleichen (Anrufer-Erkennung)
// Macht aus +49 (0) 65 02 99 42 20, 0049 6502 994220 und 06502/994220 denselben Schlüssel (6502994220).
// ============================================================

/** Nur die Ziffern ohne Landesvorwahl 49 und ohne führende Null. Leer, wenn es keine brauchbare Nummer ist. */
export function telefonSchluessel(nr: string | null | undefined): string {
  let z = String(nr ?? '').replace(/\D/g, '')
  if (z.startsWith('00')) z = z.slice(2)
  if (z.startsWith('49')) z = z.slice(2)
  z = z.replace(/^0+/, '')
  return z.length >= 5 ? z : ''
}

export function gleicheNummer(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = telefonSchluessel(a)
  return x !== '' && x === telefonSchluessel(b)
}
