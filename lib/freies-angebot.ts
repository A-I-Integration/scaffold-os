// ============================================================
// SCAFFOLD OS – Freies Angebot (reine Logik): Angebot ohne Aufmaß. Positionen werden frei geschrieben (Menge, Einheit, Text, Einzelpreis),
// z. B. eine Pauschale für Auf- und Abbau und die Miete nach der Grundstandzeit als Eventualposition.
// Geld wird in Cent gerechnet. Eventualpositionen zeigen nur den Einzelpreis und zählen nicht in die Summe.
// ============================================================
import { ohneFormat } from '@/lib/rich-text'


export interface FreiePosition {
  text: string
  menge: number
  einheit: string
  /** Einzelpreis netto in Euro */
  ep: number
  /** kommt nur bei Bedarf zur Ausführung: nicht in der Summe */
  eventual: boolean
  /** Titelzeile („Linke Haushälfte“): nur Überschrift, ohne Menge und Preis; die folgenden Positionen gehören dazu */
  titel?: boolean
  /** Textzeile (freier Hinweis zwischen den Positionen): nur Text, ohne Nummer, Menge und Preis, zählt nicht in die Summe */
  hinweis?: boolean
  /** Mietdauer bei Zeit-Einheiten (Stk/Tag, Stk/Wo, Stk/Monat): Gesamt = Menge × Mietdauer × Einzelpreis. Fehlt sie, rechnet die Position wie bisher (Menge × Einzelpreis). */
  zeitraum?: number
  /** Mietzeitraum (Datum von/bis), nur zur Anzeige und zum Ausrechnen der Mietdauer */
  zeitraumVon?: string
  zeitraumBis?: string
}

