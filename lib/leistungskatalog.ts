// ============================================================
// SCAFFOLD OS – Leistungskatalog (reine Logik)
//
// Firmeneigene Liste der Leistungen mit Einheit und Preis (netto). Preis leer = „nach Aufwand / auf Anfrage“.
// Import: Excel/CSV mit Spalten wie „Leistung/Bezeichnung“, „Einheit“, „Preis/EP“, „Kategorie“, „Beschreibung“.
// Es werden KEINE Preise vorgegeben: die Vorlage enthält nur Bezeichnungen und Einheiten, Preise trägt die Firma ein.
// ============================================================
import type { Position } from '@/lib/invoice-pdf'

export interface LeistungKatalogEintrag {
  id?: string
  kategorie: string
  bezeichnung: string
  beschreibung?: string
  einheit: string
  /** netto; null = nach Aufwand / auf Anfrage */
  preis: number | null
  sortierung?: number
  is_active?: boolean
  /** true: beim Einfügen in ein Dokument erscheint ein Feld für einen individuellen Text (z. B. Straße, Zeitraum). */
  freitext?: boolean
  /** Artikelnummer (z. B. 4917.300); erscheint auf der Rechnung in der Spalte „Art.-Nr.“, wenn sie bei der Position steht. */
  artikelnummer?: string
}

export const KATALOG_VORLAGE: LeistungKatalogEintrag[] = [
  { kategorie: 'Fassadengerüst', bezeichnung: 'Fassadengerüst aufbauen', einheit: 'm²', preis: null },
  { kategorie: 'Fassadengerüst', bezeichnung: 'Fassadengerüst vorhalten', einheit: 'm²/Woche', preis: null },
  { kategorie: 'Fassadengerüst', bezeichnung: 'Gerüst abbauen', einheit: 'm²', preis: null },
  { kategorie: 'Zusatzleistungen', bezeichnung: 'Treppenturm', einheit: 'Stück', preis: null },
  { kategorie: 'Zusatzleistungen', bezeichnung: 'Konsolen montieren', einheit: 'Stück', preis: null },
  { kategorie: 'Zusatzleistungen', bezeichnung: 'Gerüstnetze anbringen', einheit: 'm²', preis: null },
  { kategorie: 'Transport', bezeichnung: 'Materialtransport', einheit: 'Pauschale', preis: null },
  { kategorie: 'Aufwand', bezeichnung: 'Teilrückbau', einheit: 'Std.', preis: null },
  { kategorie: 'Aufwand', bezeichnung: 'Umbaumaßnahmen', einheit: 'Std.', preis: null },
]

const norm = (s: unknown) => String(s ?? '').trim()
const key = (s: string) => s.toLowerCase().replace(/[^a-zäöüß0-9]/g, '')

/** Manche Warenwirtschaften tragen in der Nummernspalte den Herkunftsvermerk statt einer Nummer ein (z. B. „Optimus“): das ist keine Artikelnummer. */
const KEINE_NUMMER = new Set(['optimus', 'cppro', 'winworker', 'sorba'])
const nummerAus = (v: unknown) => { const t = norm(v); return t && !KEINE_NUMMER.has(key(t)) ? t : '' }

/** „8,50“, „1.234,50 €“, „8.5“ → Zahl; leer/„nach Aufwand“/„auf Anfrage“ → null */
export function parsePreis(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null
  const t = norm(v).replace(/[€\s]/g, '').replace(/eur$/i, '')
  if (!t || /^[a-zäöü]/i.test(t)) return null
  const n = /,/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}

const SPALTEN: Record<'bezeichnung' | 'einheit' | 'preis' | 'kategorie' | 'beschreibung' | 'artikelnummer', string[]> = {
  bezeichnung: ['leistung', 'bezeichnung', 'position', 'artikel', 'text', 'name', 'leistungsbezeichnung', 'kurztext', 'leistungstext'],
  einheit: ['einheit', 'eh', 'me', 'abrechnung', 'abrechnungseinheit'],
  preis: ['preis', 'ep', 'einzelpreis', 'einheitspreis', 'preiseuro', 'preisnetto', 'nettopreis', 'eurom2'],
  kategorie: ['kategorie', 'gruppe', 'titel', 'bereich', 'rubrik'],
  beschreibung: ['beschreibung', 'langtext', 'hinweis', 'bemerkung'],
  artikelnummer: ['artikelnummer', 'artikelnr', 'artnr', 'artnummer', 'artikelnum', 'leistungsnr', 'leistungsnummer'],
}

