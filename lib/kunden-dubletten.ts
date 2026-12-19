// ============================================================
// SCAFFOLD OS – Kundenerfassung: Auftraggeberart und Dublettenprüfung (reine Logik, ohne Datenbank)
//
// Auftraggeberart: Unternehmen, Einzelunternehmer, Privatperson, öffentliche Hand/Behörde, sonstiger Auftraggeber.
// Der bisherige Kundentyp (gewerblich/privat) bleibt bestehen und wird aus der Auftraggeberart abgeleitet,
// damit alle Stellen, die den Kundentyp auswerten (Rechnung, Widerruf, § 13b), unverändert weiterlaufen.
//
// Dublettenprüfung: Beim Anlegen eines Kunden werden die vorhandenen Kunden auf gleichen oder ähnlichen Namen,
// gleiche E-Mail, gleiche Telefonnummer und gleiche Anschrift geprüft. Gefunden = Hinweis mit Grund,
// kein stilles Zusammenlegen.
// ============================================================

export const AUFTRAGGEBERARTEN = ['unternehmen', 'einzelunternehmer', 'privatperson', 'oeffentlich', 'sonstige'] as const
export type Auftraggeberart = (typeof AUFTRAGGEBERARTEN)[number]

export const AUFTRAGGEBERART_LABEL: Record<Auftraggeberart, string> = {
  unternehmen: 'Unternehmen',
  einzelunternehmer: 'Einzelunternehmer',
  privatperson: 'Privatperson',
  oeffentlich: 'Öffentliche Hand / Behörde',
  sonstige: 'Sonstiger Auftraggeber',
}

export const istAuftraggeberart = (v: unknown): v is Auftraggeberart => typeof v === 'string' && (AUFTRAGGEBERARTEN as readonly string[]).includes(v)

/** Kundentyp, der zu einer Auftraggeberart gehört (nur Privatpersonen sind „privat“). */
export const kundentypFuer = (art: Auftraggeberart): 'gewerblich' | 'privat' => (art === 'privatperson' ? 'privat' : 'gewerblich')

/** Auftraggeberart für einen Bestandskunden ohne gesetzte Art: aus dem Kundentyp abgeleitet. */
export const auftraggeberartAus = (art: unknown, kundentyp: unknown): Auftraggeberart =>
  istAuftraggeberart(art) ? art : kundentyp === 'privat' ? 'privatperson' : 'unternehmen'

// ─── Normalisierung ───

const RECHTSFORMEN = /\b(gmbh|ag|kg|ohg|ug|gbr|mbh|e\s*k|ek|se|co|cokg|haftungsbeschraenkt|firma|fa|inh|inhaber|gesellschaft)\b/g

/** Name vergleichbar machen: klein, Umlaute aufgelöst, Rechtsformen und Satzzeichen entfernt. */
export function normalisiereName(s: unknown): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(RECHTSFORMEN, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Telefonnummer auf Ziffern reduzieren; führende Ländervorwahl 0049/+49 wird zu 0. */
export function normalisiereTelefon(s: unknown): string {
  // „(0)“ nach der Ländervorwahl ist nur eine Schreibweise und fällt weg
  const z = String(s ?? '').replace(/\(0\)/g, '').replace(/\D+/g, '')
  if (!z) return ''
  return z.replace(/^0049/, '0').replace(/^49(?=\d{6,})/, '0')
}

const normalisiereEmail = (s: unknown) => String(s ?? '').trim().toLowerCase()
const normalisiereStrasse = (s: unknown) => normalisiereName(s).replace(/\bstr\b/g, 'strasse').replace(/strasse/g, 'str')

/** Levenshtein-Abstand (für kurze Namen ausreichend schnell). */
export function abstand(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let vorher = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const zeile = [i]
    for (let j = 1; j <= b.length; j++) {
      zeile[j] = Math.min(vorher[j] + 1, zeile[j - 1] + 1, vorher[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    vorher = zeile
  }
  return vorher[b.length]
}

// ─── Prüfung ───

export interface KundeKurz {
  id: string
  name: string | null
  email?: string | null
  phone?: string | null
  mobil?: string | null
  street?: string | null
  zip?: string | null
  city?: string | null
  kundennummer?: string | null
}

export interface Eingabe {
  name?: string | null
  email?: string | null
  phone?: string | null
  mobil?: string | null
  street?: string | null
  zip?: string | null
}

export type DublettenGrund = 'gleicher Name' | 'ähnlicher Name' | 'gleiche E-Mail' | 'gleiche Telefonnummer' | 'gleiche Anschrift'

export interface Dublette { kunde: KundeKurz; gruende: DublettenGrund[] }

/** Vorhandene Kunden, die zur Eingabe passen könnten; stärkste Treffer zuerst, höchstens `max`. */
export function aehnlicheKunden(eingabe: Eingabe, kunden: KundeKurz[], ausser?: string | null, max = 5): Dublette[] {
  const name = normalisiereName(eingabe.name)
  const email = normalisiereEmail(eingabe.email)
  const tels = [normalisiereTelefon(eingabe.phone), normalisiereTelefon(eingabe.mobil)].filter((t) => t.length >= 6)
  const strasse = normalisiereStrasse(eingabe.street)
  const plz = String(eingabe.zip ?? '').replace(/\s+/g, '').toLowerCase()

  const treffer: { d: Dublette; gewicht: number }[] = []
  for (const k of kunden) {
    if (ausser && k.id === ausser) continue
    const gruende: DublettenGrund[] = []
    let gewicht = 0
    const kName = normalisiereName(k.name)
    if (name.length >= 3 && kName) {
      if (kName === name) { gruende.push('gleicher Name'); gewicht += 100 }
      else if (nameAehnlich(name, kName)) { gruende.push('ähnlicher Name'); gewicht += 40 }
    }
    if (email && normalisiereEmail(k.email) === email) { gruende.push('gleiche E-Mail'); gewicht += 60 }
    if (tels.length) {
      const kTels = [normalisiereTelefon(k.phone), normalisiereTelefon(k.mobil)].filter(Boolean)
      if (kTels.some((t) => tels.includes(t))) { gruende.push('gleiche Telefonnummer'); gewicht += 50 }
    }
    if (strasse && plz && normalisiereStrasse(k.street) === strasse && String(k.zip ?? '').replace(/\s+/g, '').toLowerCase() === plz) {
      gruende.push('gleiche Anschrift'); gewicht += 30
    }
    if (gruende.length) treffer.push({ d: { kunde: k, gruende }, gewicht })
  }
  return treffer.sort((a, b) => b.gewicht - a.gewicht).slice(0, max).map((t) => t.d)
}

function nameAehnlich(a: string, b: string): boolean {
  if (a.length < 4 || b.length < 4) return false
  if (a.includes(b) || b.includes(a)) return true
  const grenze = Math.min(a.length, b.length) >= 10 ? 3 : Math.min(a.length, b.length) >= 6 ? 2 : 1
  return abstand(a, b) <= grenze
}

/** Kurztext für einen Treffer, z. B. „Müller Bau GmbH · 48691 Vreden · gleicher Name, gleiche E-Mail“. */
export function dubletteText(d: Dublette): string {
  const ort = [d.kunde.zip, d.kunde.city].filter(Boolean).join(' ')
  return [d.kunde.name || 'Ohne Namen', d.kunde.kundennummer ? `Nr. ${d.kunde.kundennummer}` : '', ort, d.gruende.join(', ')].filter(Boolean).join(' · ')
}