// ── Miete nach Zeit (Fahrgerüste, Kleingerüste): keine Grundstandzeit, die Miete läuft ab dem ersten Tag ──
/** Zeit-Einheiten und das Wort für die Dauer */
export const ZEIT_EINHEITEN: Record<string, { einzahl: string; mehrzahl: string; tage: number }> = {
  'Stk/Tag': { einzahl: 'Tag', mehrzahl: 'Tage', tage: 1 },
  'Stk/Wo': { einzahl: 'Woche', mehrzahl: 'Wochen', tage: 7 },
  'Stk/Monat': { einzahl: 'Monat', mehrzahl: 'Monate', tage: 30 },
}
/** Dauerwort zur Einheit („Tage“), null bei allen anderen Einheiten. Groß-/Kleinschreibung und „Stck“ werden toleriert. */
export function zeitEinheit(einheit: string): { schluessel: string; einzahl: string; mehrzahl: string; tage: number } | null {
  const n = String(einheit || '').trim().toLowerCase().replace(/\s+/g, '').replace(/\.$/, '').replace('stck', 'stk').replace('stück', 'stk')
  for (const [k, v] of Object.entries(ZEIT_EINHEITEN)) if (n === k.toLowerCase() || n === k.toLowerCase().replace('/', '')) return { schluessel: k, ...v }
  if (n === 'stk/woche') return { schluessel: 'Stk/Wo', ...ZEIT_EINHEITEN['Stk/Wo'] }
  return null
}
/** Einheit für die Mietdauer einer Position: bei Zeit-Einheiten (Tag, Woche, Monat) die eigene, bei allen anderen Positionen (Stk., m², pauschal …) die Woche. */
export function dauerEinheit(einheit: string): { schluessel: string; einzahl: string; mehrzahl: string; tage: number } {
  return zeitEinheit(einheit) ?? { schluessel: 'Stk/Wo', ...ZEIT_EINHEITEN['Stk/Wo'] }
}
const DATUM_ISO = /^\d{4}-\d{2}-\d{2}$/
/** Tage von „von“ bis „bis“ einschließlich beider Tage (Mietbeginn und Rückgabetag zählen); null bei ungültigen Daten. */
export function tageZwischen(von: string, bis: string): number | null {
  if (!DATUM_ISO.test(von) || !DATUM_ISO.test(bis)) return null
  const a = Date.parse(`${von}T00:00:00Z`), b = Date.parse(`${bis}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null
  return Math.round((b - a) / 86400000) + 1
}
/** Mietdauer in der Einheit der Position aus dem Zeitraum: Tage genau, Wochen und Monate aufgerundet (angebrochen zählt voll). */
export function zeitraumAus(von: string, bis: string, einheit: string): number | null {
  const z = dauerEinheit(einheit); const t = tageZwischen(von, bis)
  if (t === null) return null
  return Math.max(1, Math.ceil(t / z.tage))
}
const tagDe = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
/** Zeile für das Dokument: „Mietdauer: 35 Tage (01.01.2027 bis 04.02.2027)“; bei Positionen ohne Zeit-Einheit in Wochen mit dem Zusatz „Einzelpreis je Woche“; leer, wenn keine Mietdauer eingetragen ist. */
export function mietdauerText(p: Pick<FreiePosition, 'einheit' | 'zeitraum' | 'zeitraumVon' | 'zeitraumBis'>): string {
  const z = dauerEinheit(p.einheit)
  if (!p.zeitraum || p.zeitraum <= 0) return ''
  const n = p.zeitraum
  const zeitraum = p.zeitraumVon && p.zeitraumBis && DATUM_ISO.test(p.zeitraumVon) && DATUM_ISO.test(p.zeitraumBis) ? ` (${tagDe(p.zeitraumVon)} bis ${tagDe(p.zeitraumBis)})` : ''
  return `Mietdauer: ${n} ${n === 1 ? z.einzahl : z.mehrzahl}${zeitraum}${zeitEinheit(p.einheit) ? '' : ' (Einzelpreis je Woche)'}`
}
/** Faktor für die Summe: eingetragene Mietdauer (bei Zeit-Einheiten in deren Einheit, sonst in Wochen), ohne Mietdauer 1. */
export const zeitFaktor = (p: Pick<FreiePosition, 'einheit' | 'zeitraum'>): number => (p.zeitraum && p.zeitraum > 0 ? p.zeitraum : 1)
/** Menge und Einheit für Rechnung und Abrechnung: Menge × Mietdauer; bei Positionen ohne Zeit-Einheit steht dann „<Einheit> × Wo.“, damit Menge × Preis wieder die Summe ergibt. */
export function mengeMitDauer(p: Pick<FreiePosition, 'menge' | 'einheit' | 'zeitraum'>): { menge: number; einheit: string } {
  const f = zeitFaktor(p)
  const menge = Math.round(p.menge * f * 1000) / 1000
  if (f === 1 || zeitEinheit(p.einheit)) return { menge, einheit: p.einheit }
  return { menge, einheit: `${p.einheit || 'Stk'} × Wo.` }
}
export const STATUS = ['entwurf', 'versendet', 'angenommen', 'abgelehnt'] as const
export type AngebotStatus = (typeof STATUS)[number]
export const STATUS_TEXT: Record<AngebotStatus, string> = { entwurf: 'Entwurf', versendet: 'versendet', angenommen: 'angenommen', abgelehnt: 'abgelehnt' }
export const UST_SAETZE = [19, 7, 0] as const
export const LIMITS = { positionen: 200, text: 3000, einheit: 20, lang: 6000, kurz: 300, zahlung: 1000 } as const
export const EVENTUAL_TEXT = 'Eventuell kommt zur Ausführung:'
export const MAIL_PRUEFUNG = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Zahl aus einer Eingabe mit Komma oder Punkt („4.960,80“, „297.65“). Ungültig → null. */
export function leseZahl(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  let t = String(v ?? '').replace(/[€\s]/g, '')
  if (!t) return null
  if (/,/.test(t)) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/**
 * Prüft und bereinigt Positionen (Server und Oberfläche). Ganz leere Zeilen (ohne Text und ohne Preis) fallen weg.
 * Eine Zeile mit Preis, aber ohne Beschreibung wird gemeldet und nie stillschweigend weggelassen.
 */
export function bereinigePositionen(roh: unknown): { ok: true; positionen: FreiePosition[] } | { ok: false; fehler: string } {
  if (!Array.isArray(roh)) return { ok: false, fehler: 'Positionen ungültig.' }
  if (roh.length > LIMITS.positionen) return { ok: false, fehler: `Zu viele Positionen (höchstens ${LIMITS.positionen}).` }
  const positionen: FreiePosition[] = []
  let nr = 0 // Titel zählen nicht mit: „Position 2“ ist die zweite Position, nicht die zweite Zeile
  for (const [i, r] of roh.entries()) {
    const p = (r ?? {}) as Record<string, unknown>
    const text = String(p.text ?? '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim().slice(0, LIMITS.text)
    if (p.titel === true) {
      if (!text) return { ok: false, fehler: `Zeile ${i + 1}: Bitte die Überschrift des Titels eintragen.` }
      positionen.push({ text: text.replace(/\n+/g, ' ').slice(0, LIMITS.kurz), menge: 0, einheit: '', ep: 0, eventual: false, titel: true })
      continue
    }
    if (p.hinweis === true) {
      if (!text) continue
      positionen.push({ text, menge: 0, einheit: '', ep: 0, eventual: false, hinweis: true })
      continue
    }
    const epLeer = p.ep === null || p.ep === undefined || String(p.ep).trim() === ''
    if (!text && epLeer) continue
    nr++
    if (!text) return { ok: false, fehler: `Position ${nr}: Bitte eine Beschreibung eintragen.` }
    const menge = leseZahl(String(p.menge ?? '').trim() === '' ? 0 : p.menge), ep = leseZahl(p.ep)
    if (menge === null || menge < 0 || menge > 1e7) return { ok: false, fehler: `Position ${nr}: Die Menge ist ungültig.` }
    if (epLeer) return { ok: false, fehler: `Position ${nr}: Bitte den Einzelpreis eintragen.` }
    if (ep === null || Math.abs(ep) > 1e8) return { ok: false, fehler: `Position ${nr}: Der Einzelpreis ist ungültig.` }
    const einheit = String(p.einheit ?? '').trim().slice(0, LIMITS.einheit)
    const pos: FreiePosition = { text, menge: Math.round(menge * 1000) / 1000, einheit, ep: Math.round(ep * 100) / 100, eventual: p.eventual === true }
    {
      const von = typeof p.zeitraumVon === 'string' && DATUM_ISO.test(p.zeitraumVon) ? p.zeitraumVon : '', bis = typeof p.zeitraumBis === 'string' && DATUM_ISO.test(p.zeitraumBis) ? p.zeitraumBis : ''
      if (von && bis && tageZwischen(von, bis) === null) return { ok: false, fehler: `Position ${nr}: Das Mietende liegt vor dem Mietbeginn.` }
      const zr = String(p.zeitraum ?? '').trim() === '' ? null : leseZahl(p.zeitraum)
      if (zr !== null && (!Number.isInteger(zr) || zr < 1 || zr > 100000)) return { ok: false, fehler: `Position ${nr}: Die Mietdauer muss eine ganze Zahl ab 1 sein.` }
      // Nur wenn eine Mietdauer oder ein Zeitraum eingetragen ist: ältere Positionen (z. B. „Miete nach der Grundstandzeit“ in Stk/Wo.) bleiben wie sie sind
      const ausDatum = von && bis ? zeitraumAus(von, bis, einheit) : null
      const zeitraum = zr ?? ausDatum
      if (zeitraum !== null) Object.assign(pos, { zeitraum, ...(von ? { zeitraumVon: von } : {}), ...(bis ? { zeitraumBis: bis } : {}) })
    }
    positionen.push(pos)
  }
  const erste = positionen.find((p) => !p.hinweis)
  if (positionen.some((p) => p.titel) && erste && !erste.titel) return { ok: false, fehler: 'Sobald es einen Titel gibt, muss er vor der ersten Position stehen. Bitte die Titelzeile nach oben schieben.' }
  return { ok: true, positionen }
}

export interface Zeile { nr: string; gesamtCent: number | null; epCent: number; titel?: boolean; hinweis?: boolean }
export interface TitelSumme { nr: string; text: string; summeCent: number }
export interface Summen { zeilen: Zeile[]; nettoCent: number; ustCent: number; bruttoCent: number; ustSatz: number; titel: TitelSumme[] }
/**
 * Summen des Angebots. Ohne Titel: nur feste Positionen sind nummeriert (1., 2., …), Eventualpositionen haben keine Nummer.
 * Mit Titeln: Titel 1.0, 2.0 …; die Positionen darunter 1.1, 1.2 … (auch Eventualpositionen, wie im Angebot der Praxis).
 * Die Summe eines Titels zählt nur feste Positionen. `titel` listet die Titelsummen für die Titelzusammenstellung.
 */
export function rechne(positionen: FreiePosition[], ustSatz: number): Summen {
  const mitTitel = positionen.some((p) => p.titel)
  let nr = 0, netto = 0, t = 0, m = 0
  const titel: TitelSumme[] = []
  let offen: TitelSumme | null = null
  const zeilen = positionen.map((p): Zeile => {
    if (p.titel) {
      t += 1; m = 0
      offen = { nr: `${t}.0`, text: p.text, summeCent: 0 }
      titel.push(offen)
      return { nr: `${t}.0`, gesamtCent: null, epCent: 0, titel: true }
    }
    if (p.hinweis) return { nr: '', gesamtCent: null, epCent: 0, hinweis: true }
    const epCent = Math.round(p.ep * 100)
    if (mitTitel) m += 1
    const nummer = mitTitel ? `${t}.${m}` : ''
    if (p.eventual) return { nr: nummer, gesamtCent: null, epCent }
    const f = zeitFaktor(p)
    const g = Math.round(p.menge * f * p.ep * 100 + (p.menge * p.ep >= 0 ? 1e-7 : -1e-7))
    netto += g; nr += 1
    if (offen) offen.summeCent += g
    return { nr: mitTitel ? nummer : `${nr}.`, gesamtCent: g, epCent }
  })
  const satz = Number.isFinite(ustSatz) ? Math.min(30, Math.max(0, ustSatz)) : 19
  const ust = Math.round(netto * satz / 100)
  return { zeilen, nettoCent: netto, ustCent: ust, bruttoCent: netto + ust, ustSatz: satz, titel }
}
export const eur = (cent: number): string => (cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Nächste freie Angebotsnummer des Jahres im Muster „AN26/0285“ (fortlaufend je Jahr, vierstellig). */
export function naechsteNummer(vorhandene: (string | null | undefined)[], jahr: number): string {
  const jj = String(jahr % 100).padStart(2, '0')
  const re = new RegExp(`^AN${jj}/(\\d{1,6})$`, 'i')
  let max = 0
  for (const n of vorhandene) { const m = re.exec(String(n ?? '').trim()); if (m) max = Math.max(max, Number(m[1])) }
  return `AN${jj}/${String(max + 1).padStart(4, '0')}`
}

/** Vorschlag für die Mail an den Kunden; vollständig änderbar. */
export function mailEntwurf(e: { nummer: string; objekt?: string | null; ansprechpartner?: string | null; firmenname?: string | null; briefanrede?: string | null }): { betreff: string; nachricht: string } {
  const objekt = (e.objekt || '').trim()
  return {
    betreff: `Angebot ${e.nummer}${objekt ? ` – ${objekt}` : ''}`.slice(0, 200),
    nachricht: `${e.briefanrede?.trim() ? `${e.briefanrede.trim()},` : e.ansprechpartner?.trim() ? `Guten Tag ${e.ansprechpartner.trim()},` : 'Sehr geehrte Damen und Herren,'}\n\nvielen Dank für Ihre Anfrage. Im Anhang erhalten Sie unser Angebot ${e.nummer}${objekt ? ` für das Objekt ${objekt}` : ''}.\n\nFür Rückfragen stehen wir Ihnen gern zur Verfügung.\n\nMit freundlichen Grüßen${e.firmenname?.trim() ? `\n${e.firmenname.trim()}` : ''}`,
  }
}
/** Dateiname der Auftragsbestätigung: „Auftragsbestaetigung_AB26_0012.pdf“. */
export const abPdfName = (nummer: string): string => `Auftragsbestaetigung_${(nummer || 'AB').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 60)}.pdf`
/** Betreff und Text der Mail, mit der die Auftragsbestätigung an den Kunden geht. */
export function abMailEntwurf(e: { abNummer: string; objekt?: string | null; briefanrede?: string | null; ansprechpartner?: string | null; firmenname?: string | null }): { betreff: string; nachricht: string } {
  const objekt = (e.objekt || '').trim()
  const anrede = e.briefanrede?.trim() ? `${e.briefanrede.trim()},` : e.ansprechpartner?.trim() ? `Guten Tag ${e.ansprechpartner.trim()},` : 'Sehr geehrte Damen und Herren,'
  return {
    betreff: `Auftragsbestätigung ${e.abNummer}${objekt ? ` – ${objekt}` : ''}`.slice(0, 200),
    nachricht: `${anrede}\n\nvielen Dank für Ihren Auftrag. Im Anhang erhalten Sie unsere Auftragsbestätigung ${e.abNummer}${objekt ? ` für das Objekt ${objekt}` : ''}.\n\nFür Rückfragen stehen wir Ihnen gern zur Verfügung.\n\nMit freundlichen Grüßen${e.firmenname?.trim() ? `\n${e.firmenname.trim()}` : ''}`,
  }
}
/** Dateiname der PDF: „Angebot_AN26_0285.pdf“. */
export const pdfName = (nummer: string): string => `Angebot_${(nummer || 'Entwurf').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 60)}.pdf`

/** Zahlungsbedingung als Satz für das Angebot, z. B. „Zahlbar innerhalb von 14 Tagen ohne Abzug.“ */
export function zahlungSatz(b: { zielTage: number; skontoProzent: number; skontoTage: number }): string {
  const ziel = b.zielTage > 0 ? `innerhalb von ${b.zielTage} Tagen ohne Abzug` : 'sofort ohne Abzug'
  if (b.skontoProzent > 0 && b.skontoTage > 0) return `Zahlbar innerhalb von ${b.skontoTage} Tagen mit ${String(b.skontoProzent).replace('.', ',')} % Skonto, ${ziel}.`
  return `Zahlbar ${ziel}.`
}
export const STANDARD_EINLEITUNG = 'Sehr geehrte Damen und Herren,\n\nwir bedanken uns für Ihr Interesse an unseren Leistungen. Gerne unterbreiten wir Ihnen folgendes Angebot:'
export const STANDARD_SCHLUSS = 'Für Rückfragen stehen wir Ihnen jederzeit zur Verfügung. Wir freuen uns über Ihren Auftrag!'

// ─── Annahme per Link, Auftragsbestätigung, Übergabe an die Rechnung ───
export const LINK_TAGE = 60
/** Darf der Kunde über den Link noch antworten? Nur solange das Angebot offen ist und der Link nicht abgelaufen. */
export function linkLage(a: { status: string; annahme_ablauf?: string | null }, jetzt: Date = new Date()): 'offen' | 'angenommen' | 'abgelehnt' | 'abgelaufen' {
  if (a.status === 'angenommen') return 'angenommen'
  if (a.status === 'abgelehnt') return 'abgelehnt'
  if (a.annahme_ablauf) { const ende = new Date(a.annahme_ablauf).getTime(); if (!Number.isFinite(ende) || ende <= jetzt.getTime()) return 'abgelaufen' }
  return 'offen'
}
/** Positionen für die Rechnung: nur feste Positionen (Eventualpositionen werden erst berechnet, wenn sie anfallen). Mit Titeln trägt jede Position den Namen ihres Titels. */
export function rechnungsPositionen(positionen: FreiePosition[]): { bezeichnung: string; menge: number; einheit: string; einzelpreis: number; titel?: string }[] {
  let titel = ''
  const aus: { bezeichnung: string; menge: number; einheit: string; einzelpreis: number; titel?: string }[] = []
  for (const p of positionen) {
    if (p.titel) { titel = p.text; continue }
    if (p.hinweis) continue
    if (p.eventual) continue
    const md = mietdauerText(p)
    aus.push({ bezeichnung: md ? `${ohneFormat(p.text)}\n${md}` : ohneFormat(p.text), menge: mengeMitDauer(p).menge, einheit: mengeMitDauer(p).einheit || 'Stk', einzelpreis: p.ep, ...(titel ? { titel } : {}) })
  }
  return aus
}
/** Eine Zeile im Abrechnungsfenster: feste Positionen mit der Menge des Angebots, Eventualpositionen leer (Menge = tatsächliche Mietzeit). */
export interface AbrechZeile { text: string; menge: string; einheit: string; ep: string; eventual: boolean; aktiv: boolean; /** Titel, zu dem die Position im Angebot gehört */ titel?: string }
const zahlAnzeige = (n: number) => String(n).replace('.', ',')
export function abrechnungsZeilen(positionen: FreiePosition[]): AbrechZeile[] {
  let titel = ''
  const aus: AbrechZeile[] = []
  for (const p of positionen) {
    if (p.titel) { titel = p.text; continue }
    if (p.hinweis) continue
    const md = mietdauerText(p)
    aus.push({ text: md ? `${ohneFormat(p.text)}\n${md}` : ohneFormat(p.text), menge: p.eventual ? '' : zahlAnzeige(mengeMitDauer(p).menge), einheit: mengeMitDauer(p).einheit, ep: zahlAnzeige(p.ep), eventual: p.eventual, aktiv: !p.eventual, ...(titel ? { titel } : {}) })
  }
  return aus
}
/** Rechnungspositionen aus dem Abrechnungsfenster: nur angehakte Zeilen, jede mit gültiger Menge über 0 und gültigem Preis. */
export function rechnungAusZeilen(zeilen: AbrechZeile[]): { ok: true; positionen: { bezeichnung: string; menge: number; einheit: string; einzelpreis: number; titel?: string }[] } | { ok: false; fehler: string } {
  const positionen: { bezeichnung: string; menge: number; einheit: string; einzelpreis: number; titel?: string }[] = []
  for (const [i, z] of zeilen.entries()) {
    if (!z.aktiv) continue
    const menge = leseZahl(z.menge), ep = leseZahl(z.ep)
    if (menge === null || menge <= 0) return { ok: false, fehler: `Position ${i + 1}: Bitte die Menge eintragen${z.eventual ? ' (zum Beispiel die Wochen der Mietzeit)' : ''}.` }
    if (ep === null) return { ok: false, fehler: `Position ${i + 1}: Der Einzelpreis ist ungültig.` }
    positionen.push({ bezeichnung: z.text, menge: Math.round(menge * 1000) / 1000, einheit: z.einheit.trim() || 'Stk', einzelpreis: Math.round(ep * 100) / 100, ...(z.titel ? { titel: z.titel } : {}) })
  }
  if (!positionen.length) return { ok: false, fehler: 'Bitte mindestens eine Position zum Abrechnen ankreuzen.' }
  return { ok: true, positionen }
}
// ---- Abschlagsrechnung aus dem Angebot ----
/** Üblicher Abschlag auf die Leistung nach dem Aufbau; Miete wird voll berechnet. Beides ist je Position änderbar. */
export const ABSCHLAG_STANDARD_PROZENT = 65
/** Mietposition (Miete, Vorhaltung, Standzeit, Gebrauchsüberlassung oder Abrechnung je Woche/Monat/Tag): wird voll berechnet. */
export function istMietPosition(z: { text: string; einheit: string }): boolean {
  return /miet|vorhalt|standzeit|gebrauchsüberlassung/i.test(z.text) || /^(woche|wochen|woch|wo|monat|monate|mon|tag|tage|kw)\.?$/i.test(z.einheit.trim())
}
/** Vorgeschlagener Anteil je Zeile: Miete 100 %, alles andere der Abschlagssatz. */
export function abschlagAnteile(zeilen: { text: string; einheit: string }[], prozent: number = ABSCHLAG_STANDARD_PROZENT): number[] {
  return zeilen.map((z) => (istMietPosition(z) ? 100 : prozent))
}
/**
 * Rechnungspositionen einer Abschlagsrechnung: jede angehakte Position mit ihrem Anteil am Einzelpreis (in Cent gerundet).
 * Der Anteil steht im Positionstext, damit die Rechnung für den Kunden nachvollziehbar ist. 100 % bleibt ohne Zusatz.
 */
export function abschlagAusZeilen(zeilen: AbrechZeile[], anteile: (number | string)[]): ReturnType<typeof rechnungAusZeilen> {
  const voll = rechnungAusZeilen(zeilen)
  if (!voll.ok) return voll
  const aktive = zeilen.map((z, i) => ({ z, i })).filter(({ z }) => z.aktiv)
  const positionen = [] as (typeof voll.positionen)
  for (const [k, p] of voll.positionen.entries()) {
    const nr = aktive[k].i
    const a = leseZahl(anteile[nr])
    if (a === null || a <= 0 || a > 100) return { ok: false, fehler: `Position ${nr + 1}: Der Anteil muss zwischen 1 und 100 % liegen.` }
    const anteil = Math.round(a * 100) / 100
    positionen.push(anteil === 100 ? p : { ...p, bezeichnung: `${p.bezeichnung}\nAbschlag ${String(anteil).replace('.', ',')} % von ${(p.einzelpreis).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`, einzelpreis: Math.round(p.einzelpreis * anteil) / 100 })
  }
  return { ok: true, positionen }
}

/** Positionen und Summen für die Auftragsbestätigung (Euro). Eventualpositionen stehen mit Einzelpreis und Gesamtpreis 0 als Hinweis dabei. */
export function abPositionen(positionen: FreiePosition[], ustSatz: number) {
  const s = rechne(positionen, ustSatz)
  const mitTitel = s.titel.length > 0
  const aus: { beschreibung: string; menge: number; einheit: string; einzelpreisEur: number; gesamtpreisEur: number; nr?: string; zeile?: 'titel' | 'summe'; eventual?: boolean }[] = []
  const summeZeile = (t: { text: string; summeCent: number }) => aus.push({ beschreibung: `Summe ${t.text}`, menge: 0, einheit: '', einzelpreisEur: 0, gesamtpreisEur: t.summeCent / 100, zeile: 'summe' })
  let titelNr = -1
  positionen.forEach((p, i) => {
    const z = s.zeilen[i]
    if (p.hinweis) { aus.push({ beschreibung: ohneFormat(p.text), menge: 0, einheit: '', einzelpreisEur: 0, gesamtpreisEur: 0, nr: '', zeile: 'titel' }); return }
    if (p.titel) {
      if (titelNr >= 0) summeZeile(s.titel[titelNr])
      titelNr += 1
      aus.push({ beschreibung: p.text, menge: 0, einheit: '', einzelpreisEur: 0, gesamtpreisEur: 0, nr: z.nr, zeile: 'titel' })
      return
    }
    const md = mietdauerText(p)
    aus.push({ beschreibung: `${p.eventual ? `${EVENTUAL_TEXT} ${ohneFormat(p.text)}` : ohneFormat(p.text)}${md ? `\n${md}` : ''}`, menge: mengeMitDauer(p).menge, einheit: mengeMitDauer(p).einheit, einzelpreisEur: p.ep, gesamtpreisEur: (z.gesamtCent ?? 0) / 100, ...(p.eventual ? { eventual: true } : {}), ...(mitTitel ? { nr: z.nr } : {}) })
  })
  if (titelNr >= 0) summeZeile(s.titel[titelNr])
  return { positionen: aus, nettoEur: s.nettoCent / 100, ustEur: s.ustCent / 100, bruttoEur: s.bruttoCent / 100, ustSatz: s.ustSatz }
}

/** Summen für die Anzeige beim Bearbeiten: zählt jede Zeile mit gültiger Menge und gültigem Preis, auch wenn die Beschreibung noch fehlt. */
export function rechneEingabe(zeilen: { menge: unknown; ep: unknown; eventual: boolean; titel?: boolean; hinweis?: boolean; text?: string; einheit?: string; zeitraum?: unknown }[], ustSatz: number): Summen {
  return rechne(zeilen.flatMap((z): FreiePosition[] => {
    if (z.titel) return [{ text: z.text || '-', menge: 0, einheit: '', ep: 0, eventual: false, titel: true }]
    if (z.hinweis) return [{ text: z.text || '-', menge: 0, einheit: '', ep: 0, eventual: false, hinweis: true }]
    const m = leseZahl(z.menge), e = leseZahl(z.ep)
    if (m === null || e === null) return []
    const zr = leseZahl(z.zeitraum)
    return [{ text: '-', menge: m, einheit: z.einheit || '', ep: e, eventual: z.eventual, ...(zr && zr > 0 ? { zeitraum: Math.round(zr) } : {}) }]
  }), ustSatz)
}

// ── Grundstandzeit je Position (0, 4 oder eine beliebige Anzahl Wochen) ──
// Die Angabe steht als Zeile „Grundstandzeit: 4 Wochen“ im Beschreibungstext der Position. Die Auswahl im Angebot liest und schreibt nur diese
// Zeile; der Text bleibt von Hand änderbar, und ältere Angebote mit dieser Zeile werden richtig erkannt.
const GRUND_ZEILE = /^[ \t]*Grundstandzeit:[ \t]*(\d{1,3})[ \t]*Wochen?\b.*$/im

/** Gelesene Grundstandzeit in Wochen oder null, wenn die Position keine Angabe hat. */
export function leseGrundstandzeit(text: string): number | null {
  const m = GRUND_ZEILE.exec(text || '')
  return m ? Number(m[1]) : null
}

/** Setzt oder ersetzt die Zeile „Grundstandzeit: N Wochen“ am Ende des Textes; null entfernt sie. Der übrige Text bleibt unverändert. */
export function setzeGrundstandzeit(text: string, wochen: number | null): string {
  const t = text || ''
  const neu = wochen === null ? null : `Grundstandzeit: ${wochen} ${wochen === 1 ? 'Woche' : 'Wochen'}`
  if (GRUND_ZEILE.test(t)) {
    if (neu === null) return t.replace(GRUND_ZEILE, '').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '')
    return t.replace(GRUND_ZEILE, neu)
  }
  if (neu === null) return t
  const kopf = t.replace(/\s+$/, '')
  return kopf ? `${kopf}\n\n${neu}` : neu
}

/** Ansprechpartner, der an der Baustelle hinterlegt ist (Aufmaß Schritt 1) – als Eintrag für die Auswahl im Versand. */
export interface BaustellenKontakt { id: 'baustelle'; anrede: string; name: string; email: string; telefon: string }
export function baustellenAnsprechpartner(p?: { ap_name?: string | null; ap_email?: string | null; ap_tel?: string | null } | null): BaustellenKontakt | null {
  const name = (p?.ap_name || '').trim()
  if (!name) return null
  return { id: 'baustelle', anrede: '', name, email: (p?.ap_email || '').trim(), telefon: (p?.ap_tel || '').trim() }
}

export interface WaehlbarerKontakt { id: string; anrede: string; name: string; email: string; rolle?: string; primaer?: boolean }
/**
 * Vorauswahl des Empfängers für Angebot und Auftragsbestätigung: Angebote, AB und Projektbriefe gehen an den Ansprechpartner/Bauleiter
 * der Firma, nicht an die Rechnungs-Mail des Kundenstamms. Reihenfolge: Ansprechpartner der Baustelle, Kontakt mit Rolle „Bauleiter“,
 * Hauptkontakt – jeweils nur mit E-Mail-Adresse. Gibt es keinen, bleibt es beim Kunden (leere Rückgabe).
 */
export function empfaengerVorschlag(liste: WaehlbarerKontakt[]): WaehlbarerKontakt | null {
  const mitMail = liste.filter((k) => k.email.trim())
  return mitMail.find((k) => k.id === 'baustelle') || mitMail.find((k) => /bauleit/i.test(k.rolle || '')) || mitMail.find((k) => k.primaer) || null
}

/** Hinweis im Angebot, wenn die Mengen nur Circa-Angaben sind (Angebot ohne Aufmaß). */
export const MENGEN_CA_TEXT = 'Die angegebenen Mengen (m²) sind ca.-Angaben. Ein genaues Aufmaß erfolgt vor Ort und dient zur Abrechnung (lt. neuer ATV 18451).'
