// SCAFFOLD OS – Mietangebot direkt aus der Vorschau per Mail senden: Standardtexte und Eingabeprüfung.
// Keine kundenspezifischen Texte; die Signatur hängt der Server an (Einstellungen → Dokumente).

export const MIETANGEBOT_MAIL_ADRESSE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const mietangebotBetreff = (nummer: string): string => `Mietangebot ${nummer}`

export function mietangebotText(ansprechpartner?: string | null): string {
  const anrede = (ansprechpartner || '').trim() ? `Guten Tag ${(ansprechpartner || '').trim()},` : 'Guten Tag,'
  return `${anrede}\n\nanbei erhalten Sie unser Mietangebot als PDF.\n\nBei Fragen melden Sie sich gerne.`
}

/** Fehlertext oder null, wenn die Eingaben zum Senden reichen. */
export function pruefeMietangebotMail(e: { empfaenger: string; betreff: string; text: string; gespeichert: boolean }): string | null {
  if (!e.gespeichert) return 'Bitte die Miete zuerst speichern, damit das Angebot eine Nummer hat.'
  if (!MIETANGEBOT_MAIL_ADRESSE.test(e.empfaenger.trim())) return 'Bitte eine gültige Empfänger-Adresse eingeben.'
  if (!e.betreff.trim()) return 'Bitte einen Betreff eingeben.'
  if (!e.text.trim()) return 'Bitte eine Nachricht eingeben.'
  return null
}
