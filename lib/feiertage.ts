// ============================================================
// SCAFFOLD OS – gesetzliche Feiertage je Bundesland (reine Logik, ohne Datenbank und Browser)
// Quelle der Zuordnung: Übersichten der Feiertagsgesetze der Länder (z. B. feiertage-deutschland.de, Bund-Verlag); Stand Prüfung 02.01.2027.
// NICHT abgebildet (gelten nur in einzelnen Gemeinden): Fronleichnam in Teilen von Sachsen und Thüringen, Mariä Himmelfahrt in Bayern
// (nur Gemeinden mit überwiegend katholischer Bevölkerung), Augsburger Friedensfest (nur Stadt Augsburg), Gründonnerstag (BW: nur schulfrei).
// ============================================================

export type Tag = string // JJJJ-MM-TT

export const BUNDESLAENDER = [
  { code: 'BW', name: 'Baden-Württemberg' }, { code: 'BY', name: 'Bayern' }, { code: 'BE', name: 'Berlin' }, { code: 'BB', name: 'Brandenburg' },
  { code: 'HB', name: 'Bremen' }, { code: 'HH', name: 'Hamburg' }, { code: 'HE', name: 'Hessen' }, { code: 'MV', name: 'Mecklenburg-Vorpommern' },
  { code: 'NI', name: 'Niedersachsen' }, { code: 'NW', name: 'Nordrhein-Westfalen' }, { code: 'RP', name: 'Rheinland-Pfalz' }, { code: 'SL', name: 'Saarland' },
  { code: 'SN', name: 'Sachsen' }, { code: 'ST', name: 'Sachsen-Anhalt' }, { code: 'SH', name: 'Schleswig-Holstein' }, { code: 'TH', name: 'Thüringen' },
] as const
export type BundeslandCode = (typeof BUNDESLAENDER)[number]['code']

const norm = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z]/g, '')
const ALIAS: Record<string, BundeslandCode> = {
  nrw: 'NW', nordrheinwestfalen: 'NW', badenwuerttemberg: 'BW', bayern: 'BY', freistaatbayern: 'BY', berlin: 'BE', brandenburg: 'BB', bremen: 'HB', freiehansestadtbremen: 'HB',
  hamburg: 'HH', freieundhansestadthamburg: 'HH', hessen: 'HE', mecklenburgvorpommern: 'MV', niedersachsen: 'NI', rheinlandpfalz: 'RP', saarland: 'SL',
  sachsen: 'SN', freistaatsachsen: 'SN', sachsenanhalt: 'ST', schleswigholstein: 'SH', thueringen: 'TH', freistaatthueringen: 'TH',
}

/** Bundesland aus Kürzel („NW“) oder Name („Nordrhein-Westfalen“, „NRW“, „Thueringen“); unbekannt → null. */
export function bundeslandCode(text: unknown): BundeslandCode | null {
  if (typeof text !== 'string' || !text.trim()) return null
  const t = text.trim()
  const direkt = BUNDESLAENDER.find((b) => b.code === t.toUpperCase())
  if (direkt) return direkt.code
  return ALIAS[norm(t)] ?? null
}
export const bundeslandName = (code: BundeslandCode): string => BUNDESLAENDER.find((b) => b.code === code)!.name

const iso = (d: Date) => d.toISOString().slice(0, 10)
const plus = (t: Tag, tage: number): Tag => { const d = new Date(`${t}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + tage); return iso(d) }

/** Ostersonntag (Gregorianischer Kalender, Gauß-Algorithmus). */
export function ostersonntag(jahr: number): Tag {
  const a = jahr % 19, b = Math.floor(jahr / 100), c = jahr % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const monat = Math.floor((h + l - 7 * m + 114) / 31), tag = ((h + l - 7 * m + 114) % 31) + 1
  return `${jahr}-${String(monat).padStart(2, '0')}-${String(tag).padStart(2, '0')}`
}

/** Buß- und Bettag: der Mittwoch vor dem 23. November. */
export function bussUndBettag(jahr: number): Tag {
  const d = new Date(Date.UTC(jahr, 10, 22))
  while (d.getUTCDay() !== 3) d.setUTCDate(d.getUTCDate() - 1)
  return iso(d)
}

const L = (...c: BundeslandCode[]) => c

/**
 * Feiertage eines Jahres als Tag → Name. Mit Bundesland: bundesweite und dessen Feiertage.
 * Ohne Bundesland (null): nur die bundesweiten Feiertage.
 */
export function feiertageFuer(jahr: number, land: BundeslandCode | null): Map<Tag, string> {
  const o = ostersonntag(jahr)
  const reg: [Tag, string, BundeslandCode[] | 'alle'][] = [
    [`${jahr}-01-01`, 'Neujahr', 'alle'],
    [`${jahr}-01-06`, 'Heilige Drei Könige', L('BW', 'BY', 'ST')],
    [`${jahr}-03-08`, 'Internationaler Frauentag', L('BE', 'MV')],
    [plus(o, -2), 'Karfreitag', 'alle'],
    [o, 'Ostersonntag', L('BB')],
    [plus(o, 1), 'Ostermontag', 'alle'],
    [`${jahr}-05-01`, 'Tag der Arbeit', 'alle'],
    [plus(o, 39), 'Christi Himmelfahrt', 'alle'],
    [plus(o, 49), 'Pfingstsonntag', L('BB')],
    [plus(o, 50), 'Pfingstmontag', 'alle'],
    [plus(o, 60), 'Fronleichnam', L('BW', 'BY', 'HE', 'NW', 'RP', 'SL')],
    [`${jahr}-08-15`, 'Mariä Himmelfahrt', L('SL')],
    [`${jahr}-09-20`, 'Weltkindertag', L('TH')],
    [`${jahr}-10-03`, 'Tag der Deutschen Einheit', 'alle'],
    [`${jahr}-10-31`, 'Reformationstag', L('BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH')],
    [`${jahr}-11-01`, 'Allerheiligen', L('BW', 'BY', 'NW', 'RP', 'SL')],
    [bussUndBettag(jahr), 'Buß- und Bettag', L('SN')],
    [`${jahr}-12-25`, '1. Weihnachtstag', 'alle'],
    [`${jahr}-12-26`, '2. Weihnachtstag', 'alle'],
  ]
  const aus = new Map<Tag, string>()
  for (const [tag, name, wo] of reg) if (wo === 'alle' || (land !== null && wo.includes(land))) aus.set(tag, name)
  return aus
}

/** Name des Feiertags an diesem Tag, sonst null. */
export function feiertagsName(tag: Tag, land: BundeslandCode | null): string | null {
  const j = Number(tag.slice(0, 4))
  return Number.isFinite(j) ? (feiertageFuer(j, land).get(tag) ?? null) : null
}
export const istFeiertag = (tag: Tag, land: BundeslandCode | null): boolean => feiertagsName(tag, land) !== null