/** Einheiten mit nur anderer Schreibweise vereinheitlichen (Stck/STK/Stück → Stk., qm/m2 → m², Std/h → Std. …). Anderes bleibt unverändert. */
const EINHEITEN: Record<string, string> = {
  stk: 'Stk.', stck: 'Stk.', stück: 'Stk.', stueck: 'Stk.', st: 'Stk.',
  qm: 'm²', m2: 'm²', 'm²': 'm²', cbm: 'm³', m3: 'm³', 'm³': 'm³',
  std: 'Std.', h: 'Std.', stunde: 'Std.', stunden: 'Std.',
  psch: 'Pauschale', pausch: 'Pauschale', pauschal: 'Pauschale', pauschale: 'Pauschale',
  lfm: 'lfm', lfdm: 'lfm', laufmeter: 'lfm', meter: 'm', m: 'm',
}
export function normalisiereEinheit(roh: unknown): string {
  const t = norm(roh)
  if (!t) return ''
  return EINHEITEN[t.toLowerCase().replace(/[.\s]/g, '')] ?? t
}

/** Kategorie-Vorschlag aus Stichwörtern, nur wenn die Datei keine Kategorie mitbringt. Reihenfolge = Vorrang. Ohne Treffer: leer (die Firma ordnet selbst zu). */
const KATEGORIE_REGELN: [RegExp, string][] = [
  [/stunden|mischstd|monteur|kolonnen|helfer|montage- u\. demontagearbeiten|fahrzeit|einweisung/i, 'Stundensätze und Personal'],
  [/geda|aufzug|ladestellen|ladenstellen/i, 'Aufzüge'],
  [/transport|an-?\s?\/?\s?abfahrt|an-\/abtransport|an-und abtransport|kilometer|sondernutzung|anhänger/i, 'Transport und Anfahrt'],
  [/netz|plane|planen|glasgewebe|schutzbelag|wetterschutz|kederdach|strahlzelt|einhausung|bautenschutz/i, 'Netze, Planen und Schutz'],
  [/treppe|treppenturm|leiter|fluchttreppe/i, 'Treppen und Leitern'],
  [/konsole|gitterträger|auskragung|überg(ä|ae)nge|geländer|seitenschutz|absperrung|bauzaun|fangschutz|warnlampe|fahrrollen|rollgerüst/i, 'Konsolen, Träger und Schutz'],
  [/zulage|zuschlag|statik|planungskosten|beschädigt|versicherung|miete|stundenlohn/i, 'Zulagen, Planung und Sonstiges'],
  [/gerüst|bohlenlage|stahlrohr|raumgerüst|arbeitsbühne|arbeitsplattform|arbeitspodest|balkon|materialpodest|umankern|verankerung|wdvs|abstützen/i, 'Gerüste'],
]
export function schlageKategorieVor(bezeichnung: string): string {
  return KATEGORIE_REGELN.find(([re]) => re.test(bezeichnung))?.[1] ?? ''
}

export interface KatalogImport { eintraege: LeistungKatalogEintrag[]; uebersprungen: number; hinweise: string[] }

/** Tabelle (erste Zeile = Kopf) in Katalogeinträge umwandeln. Zeilen ohne Bezeichnung werden übersprungen. */
export function katalogAusTabelle(zeilen: unknown[][]): KatalogImport {
  const hinweise: string[] = []
  const rows = zeilen.filter((z) => Array.isArray(z) && z.some((c) => norm(c)))
  if (rows.length < 2) return { eintraege: [], uebersprungen: 0, hinweise: ['Die Datei enthält keine Datenzeilen.'] }
  const kopf = rows[0].map((c) => key(norm(c)))
  const idx = (name: keyof typeof SPALTEN) => kopf.findIndex((k) => SPALTEN[name].includes(k))
  const iB = idx('bezeichnung'), iE = idx('einheit'), iP = idx('preis'), iK = idx('kategorie'), iD = idx('beschreibung'), iA = idx('artikelnummer')
  if (iB < 0) return { eintraege: [], uebersprungen: 0, hinweise: ['Keine Spalte „Leistung“ oder „Bezeichnung“ gefunden. Die erste Zeile muss die Spaltennamen enthalten.'] }
  if (iE < 0) hinweise.push('Keine Spalte „Einheit“ gefunden – es wird „Stk.“ eingetragen.')
  if (iP < 0) hinweise.push('Keine Spalte „Preis“ gefunden – die Preise bleiben leer („nach Aufwand“).')
  const eintraege: LeistungKatalogEintrag[] = []
  let uebersprungen = 0
  let kategorie = ''
  let ohneEinheit = 0, mehrzeilig = 0
  const gesehen = new Set<string>()
  rows.slice(1).forEach((z, i) => {
    // Mehrzeilige Texte (z. B. „Kurztext“ aus Warenwirtschaften): erste Zeile = Bezeichnung, der Rest = Beschreibung. Mehrfach-Leerzeichen werden zusammengezogen.
    const zeilenText = norm(z[iB]).split(/\r?\n/).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean)
    const bez = zeilenText[0] ?? ''
    if (!bez) { uebersprungen++; return }
    const rest = zeilenText.slice(1).join('\n')
    const beschr = (iD >= 0 && norm(z[iD])) || rest
    if (rest && !(iD >= 0 && norm(z[iD]))) mehrzeilig++
    if (iK >= 0 && norm(z[iK])) kategorie = norm(z[iK])
    const einheit = (iE >= 0 && normalisiereEinheit(z[iE])) || ''
    if (!einheit) ohneEinheit++
    const e: LeistungKatalogEintrag = { kategorie: iK >= 0 ? kategorie : schlageKategorieVor(bez), bezeichnung: bez.slice(0, 200), einheit: einheit || 'Stk.', preis: iP >= 0 ? parsePreis(z[iP]) : null, ...(beschr ? { beschreibung: beschr.slice(0, 1000) } : {}), ...(iA >= 0 && nummerAus(z[iA]) ? { artikelnummer: nummerAus(z[iA]).slice(0, 40) } : {}), sortierung: i + 1 }
    const k = key(e.bezeichnung) + '|' + key(e.einheit)
    if (gesehen.has(k)) { uebersprungen++; return }
    gesehen.add(k)
    eintraege.push(e)
  })
  if (iK < 0 && eintraege.some((e) => e.kategorie)) hinweise.push('Die Datei hat keine Kategorien: sie wurden aus den Bezeichnungen vorgeschlagen und lassen sich in der Liste ändern.')
  if (ohneEinheit) hinweise.push(`${ohneEinheit} Positionen ohne Einheit: es wurde „Stk.“ eingetragen, bitte prüfen.`)
  if (mehrzeilig) hinweise.push(`${mehrzeilig} Positionen hatten mehrere Textzeilen: die erste Zeile ist die Bezeichnung, der Rest steht in der Beschreibung.`)
  if (eintraege.some((e) => e.preis === null)) hinweise.push(`${eintraege.filter((e) => e.preis === null).length} Positionen ohne Preis – sie werden als „nach Aufwand / auf Anfrage“ geführt.`)
  return { eintraege, uebersprungen, hinweise }
}

