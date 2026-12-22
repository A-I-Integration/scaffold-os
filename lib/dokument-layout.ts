// ============================================================
// SCAFFOLD OS – Dokumenten-Maker: Layout für Rechnung, Angebot (und später weitere Dokumente) – reine Logik
//
// Jede Firma stellt ihr Briefpapier selbst ein: Logo (Position, Größe), Akzentfarbe, Kopf, Fußzeile mit wählbaren Bausteinen,
// AGB als Rückseite (Text oder hochgeladenes PDF) und pro Dokumentart, ob die AGB angehängt werden.
// Gespeichert wird alles in company_settings.dokument_layout (jsonb). Ohne gespeichertes Layout (null) bleibt das bisherige
// Aussehen unverändert. Pflichtangaben (Anschrift, Steuer-Nr./USt-IdNr., Bank) werden nicht entfernt, sondern nur wählbar gesetzt:
// `pflichtHinweise` meldet, was in der Fußzeile fehlt (§ 14 Abs. 4 UStG), die Rechnung verhindert das Abschalten nicht still.
// ============================================================

import { steuerZeile, bank2Zeile } from '@/lib/firma-zusatz'

export const LOGO_POSITIONEN = ['links', 'mitte', 'rechts'] as const
export type LogoPosition = (typeof LOGO_POSITIONEN)[number]
export const KOPF_VARIANTEN = ['band', 'schlicht', 'briefbogen'] as const
export type KopfVariante = (typeof KOPF_VARIANTEN)[number]
export const FUSS_AUSRICHTUNGEN = ['mitte', 'links'] as const
export type FussAusrichtung = (typeof FUSS_AUSRICHTUNGEN)[number]
export const FUSS_ANORDNUNGEN = ['standard', 'register'] as const
export type FussAnordnung = (typeof FUSS_ANORDNUNGEN)[number]
export const AGB_MODI = ['aus', 'text', 'pdf'] as const
export type AgbModus = (typeof AGB_MODI)[number]
export const DOKUMENT_ARTEN = ['rechnung', 'angebot', 'auftragsbestaetigung', 'lieferschein'] as const
export type DokumentArt = (typeof DOKUMENT_ARTEN)[number]
export const DOKUMENT_ART_LABEL: Record<DokumentArt, string> = {
  rechnung: 'Rechnung (inkl. Abschlag, Schluss, Gutschrift)',
  angebot: 'Angebot',
  auftragsbestaetigung: 'Auftragsbestätigung',
  lieferschein: 'Lieferschein',
}

export const LIMITS = { logoBytes: 1_000_000, agbPdfBytes: 3_000_000, agbText: 20000, fussText: 300, hoeheMin: 8, hoeheMax: 30 } as const

export interface DokumentLayout {
  version: 1
  logo: { pfad: string | null; position: LogoPosition; hoeheMm: number; fuer: Record<DokumentArt, boolean> }
  farbe: string
  kopf: { variante: KopfVariante; firmennameZeigen: boolean }
  fuss: { adresse: boolean; kontakt: boolean; steuer: boolean; bank: boolean; freitext: string; ausrichtung: FussAusrichtung; seitenzahl: boolean; anordnung: FussAnordnung }
  agb: { modus: AgbModus; text: string; pdfPfad: string | null; fuer: Record<DokumentArt, boolean> }
  /** Mietbedingungen: kommen als eigene Seiten hinter jedes Mietangebot (Materialvermietung); leer = keine */
  mietbedingungen: { text: string }
  /** Signatur unter den E-Mails an Kunden (Angebot, Rechnung, Auftragsbestätigung): Text (leer = aus den Firmendaten) und das Logo aus diesem Layout */
  mailsignatur: { an: boolean; text: string }
}

