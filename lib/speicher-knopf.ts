// Einheitlicher Zustand des Speichern-Knopfes: blau = nichts geändert, orange = ungespeicherte Änderungen,
// grün = gerade gespeichert, solange danach nichts mehr geändert wurde.
export type SpeicherKnopf = { text: string; klasse: string; zustand: 'arbeit' | 'geaendert' | 'gespeichert' | 'normal' }

export function speicherKnopf(geaendert: boolean, gespeichert: boolean, arbeit: string): SpeicherKnopf {
  if (arbeit) return { text: arbeit, zustand: 'arbeit', klasse: 'bg-blue-600 hover:bg-blue-700' }
  if (geaendert) return { text: 'Speichern', zustand: 'geaendert', klasse: 'bg-orange-500 hover:bg-orange-600' }
  if (gespeichert) return { text: '✓ Gespeichert', zustand: 'gespeichert', klasse: 'bg-green-700 hover:bg-green-800' }
  return { text: 'Speichern', zustand: 'normal', klasse: 'bg-blue-600 hover:bg-blue-700' }
}
