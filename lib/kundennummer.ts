// ============================================================
// SCAFFOLD OS – Kundennummern
// Das Schema (Präfix, Stellenzahl, höchste Nummer) wird aus den vorhandenen Nummern abgelesen,
// z. B. aus einem Import der Altsoftware („K-00123“ oder „10457“). Neue Kunden führen es fort.
// Gibt es noch keine Nummer, beginnt die Zählung bei 10001.
// Reine Rechenlogik, keine Datenbankzugriffe.
// ============================================================

export const START_NUMMER = 10001

export interface Nummernschema {
  praefix: string
  /** Mindestanzahl Ziffern (führende Nullen), 0 = keine Auffüllung */
  stellen: number
  hoechste: number
  /** Wie viele vorhandene Nummern zu diesem Schema passen */
  passend: number
  /** Wie viele vorhandene Nummern sich nicht lesen ließen (andere Schreibweise) */
  nichtLesbar: number
  /** Gab es vorhandene Nummern? Sonst ist es der Startwert. */
  abgelesen: boolean
}

const MUSTER = /^(\D*?)(\d{1,12})$/

export function zerlege(nr: string): { praefix: string; zahl: number; stellen: number } | null {
  const m = MUSTER.exec(String(nr ?? '').trim())
  if (!m) return null
  const ziffern = m[2]
  return { praefix: m[1], zahl: Number(ziffern), stellen: ziffern.startsWith('0') ? ziffern.length : 0 }
}

export function erkenneSchema(nummern: (string | null | undefined)[]): Nummernschema {
  const gueltig = nummern.map((n) => (n == null ? '' : String(n).trim())).filter(Boolean)
  const zerlegt = gueltig.map(zerlege)
  const lesbar = zerlegt.filter((z): z is NonNullable<typeof z> => z !== null)
  if (lesbar.length === 0) return { praefix: '', stellen: 0, hoechste: START_NUMMER - 1, passend: 0, nichtLesbar: gueltig.length, abgelesen: false }
  // Häufigstes Präfix gewinnt (Ausreißer wie ein einzelnes „T-5“ bestimmen das Schema nicht)
  const zaehler = new Map<string, number>()
  for (const z of lesbar) zaehler.set(z.praefix, (zaehler.get(z.praefix) ?? 0) + 1)
  const praefix = [...zaehler.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]
  const passende = lesbar.filter((z) => z.praefix === praefix)
  const stellen = Math.max(0, ...passende.map((z) => z.stellen))
  const hoechste = Math.max(...passende.map((z) => z.zahl))
  return { praefix, stellen, hoechste, passend: passende.length, nichtLesbar: gueltig.length - lesbar.length, abgelesen: true }
}

export function formatiere(schema: Pick<Nummernschema, 'praefix' | 'stellen'>, zahl: number): string {
  return schema.praefix + String(zahl).padStart(schema.stellen, '0')
}

/** Nächste freie Nummer nach dem abgelesenen Schema. */
export function naechsteNummer(nummern: (string | null | undefined)[]): string {
  const s = erkenneSchema(nummern)
  return formatiere(s, s.hoechste + 1)
}

/** Die nächsten `anzahl` Nummern (für das Vergeben an Bestandskunden). */
export function naechsteNummern(nummern: (string | null | undefined)[], anzahl: number): string[] {
  const s = erkenneSchema(nummern)
  return Array.from({ length: Math.max(0, anzahl) }, (_, i) => formatiere(s, s.hoechste + 1 + i))
}

/** Für Anzeige und Suche: „Kd.-Nr. 10457“ bzw. leer. */
export const kundennummerText = (nr?: string | null) => (nr && String(nr).trim() ? `Kd.-Nr. ${String(nr).trim()}` : '')