export const STANDARD_LAYOUT: DokumentLayout = {
  version: 1,
  logo: { pfad: null, position: 'rechts', hoeheMm: 22, fuer: { rechnung: true, angebot: true, auftragsbestaetigung: true, lieferschein: true } },
  farbe: '#1e3a8a',
  kopf: { variante: 'briefbogen', firmennameZeigen: true },
  fuss: { adresse: true, kontakt: true, steuer: true, bank: true, freitext: '', ausrichtung: 'mitte', seitenzahl: true, anordnung: 'standard' },
  agb: { modus: 'aus', text: '', pdfPfad: null, fuer: { rechnung: true, angebot: true, auftragsbestaetigung: false, lieferschein: false } },
  mietbedingungen: { text: '' },
  mailsignatur: { an: false, text: '' },
}

const HEX = /^#[0-9a-fA-F]{6}$/
const PFAD = /^firma\/[A-Za-z0-9._-]{1,80}$/
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
const wahl = <T extends string>(v: unknown, liste: readonly T[], d: T): T => ((liste as readonly string[]).includes(String(v)) ? (v as T) : d)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, max) : '')
const pfad = (v: unknown): string | null => (typeof v === 'string' && PFAD.test(v) && !v.includes('..') ? v : null)

/** Macht aus beliebigem Eingabewert ein gültiges Layout (fehlende/ungültige Felder bekommen die Standardwerte). */
export function normalisiereLayout(roh: unknown): DokumentLayout {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, any>
  const l = (r.logo && typeof r.logo === 'object' ? r.logo : {}) as Record<string, any>
  const k = (r.kopf && typeof r.kopf === 'object' ? r.kopf : {}) as Record<string, any>
  const f = (r.fuss && typeof r.fuss === 'object' ? r.fuss : {}) as Record<string, any>
  const a = (r.agb && typeof r.agb === 'object' ? r.agb : {}) as Record<string, any>
  const mb = (r.mietbedingungen && typeof r.mietbedingungen === 'object' ? r.mietbedingungen : {}) as Record<string, unknown>
  const ms = (r.mailsignatur && typeof r.mailsignatur === 'object' ? r.mailsignatur : {}) as Record<string, unknown>
  const fuer = (a.fuer && typeof a.fuer === 'object' ? a.fuer : {}) as Record<string, any>
  const lFuer = (l.fuer && typeof l.fuer === 'object' ? l.fuer : {}) as Record<string, any>
  const h = Number(l.hoeheMm)
  const d = STANDARD_LAYOUT
  const modus = wahl(a.modus, AGB_MODI, d.agb.modus)
  const agbPdf = pfad(a.pdfPfad)
  return {
    version: 1,
    logo: {
      pfad: pfad(l.pfad),
      position: wahl(l.position, LOGO_POSITIONEN, d.logo.position),
      hoeheMm: Number.isFinite(h) ? Math.min(LIMITS.hoeheMax, Math.max(LIMITS.hoeheMin, Math.round(h))) : d.logo.hoeheMm,
      fuer: { rechnung: bool(lFuer.rechnung, true), angebot: bool(lFuer.angebot, true), auftragsbestaetigung: bool(lFuer.auftragsbestaetigung, true), lieferschein: bool(lFuer.lieferschein, true) },
    },
    farbe: typeof r.farbe === 'string' && HEX.test(r.farbe) ? r.farbe.toLowerCase() : d.farbe,
    kopf: { variante: wahl(k.variante, KOPF_VARIANTEN, d.kopf.variante), firmennameZeigen: bool(k.firmennameZeigen, d.kopf.firmennameZeigen) },
    fuss: { adresse: bool(f.adresse, true), kontakt: bool(f.kontakt, true), steuer: bool(f.steuer, true), bank: bool(f.bank, true), freitext: text(f.freitext, LIMITS.fussText), ausrichtung: wahl(f.ausrichtung, FUSS_AUSRICHTUNGEN, d.fuss.ausrichtung), seitenzahl: bool(f.seitenzahl, true), anordnung: wahl(f.anordnung, FUSS_ANORDNUNGEN, d.fuss.anordnung) },
    // Modus „pdf“ ohne hochgeladenes PDF bzw. „text“ ohne Text hängt nichts an
    agb: {
      modus: modus === 'pdf' && !agbPdf ? 'aus' : modus === 'text' && !text(a.text, LIMITS.agbText).trim() ? 'aus' : modus,
      text: text(a.text, LIMITS.agbText),
      pdfPfad: agbPdf,
      fuer: { rechnung: bool(fuer.rechnung, true), angebot: bool(fuer.angebot, true), auftragsbestaetigung: bool(fuer.auftragsbestaetigung, false), lieferschein: bool(fuer.lieferschein, false) },
    },
    mietbedingungen: { text: text(mb.text, LIMITS.agbText) },
    mailsignatur: { an: bool(ms.an, false), text: text(ms.text, 1000) },
  }
}

