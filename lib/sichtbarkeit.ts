// ============================================================
// SCAFFOLD OS – Sichtbarkeit je Betrieb (reine Logik, ohne Datenbank)
//
// company_settings.sichtbarkeit = { preise_margen?: string[], loehne_kosten?: string[], kundendaten?: string[] }
// Jede Liste nennt die Rollen, für die der Bereich AUSGEBLENDET ist. Fehlt ein Eintrag (oder die ganze Spalte),
// ist nichts zusätzlich ausgeblendet: es gelten die festen Rechte im Code. Diese Einstellung kann nur einschränken,
// nie mehr freigeben. Der Administrator ist nie ausgeblendet, damit sich niemand aussperren kann.
// ============================================================

export const SICHTBARKEIT_BEREICHE = [
  {
    id: 'preise_margen',
    label: 'Preise und Margen',
    beschreibung: 'Angebotspreise, Stücklisten mit Einzelpreisen, Soll-Ist-Vorkalkulation und Artikelpreise im Lager.',
    rollen: ['bauleiter', 'lager'],
    umgesetzt: true,
  },
  {
    id: 'loehne_kosten',
    label: 'Löhne und Kosten',
    beschreibung: 'Kostensätze, Kunden-Deckungsbeitrag, Baustellen-Ergebnis und Soll-Ist-Vorkalkulation. Löhne sieht ohnehin nur der Administrator.',
    rollen: ['disponent'],
    umgesetzt: true,
  },
  {
    id: 'kundendaten',
    label: 'Kundendaten',
    beschreibung: 'Telefon, Mobil und E-Mail der Kunden und ihrer Ansprechpartner. Name, Adresse und Rechnungsdaten bleiben sichtbar, die Felder erscheinen leer und bleiben beim Speichern unverändert. Folge: Mail-Vorschläge mit Kundenadressen sind für diese Rolle leer.',
    rollen: ['disponent'],
    umgesetzt: true,
  },
] as const

/** Bereiche, deren Sperre in den API-Routen schon wirkt. Nur diese zeigt die Einstellung an. */
export const SICHTBARKEIT_UMGESETZT = SICHTBARKEIT_BEREICHE.filter((b) => b.umgesetzt)

export type SichtbarkeitBereich = (typeof SICHTBARKEIT_BEREICHE)[number]['id']
export type SichtbarkeitEinstellung = Partial<Record<SichtbarkeitBereich, string[]>>

export const SICHTBARKEIT_ROLLEN_LABEL: Record<string, string> = {
  disponent: 'Disposition',
  bauleiter: 'Bauleitung',
  mitarbeiter: 'Mitarbeiter',
  lager: 'Lager',
}

const BEREICH_IDS: readonly string[] = SICHTBARKEIT_BEREICHE.map((b) => b.id)

/** Rollen, die für diesen Bereich überhaupt eingestellt werden können. */
export function einstellbareRollen(bereich: SichtbarkeitBereich): readonly string[] {
  return SICHTBARKEIT_BEREICHE.find((b) => b.id === bereich)?.rollen ?? []
}

/** Ist der Bereich für diese Rolle ausgeblendet? Admin nie; ohne Eintrag nie. */
export function istAusgeblendet(wert: unknown, bereich: SichtbarkeitBereich, rolle: string | null | undefined): boolean {
  if (!rolle || rolle === 'admin') return false
  if (!wert || typeof wert !== 'object' || Array.isArray(wert)) return false
  const liste = (wert as Record<string, unknown>)[bereich]
  return Array.isArray(liste) && liste.includes(rolle) && einstellbareRollen(bereich).includes(rolle)
}

/** Prüfung beim Speichern: nur bekannte Bereiche, nur Listen mit Rollennamen. Gibt eine Fehlermeldung oder null zurück. */
export function pruefeSichtbarkeit(wert: unknown): string | null {
  if (!wert || typeof wert !== 'object' || Array.isArray(wert)) return 'Sichtbarkeit: ungültige Eingabe.'
  for (const [k, v] of Object.entries(wert as Record<string, unknown>)) {
    if (!BEREICH_IDS.includes(k)) return `Sichtbarkeit: unbekannter Bereich „${k.slice(0, 40)}“.`
    if (!Array.isArray(v) || v.some((r) => typeof r !== 'string')) return 'Sichtbarkeit: erwartet wird eine Liste von Rollen.'
  }
  return null
}

/** Gespeicherte Form: alle Bereiche, nur einstellbare Rollen, ohne Doppelte, nie der Administrator. */
export function normalisiereSichtbarkeit(wert: unknown): Record<SichtbarkeitBereich, string[]> {
  const aus = { preise_margen: [] as string[], loehne_kosten: [] as string[], kundendaten: [] as string[] }
  if (!wert || typeof wert !== 'object' || Array.isArray(wert)) return aus
  for (const b of SICHTBARKEIT_BEREICHE) {
    const liste = (wert as Record<string, unknown>)[b.id]
    if (!Array.isArray(liste)) continue
    aus[b.id] = b.rollen.filter((r) => liste.includes(r))
  }
  return aus
}

/** Alle für diese Rolle ausgeblendeten Bereiche. */
export function ausgeblendeteBereiche(wert: unknown, rolle: string | null | undefined): SichtbarkeitBereich[] {
  return SICHTBARKEIT_BEREICHE.map((b) => b.id).filter((id) => istAusgeblendet(wert, id, rolle))
}

/** Kontaktfelder der Kunden und Ansprechpartner, die der Bereich "Kundendaten" ausblendet. */
export const KONTAKT_FELDER = ['email', 'phone', 'mobil'] as const

/** Kopie ohne die Kontaktfelder (für Antworten an Rollen mit ausgeblendeten Kundendaten). */
export function ohneKontaktfelder<T extends Record<string, unknown>>(zeile: T): T {
  const kopie: Record<string, unknown> = { ...zeile }
  for (const f of KONTAKT_FELDER) delete kopie[f]
  return kopie as T
}

/** Meldung, wenn ein ausgeblendeter Bereich gebraucht würde. */
export const sichtbarkeitMeldung = (bereich: SichtbarkeitBereich): string =>
  `„${SICHTBARKEIT_BEREICHE.find((b) => b.id === bereich)!.label}“ ist für Deine Rolle in diesem Betrieb ausgeblendet. Ein Administrator kann das unter Einstellungen → Sicherheit & Daten ändern.`

/** Spalte fehlt in der Datenbank (SQL phase-244 noch nicht eingespielt). */
export const sichtbarkeitSpalteFehlt = (text: string): boolean => /sichtbarkeit/.test(text) && /(column|schema cache|PGRST204|PGRST200|42703)/i.test(text)
