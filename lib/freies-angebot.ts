// ============================================================
// SCAFFOLD OS – Freies Angebot (reine Logik): Angebot ohne Aufmaß. Positionen werden frei geschrieben (Menge, Einheit, Text, Einzelpreis),
// z. B. eine Pauschale für Auf- und Abbau und die Miete nach der Grundstandzeit als Eventualposition.
// Geld wird in Cent gerechnet. Eventualpositionen zeigen nur den Einzelpreis und zählen nicht in die Summe.
// ============================================================

export interface FreiePosition {
  text: string
  menge: number
  einheit: string
  /** Einzelpreis netto in Euro */
  ep: number
  /** kommt nur bei Bedarf zur Ausführung: nicht in der Summe */
  eventual: boolean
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
  for (const [i, r] of roh.entries()) {
    const p = (r ?? {}) as Record<string, unknown>
    const text = String(p.text ?? '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim().slice(0, LIMITS.text)
    const epLeer = p.ep === null || p.ep === undefined || String(p.ep).trim() === ''
    if (!text && epLeer) continue
    if (!text) return { ok: false, fehler: `Position ${i + 1}: Bitte eine Beschreibung eintragen.` }
    const menge = leseZahl(String(p.menge ?? '').trim() === '' ? 0 : p.menge), ep = leseZahl(p.ep)
    if (menge === null || menge < 0 || menge > 1e7) return { ok: false, fehler: `Position ${i + 1}: Die Menge ist ungültig.` }
    if (ep === null || Math.abs(ep) > 1e8) return { ok: false, fehler: `Position ${i + 1}: Der Einzelpreis ist ungültig.` }
    positionen.push({ text, menge: Math.round(menge * 1000) / 1000, einheit: String(p.einheit ?? '').trim().slice(0, LIMITS.einheit), ep: Math.round(ep * 100) / 100, eventual: p.eventual === true })
  }
  return { ok: true, positionen }
}

export interface Zeile { nr: string; gesamtCent: number | null; epCent: number }
export interface Summen { zeilen: Zeile[]; nettoCent: number; ustCent: number; bruttoCent: number; ustSatz: number }
/** Summen des Angebots. Eventualpositionen haben keinen Gesamtpreis und keine Positionsnummer. */
export function rechne(positionen: FreiePosition[], ustSatz: number): Summen {
  let nr = 0, netto = 0
  const zeilen = positionen.map((p): Zeile => {
    const epCent = Math.round(p.ep * 100)
    if (p.eventual) return { nr: '', gesamtCent: null, epCent }
    const g = Math.round(p.menge * p.ep * 100 + (p.menge * p.ep >= 0 ? 1e-7 : -1e-7))
    netto += g; nr += 1
    return { nr: `${nr}.`, gesamtCent: g, epCent }
  })
  const satz = Number.isFinite(ustSatz) ? Math.min(30, Math.max(0, ustSatz)) : 19
  const ust = Math.round(netto * satz / 100)
  return { zeilen, nettoCent: netto, ustCent: ust, bruttoCent: netto + ust, ustSatz: satz }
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
export function mailEntwurf(e: { nummer: string; objekt?: string | null; ansprechpartner?: string | null; firmenname?: string | null }): { betreff: string; nachricht: string } {
  const objekt = (e.objekt || '').trim()
  return {
    betreff: `Angebot ${e.nummer}${objekt ? ` – ${objekt}` : ''}`.slice(0, 200),
    nachricht: `${e.ansprechpartner?.trim() ? `Guten Tag ${e.ansprechpartner.trim()},` : 'Sehr geehrte Damen und Herren,'}\n\nvielen Dank für Ihre Anfrage. Im Anhang erhalten Sie unser Angebot ${e.nummer}${objekt ? ` für das Objekt ${objekt}` : ''}.\n\nFür Rückfragen stehen wir Ihnen gern zur Verfügung.\n\nMit freundlichen Grüßen${e.firmenname?.trim() ? `\n${e.firmenname.trim()}` : ''}`,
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
/** Positionen für die Rechnung: nur feste Positionen (Eventualpositionen werden erst berechnet, wenn sie anfallen). */
export function rechnungsPositionen(positionen: FreiePosition[]): { bezeichnung: string; menge: number; einheit: string; einzelpreis: number }[] {
  return positionen.filter((p) => !p.eventual).map((p) => ({ bezeichnung: p.text, menge: p.menge, einheit: p.einheit || 'Stk', einzelpreis: p.ep }))
}
/** Eine Zeile im Abrechnungsfenster: feste Positionen mit der Menge des Angebots, Eventualpositionen leer (Menge = tatsächliche Mietzeit). */
export interface AbrechZeile { text: string; menge: string; einheit: string; ep: string; eventual: boolean; aktiv: boolean }
const zahlAnzeige = (n: number) => String(n).replace('.', ',')
export function abrechnungsZeilen(positionen: FreiePosition[]): AbrechZeile[] {
  return positionen.map((p) => ({ text: p.text, menge: p.eventual ? '' : zahlAnzeige(p.menge), einheit: p.einheit, ep: zahlAnzeige(p.ep), eventual: p.eventual, aktiv: !p.eventual }))
}
/** Rechnungspositionen aus dem Abrechnungsfenster: nur angehakte Zeilen, jede mit gültiger Menge über 0 und gültigem Preis. */
export function rechnungAusZeilen(zeilen: AbrechZeile[]): { ok: true; positionen: { bezeichnung: string; menge: number; einheit: string; einzelpreis: number }[] } | { ok: false; fehler: string } {
  const positionen: { bezeichnung: string; menge: number; einheit: string; einzelpreis: number }[] = []
  for (const [i, z] of zeilen.entries()) {
    if (!z.aktiv) continue
    const menge = leseZahl(z.menge), ep = leseZahl(z.ep)
    if (menge === null || menge <= 0) return { ok: false, fehler: `Position ${i + 1}: Bitte die Menge eintragen${z.eventual ? ' (zum Beispiel die Wochen der Mietzeit)' : ''}.` }
    if (ep === null) return { ok: false, fehler: `Position ${i + 1}: Der Einzelpreis ist ungültig.` }
    positionen.push({ bezeichnung: z.text, menge: Math.round(menge * 1000) / 1000, einheit: z.einheit.trim() || 'Stk', einzelpreis: Math.round(ep * 100) / 100 })
  }
  if (!positionen.length) return { ok: false, fehler: 'Bitte mindestens eine Position zum Abrechnen ankreuzen.' }
  return { ok: true, positionen }
}
/** Positionen und Summen für die Auftragsbestätigung (Euro). Eventualpositionen stehen mit Einzelpreis und Gesamtpreis 0 als Hinweis dabei. */
export function abPositionen(positionen: FreiePosition[], ustSatz: number) {
  const s = rechne(positionen, ustSatz)
  return {
    positionen: positionen.map((p, i) => ({ beschreibung: p.eventual ? `${EVENTUAL_TEXT} ${p.text}` : p.text, menge: p.menge, einheit: p.einheit, einzelpreisEur: p.ep, gesamtpreisEur: (s.zeilen[i].gesamtCent ?? 0) / 100 })),
    nettoEur: s.nettoCent / 100, ustEur: s.ustCent / 100, bruttoEur: s.bruttoCent / 100, ustSatz: s.ustSatz,
  }
}

/** Summen für die Anzeige beim Bearbeiten: zählt jede Zeile mit gültiger Menge und gültigem Preis, auch wenn die Beschreibung noch fehlt. */
export function rechneEingabe(zeilen: { menge: unknown; ep: unknown; eventual: boolean }[], ustSatz: number): Summen {
  return rechne(zeilen.flatMap((z) => { const m = leseZahl(z.menge), e = leseZahl(z.ep); return m === null || e === null ? [] : [{ text: '-', menge: m, einheit: '', ep: e, eventual: z.eventual }] }), ustSatz)
}
