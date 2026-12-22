// ============================================================
// SCAFFOLD OS – Zuständigkeit je Ansprechpartner und Branchenliste des Betriebs (reine Logik)
//
// • Jeder Ansprechpartner kann für Vorgangsarten zuständig sein (customer_contacts.zustaendig_fuer).
//   Beim Erstellen eines Vorgangs schlägt die App die zuständige Person vor: zuständig → Hauptansprechpartner → keine.
//   Es ist nur ein Vorschlag; die Person kann jederzeit geändert werden.
// • Branchen: vom Administrator gepflegte Liste (company_settings.branchen) als Vorschläge zum Freitextfeld.
// ============================================================

export const VORGANGSARTEN = ['anfrage', 'angebot', 'auftrag', 'rechnung', 'mahnung', 'baustelle'] as const
export type Vorgangsart = (typeof VORGANGSARTEN)[number]

export const VORGANGSART_LABEL: Record<Vorgangsart, string> = {
  anfrage: 'Anfrage',
  angebot: 'Angebot',
  auftrag: 'Auftrag / AB',
  rechnung: 'Rechnung',
  mahnung: 'Mahnung',
  baustelle: 'Baustelle / Ausführung',
}

export const BRANCHEN_MAX = 60
export const BRANCHE_MAX_LAENGE = 60

/** Bereinigt eine Liste von Vorgangsarten: nur bekannte, ohne Doppelte, in fester Reihenfolge */
export function normalisiereZustaendigkeit(v: unknown): Vorgangsart[] {
  const roh: unknown[] = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []
  const set = new Set(roh.map((x) => String(x ?? '').trim().toLowerCase()).filter((x) => (VORGANGSARTEN as readonly string[]).includes(x)))
  return VORGANGSARTEN.filter((a) => set.has(a))
}

export function zustaendigkeitText(arten: ReadonlyArray<string>): string {
  const liste = normalisiereZustaendigkeit(arten)
  return liste.map((a) => VORGANGSART_LABEL[a]).join(', ')
}

export interface KontaktKurz { id: string; name: string; email?: string | null; is_primary?: boolean | null; zustaendig_fuer?: ReadonlyArray<string> | null }

/**
 * Vorschlag für eine Vorgangsart: erst der ausdrücklich Zuständige, sonst der Hauptansprechpartner, sonst null.
 * Sind mehrere zuständig, gewinnt der Hauptansprechpartner unter ihnen, sonst der erste in der Liste.
 */
export function ansprechpartnerFuer<T extends KontaktKurz>(kontakte: ReadonlyArray<T>, art: Vorgangsart): { kontakt: T; grund: 'zustaendig' | 'haupt' } | null {
  const zust = kontakte.filter((k) => normalisiereZustaendigkeit(k.zustaendig_fuer ?? []).includes(art))
  if (zust.length) return { kontakt: zust.find((k) => k.is_primary) ?? zust[0], grund: 'zustaendig' }
  const haupt = kontakte.find((k) => k.is_primary)
  return haupt ? { kontakt: haupt, grund: 'haupt' } : null
}

export interface KundeMailQuelle { email?: string | null; rechnungs_email?: string | null }
export type EmpfaengerGrund = 'zustaendig' | 'rechnungsmail' | 'kunde' | 'haupt'

const mailOk = (v: unknown): string => { const t = String(v ?? '').trim(); return t.includes('@') ? t : '' }

/**
 * Empfänger-Vorschlag für Auftragsbestätigung, Rechnung und Mahnung (immer nur ein Vorschlag, im Dialog änderbar):
 *   1. ausdrücklich zuständiger Ansprechpartner für diese Vorgangsart (mit E-Mail)
 *   2. bei Rechnung und Mahnung: Rechnungs-E-Mail des Kunden
 *   3. allgemeine E-Mail des Kunden
 *   4. Hauptansprechpartner (mit E-Mail), wenn der Kunde selbst keine E-Mail hat
 */
export function empfaengerFuer<T extends KontaktKurz>(art: Vorgangsart, kontakte: ReadonlyArray<T>, kunde?: KundeMailQuelle | null): { email: string; grund: EmpfaengerGrund } | null {
  const mitMail = kontakte.filter((k) => mailOk(k.email))
  const v = ansprechpartnerFuer(mitMail, art)
  if (v && v.grund === 'zustaendig') return { email: mailOk(v.kontakt.email), grund: 'zustaendig' }
  if (art === 'rechnung' || art === 'mahnung') { const r = mailOk(kunde?.rechnungs_email); if (r) return { email: r, grund: 'rechnungsmail' } }
  const k = mailOk(kunde?.email)
  if (k) return { email: k, grund: 'kunde' }
  return v ? { email: mailOk(v.kontakt.email), grund: 'haupt' } : null
}

/** Branchenliste des Betriebs bereinigen: leer, doppelt (ohne Groß/Klein) und spitze Klammern fliegen raus */
export function normalisiereBranchen(v: unknown): string[] {
  const roh: unknown[] = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\r?\n|;/) : []
  const aus: string[] = []
  const gesehen = new Set<string>()
  for (const e of roh) {
    const t = String(e ?? '').replace(/\s+/g, ' ').trim().slice(0, BRANCHE_MAX_LAENGE)
    if (!t || /[<>]/.test(t)) continue
    const k = t.toLocaleLowerCase('de')
    if (gesehen.has(k)) continue
    gesehen.add(k); aus.push(t)
    if (aus.length >= BRANCHEN_MAX) break
  }
  return aus.sort((a, b) => a.localeCompare(b, 'de'))
}

export function branchenAusFirma(firma: Record<string, unknown> | null | undefined): string[] {
  return normalisiereBranchen(firma?.branchen)
}
