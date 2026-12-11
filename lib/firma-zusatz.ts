// ============================================================
// SCAFFOLD OS – Zusätzliche Firmenangaben: zweite Bankverbindung und weitere Steuernummer (reine Logik)
//
// Betriebe mit zwei Konten oder mit Tätigkeit im Ausland (z. B. Luxemburg) brauchen auf Rechnung und Angebot
// eine zweite Bankverbindung und eine weitere Steuer- bzw. USt-IdNr. Beide Angaben sind freiwillig; ist nichts
// eingetragen, bleibt die Fußzeile genau wie bisher.
//
// Felder im Firmenprofil (company_settings): bank2_name, bank2_iban, bank2_bic, steuer_zusatz_label, steuer_zusatz_nr (SQL phase-155);
// fax, handelsregister, geschaeftsfuehrer für die Fußzeile (SQL phase-198)
// ============================================================

export const ZUSATZ_FELDER = ['bank2_name', 'bank2_iban', 'bank2_bic', 'steuer_zusatz_label', 'steuer_zusatz_nr', 'fax', 'handelsregister', 'geschaeftsfuehrer'] as const
export type ZusatzFeld = typeof ZUSATZ_FELDER[number]
export const STEUER_ZUSATZ_VORGABE = 'Weitere Steuer-Nr.'

type Firma = Record<string, unknown> | null | undefined
const t = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** „Steuer-Nr. … • USt-IdNr. … • USt-IdNr. Luxemburg LU…“ – die weitere Nummer steht hinter den deutschen. */
export function steuerZeile(cs: Firma, trenner = ' • '): string {
  const c = cs ?? {}
  const zusatz = t(c.steuer_zusatz_nr) ? `${t(c.steuer_zusatz_label) || STEUER_ZUSATZ_VORGABE} ${t(c.steuer_zusatz_nr)}` : ''
  return [t(c.steuer_nr) ? 'Steuer-Nr. ' + t(c.steuer_nr) : '', t(c.ust_id) ? 'USt-IdNr. ' + t(c.ust_id) : '', zusatz].filter(Boolean).join(trenner)
}
/** Zweite Bankverbindung als eigene Zeile; leer, solange keine zweite IBAN eingetragen ist. */
export function bank2Zeile(cs: Firma, trenner = ' • ', mitBic = true): string {
  const c = cs ?? {}
  if (!t(c.bank2_iban)) return ''
  return [t(c.bank2_name), 'IBAN ' + t(c.bank2_iban), mitBic && t(c.bank2_bic) ? 'BIC ' + t(c.bank2_bic) : ''].filter(Boolean).join(trenner)
}

/** Meldet die Datenbank, dass eine der neuen Spalten noch fehlt (SQL phase-155 nicht ausgeführt)? */
export function zusatzSpalteFehlt(fehlertext: string): boolean {
  return ZUSATZ_FELDER.some((f) => fehlertext.includes(f)) && /(column|schema cache|PGRST204|42703)/i.test(fehlertext)
}
/** Dieselben Werte ohne die neuen Felder – damit das übrige Firmenprofil auch vor der SQL gespeichert werden kann. */
export function ohneZusatz<T extends Record<string, unknown>>(werte: T): T {
  const aus = { ...werte }
  for (const f of ZUSATZ_FELDER) delete (aus as Record<string, unknown>)[f]
  return aus
}
