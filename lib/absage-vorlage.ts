// Absageschreiben an einen Anfrager, wenn kein Angebot abgegeben wird. Die Vorlage ist nur ein Vorschlag: Betreff und Text bleiben im Mail-Dialog frei änderbar.

const KOPFZEILE_MAX = 120

/** Betreff „Ihre Anfrage: <Projekt>“; ohne Projektnamen nur „Ihre Anfrage“. Zeilenumbrüche im Namen werden entfernt, die Länge begrenzt. */
export function absageBetreff(projektName?: string | null): string {
  const n = (projektName ?? '').replace(/\s+/g, ' ').trim().slice(0, KOPFZEILE_MAX)
  return n ? `Ihre Anfrage: ${n}` : 'Ihre Anfrage'
}

/** Text des Absageschreibens (höflich, ohne Begründung, ohne Grußformel mit Namen – Signatur kommt vom Absender). */
export function absageText(): string {
  return [
    'Sehr geehrte Damen und Herren,',
    '',
    'vielen Dank für Ihre Anfrage und das damit verbundene Interesse.',
    'Nach sorgfältiger Durchsicht der uns vorliegenden Unterlagen haben wir uns entschieden, kein Angebot abzugeben.',
    'Wir bedanken uns für Ihr Verständnis und wünschen Ihnen für das weitere Vorhaben viel Erfolg.',
    '',
    'Mit freundlichen Grüßen',
  ].join('\n')
}

export function absageVorlage(projektName?: string | null): { betreff: string; text: string } {
  return { betreff: absageBetreff(projektName), text: absageText() }
}