/** Doppelte (gleiche Bezeichnung + Einheit) beim Import erkennen: true = schon im Katalog */
export function istDoppelt(e: Pick<LeistungKatalogEintrag, 'bezeichnung' | 'einheit'>, vorhanden: Pick<LeistungKatalogEintrag, 'bezeichnung' | 'einheit'>[]): boolean {
  return vorhanden.some((v) => key(v.bezeichnung) === key(e.bezeichnung) && key(v.einheit) === key(e.einheit))
}

/** Vorhandenen Katalogeintrag mit gleicher Bezeichnung + Einheit finden (für das Nachtragen der Artikelnummer beim erneuten Import) */
export function findeVorhandenen<T extends Pick<LeistungKatalogEintrag, 'bezeichnung' | 'einheit' | 'artikelnummer' | 'id'>>(e: Pick<LeistungKatalogEintrag, 'bezeichnung' | 'einheit'>, vorhanden: T[]): T | undefined {
  return vorhanden.find((v) => key(v.bezeichnung) === key(e.bezeichnung) && key(v.einheit) === key(e.einheit))
}

/** Katalogeintrag als Rechnungs-/Angebotsposition (Menge 1, Preis 0 wenn „nach Aufwand“ – Person trägt ein) */
/** Position aus dem Katalog; „freitext“ ist nur ein Hinweis für die Eingabemaske (der Text steht in „bemerkung“). */
export type KatalogPosition = Position & { freitext?: boolean }

export function katalogAlsPosition(e: LeistungKatalogEintrag, menge = 1, mitArtikelnummer = true): KatalogPosition {
  return { bezeichnung: e.bezeichnung, menge, einheit: e.einheit, einzelpreis: e.preis ?? 0, ...(mitArtikelnummer && e.artikelnummer ? { artikelnummer: e.artikelnummer } : {}), ...(e.freitext ? { freitext: true } : {}) }
}

/** Defensiv lesen (Datenbankzeilen) */
export function normalisiereKatalog(raw: unknown): LeistungKatalogEintrag[] {
  if (!Array.isArray(raw)) return []
  const aus: LeistungKatalogEintrag[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const bez = norm(o.bezeichnung)
    if (!bez) continue
    const preis = o.preis === null || o.preis === undefined || o.preis === '' ? null : Number(o.preis)
    aus.push({ id: typeof o.id === 'string' ? o.id : undefined, kategorie: norm(o.kategorie), bezeichnung: bez, einheit: norm(o.einheit) || 'Stk.', preis: preis !== null && Number.isFinite(preis) ? preis : null, ...(norm(o.beschreibung) ? { beschreibung: norm(o.beschreibung) } : {}), sortierung: Number(o.sortierung) || 0, is_active: o.is_active !== false, ...(o.freitext === true ? { freitext: true } : {}), ...(norm(o.artikelnummer) ? { artikelnummer: norm(o.artikelnummer) } : {}) })
  }
  return aus
}