/** Hängt dieses Dokument AGB an, und in welcher Form? */
export function agbFuer(layout: DokumentLayout | null, art: DokumentArt): 'text' | 'pdf' | null {
  if (!layout || layout.agb.modus === 'aus' || !layout.agb.fuer[art]) return null
  return layout.agb.modus
}

/** Pflichtangaben einer Rechnung, die in der Fußzeile fehlen würden (Hinweis für den Maker; verhindert nichts). */
export function pflichtHinweise(layout: DokumentLayout, firma: { street?: string | null; city?: string | null; steuer_nr?: string | null; ust_id?: string | null; iban?: string | null }): string[] {
  const h: string[] = []
  if (!layout.fuss.adresse) h.push('Anschrift steht nicht in der Fußzeile (steht aber im Kopf der Rechnung, falls der Firmenname gezeigt wird).')
  if (!layout.fuss.steuer && (firma.steuer_nr || firma.ust_id)) h.push('Steuernummer bzw. USt-IdNr. fehlt in der Fußzeile: für Rechnungen ist sie Pflicht (§ 14 Abs. 4 UStG).')
  if (!layout.fuss.bank && firma.iban) h.push('Bankverbindung fehlt in der Fußzeile; der Zahlungshinweis im Text der Rechnung nennt sie weiterhin.')
  return h
}

export function hexZuRgb(hex: string): [number, number, number] {
  const m = HEX.test(hex) ? hex : STANDARD_LAYOUT.farbe
  return [parseInt(m.slice(1, 3), 16), parseInt(m.slice(3, 5), 16), parseInt(m.slice(5, 7), 16)]
}

/** Fußzeilen-Zeilen aus dem Firmenprofil nach den gewählten Bausteinen (Standard wie bisher). */
export function fussZeilen(layout: DokumentLayout, cs: Record<string, any>): string[] {
  const z: string[] = []
  if (layout.fuss.adresse) z.push([cs.company_name, [cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' • '))
  if (layout.fuss.kontakt) z.push([cs.phone ? 'Tel. ' + cs.phone : '', cs.email || '', cs.website || ''].filter(Boolean).join(' • '))
  if (layout.fuss.steuer) z.push(steuerZeile(cs))
  if (layout.fuss.bank) z.push([cs.bank_name || '', cs.iban ? 'IBAN ' + cs.iban : '', cs.bic ? 'BIC ' + cs.bic : ''].filter(Boolean).join(' • '), bank2Zeile(cs))
  if (layout.fuss.freitext.trim()) z.push(...layout.fuss.freitext.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 2))
  return z.filter(Boolean)
}

/** Dateityp am Inhalt erkennen (PNG, JPEG, PDF). */
export function dateiArt(bytes: Uint8Array): 'png' | 'jpg' | 'pdf' | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length > 5 && String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-') return 'pdf';
  return null;
}

