// Anzeigename der Gegenseite in der Korrespondenzliste: bei abgelegten Mails der Name der Gegenseite, sonst die Empfänger-Adresse.
export function gegenseiteAnzeige(m: { type: string; gegenseite?: string | null; to_email: string }): string {
  return m.type === 'abgelegt' ? (m.gegenseite || m.to_email) : m.to_email
}
