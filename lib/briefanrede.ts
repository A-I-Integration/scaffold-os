// Briefanrede aus dem Kundenfeld „Anrede“ (Herr, Frau, Familie, Firma …).
// Regel: Nur wenn ein Nachname sicher feststeht, wird persönlich angesprochen. Sonst bleibt es bei der Standardformel.
// Nachname-Quelle: Ansprechpartner; bei Privatkunden ohne Ansprechpartner der Kundenname. Bei Firmen wird nie aus dem Firmennamen geraten.

export const STANDARD_BRIEFANREDE = 'Sehr geehrte Damen und Herren'

export interface BriefanredeEingabe {
  anrede?: string | null
  ansprechpartner?: string | null
  name?: string | null
  kundentyp?: string | null
}

/** Nachname aus „Max Mustermann“, „Dr. Max Mustermann“ oder „Mustermann, Max“. Leer, wenn nichts Sicheres erkennbar ist. */
export function nachnameVon(voll: string | null | undefined): string {
  const t = (voll ?? '').replace(/\s+/g, ' ').trim()
  if (!t || /[<>]/.test(t)) return ''
  const vorKomma = t.includes(',') ? t.split(',')[0].trim() : ''
  if (vorKomma) return vorKomma
  const woerter = t.split(' ')
  return woerter.length >= 2 ? woerter[woerter.length - 1] : ''
}

/** Liefert die Anrede ohne Komma, z. B. „Sehr geehrter Herr Müller“. */
export function briefanrede(e: BriefanredeEingabe): string {
  const a = (e.anrede ?? '').trim().toLowerCase().replace(/\.$/, '')
  const art = a === 'herr' || a === 'herrn' ? 'herr' : a === 'frau' ? 'frau' : a === 'familie' ? 'familie' : ''
  if (!art) return STANDARD_BRIEFANREDE
  const ansprech = (e.ansprechpartner ?? '').trim()
  const quelle = ansprech || (e.kundentyp === 'privat' ? (e.name ?? '') : '')
  // Beim Ansprechpartner nur den Nachnamen nehmen; ein einzelnes Wort gilt dort als Nachname.
  const nachname = ansprech && !/\s|,/.test(ansprech) && !/[<>]/.test(ansprech) ? ansprech : nachnameVon(quelle)
  if (!nachname) return STANDARD_BRIEFANREDE
  if (art === 'herr') return `Sehr geehrter Herr ${nachname}`
  if (art === 'frau') return `Sehr geehrte Frau ${nachname}`
  return `Sehr geehrte Familie ${nachname}`
}

/** Ersetzt in einem Text die feste Standardformel am Anfang durch die persönliche Anrede. Alles andere bleibt unverändert. */
export function ersetzeStandardAnrede(text: string, anrede: string): string {
  return anrede === STANDARD_BRIEFANREDE ? text : text.replace(new RegExp(`^${STANDARD_BRIEFANREDE},`), `${anrede},`)
}