/**
 * Fußzeile des Briefbogens in drei Spalten: Bank (auch die zweite), Anschrift mit Steuernummern, Kontakt.
 * Die Freitext-Zeilen (z. B. Geschäftsführer, Amtsgericht) stehen darunter über die ganze Breite.
 * Was im Layout abgeschaltet ist, fällt weg; leere Spalten werden nicht gezeichnet.
 *
 * Anordnung „register“ (Einstellungen → Dokumente): Anschrift ohne Firmenname (der steht in der Absenderzeile), darunter Handelsregister und
 * Steuer-Nr.; Kontakt mit Fax, darunter die weitere Steuernummer (z. B. Luxemburg); in der letzten Zeile links „Geschäftsführer“ und „USt-IdNr.“
 * (`zeile`), rechts die Seitenzahl. Die Angaben dafür stehen im Firmenprofil, sodass kein Freitext nötig ist.
 */
export function fussSpalten(layout: DokumentLayout, cs: Record<string, unknown>): { spalten: string[][]; frei: string[]; zeile: string } {
  const t = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const register = layout.fuss.anordnung === 'register'
  const bank: string[] = []
  if (layout.fuss.bank) {
    if (t(cs.iban)) bank.push(...[t(cs.bank_name), 'IBAN: ' + t(cs.iban), t(cs.bic) ? 'BIC: ' + t(cs.bic) : ''].filter(Boolean))
    if (t(cs.bank2_iban)) bank.push('', ...[t(cs.bank2_name), 'IBAN: ' + t(cs.bank2_iban), t(cs.bank2_bic) ? 'BIC: ' + t(cs.bank2_bic) : ''].filter(Boolean))
  }
  const ortZeile = [t(cs.zip), t(cs.city)].filter(Boolean).join(' ')
  const zusatz = t(cs.steuer_zusatz_nr) ? `${t(cs.steuer_zusatz_label) || 'Weitere Steuer-Nr.'}: ${t(cs.steuer_zusatz_nr)}` : ''
  const anschrift: string[] = []
  const kontakt: string[] = []
  let zeile = ''
  if (!register) {
    if (layout.fuss.adresse) anschrift.push(...[t(cs.company_name), t(cs.street), ortZeile].filter(Boolean))
    if (layout.fuss.steuer) anschrift.push(...[t(cs.steuer_nr) ? 'Steuer-Nr.: ' + t(cs.steuer_nr) : '', t(cs.ust_id) ? 'USt-IdNr.: ' + t(cs.ust_id) : '', zusatz].filter(Boolean))
    if (layout.fuss.kontakt) kontakt.push(...[t(cs.phone) ? 'Telefon: ' + t(cs.phone) : '', t(cs.fax) ? 'Fax: ' + t(cs.fax) : '', t(cs.email) ? 'E-Mail: ' + t(cs.email) : '', t(cs.website)].filter(Boolean))
  } else {
    if (layout.fuss.adresse) anschrift.push(...[t(cs.street), ortZeile].filter(Boolean))
    const gruppe = [layout.fuss.adresse ? t(cs.handelsregister) : '', layout.fuss.steuer && t(cs.steuer_nr) ? 'Steuer-Nr.: ' + t(cs.steuer_nr) : ''].filter(Boolean)
    if (gruppe.length) anschrift.push(...(anschrift.length ? [''] : []), ...gruppe)
    if (layout.fuss.kontakt) kontakt.push(...[t(cs.phone) ? 'Telefon: ' + t(cs.phone) : '', t(cs.fax) ? 'Fax: ' + t(cs.fax) : '', t(cs.email) ? 'E-Mail: ' + t(cs.email) : '', t(cs.website)].filter(Boolean))
    if (layout.fuss.steuer && zusatz) kontakt.push(...(kontakt.length ? [''] : []), zusatz)
    zeile = [layout.fuss.adresse && t(cs.geschaeftsfuehrer) ? 'Geschäftsführer: ' + t(cs.geschaeftsfuehrer) : '', layout.fuss.steuer && t(cs.ust_id) ? 'USt.ID-Nr.: ' + t(cs.ust_id) : ''].filter(Boolean).join('     ')
  }
  const frei = layout.fuss.freitext.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 2)
  return { spalten: [bank, anschrift, kontakt].filter((c) => c.length), frei, zeile }
}
