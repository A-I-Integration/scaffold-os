import { istIso, tageBis } from '@/lib/miete'

// ============================================================
// SCAFFOLD OS – Genehmigungen der Straßenbehörde (Sondernutzung, Verkehrsanordnung, Halteverbot …)
// Je Baustelle mit Gültigkeit von/bis. Erinnerung 28, 14 und 7 Tage vor Ablauf sowie einmal nach Ablauf,
// damit die Verlängerung rechtzeitig beantragt wird (Behörden brauchen oft mehrere Wochen).
// Reine Rechenlogik; die Fristen der einzelnen Behörde stehen im Bescheid und werden hier nicht geprüft.
// ============================================================

export const GENEHMIGUNG_ARTEN = [
  { art: 'sondernutzung', label: 'Sondernutzungserlaubnis (Gehweg / Straße)' },
  { art: 'verkehrsanordnung', label: 'Verkehrsrechtliche Anordnung (Sperrung, Beschilderung)' },
  { art: 'halteverbot', label: 'Halteverbotszone' },
  { art: 'kran', label: 'Kran / Aufzug im öffentlichen Raum' },
  { art: 'sonstiges', label: 'Sonstige Genehmigung' },
] as const
export type GenehmigungsArt = typeof GENEHMIGUNG_ARTEN[number]['art']
export const artLabel = (a: string) => GENEHMIGUNG_ARTEN.find((x) => x.art === a)?.label ?? 'Genehmigung'

/** Erinnerungsstufen in Tagen vor Ablauf; 0 = einmalig nach Ablauf */
export const STUFEN = [28, 14, 7] as const
export const VORLAUF_TAGE = STUFEN[0]

export type GStatus = 'noch_nicht' | 'gueltig' | 'bald' | 'abgelaufen' | 'erledigt'

export interface GenehmigungKern { gueltig_von: string | null; gueltig_bis: string; erledigt?: boolean | null }

/** Zustand und Resttage (negativ = abgelaufen) */
export function genehmigungStatus(g: GenehmigungKern, heute: string): { status: GStatus; tage: number } {
  const tage = tageBis(g.gueltig_bis, heute)
  if (g.erledigt) return { status: 'erledigt', tage }
  if (tage < 0) return { status: 'abgelaufen', tage }
  if (g.gueltig_von && tageBis(g.gueltig_von, heute) > 0) return { status: 'noch_nicht', tage }
  return { status: tage <= VORLAUF_TAGE ? 'bald' : 'gueltig', tage }
}

export const STATUS_TEXT: Record<GStatus, string> = { noch_nicht: 'Noch nicht gültig', gueltig: 'Gültig', bald: 'Läuft bald ab', abgelaufen: 'Abgelaufen', erledigt: 'Erledigt' }

export function restText(tage: number): string {
  if (tage < 0) return `seit ${-tage} ${-tage === 1 ? 'Tag' : 'Tagen'} abgelaufen`
  if (tage === 0) return 'läuft heute ab'
  return `noch ${tage} ${tage === 1 ? 'Tag' : 'Tage'}`
}

/** Welche Erinnerung ist jetzt fällig? 0 = abgelaufen, sonst die kleinste erreichte Stufe; null = nichts zu tun. */
export function faelligeStufe(g: GenehmigungKern, heute: string, gesendet: Record<string, string> | null | undefined): number | null {
  if (g.erledigt) return null
  const tage = tageBis(g.gueltig_bis, heute)
  const stufe = tage < 0 ? 0 : [...STUFEN].reverse().find((s) => tage <= s)
  if (stufe === undefined) return null
  return gesendet?.[String(stufe)] ? null : stufe
}

/** Nach dem Versand als gesendet markieren: die Stufe und alle weiter entfernten (der Cron kann Tage ausgesetzt haben). */
export function markiere(gesendet: Record<string, string> | null | undefined, stufe: number, heute: string): Record<string, string> {
  const neu = { ...(gesendet ?? {}) }
  for (const s of [0, ...STUFEN]) if (s >= stufe) neu[String(s)] = neu[String(s)] || heute
  return neu
}

export interface Eingabe { art: string; behoerde: string | null; aktenzeichen: string | null; gueltig_von: string | null; gueltig_bis: string; notiz: string | null }
const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '')

export function pruefeEingabe(b: Record<string, unknown>): { ok: true; werte: Eingabe } | { ok: false; fehler: string } {
  const art = String(b.art ?? 'sondernutzung')
  if (!GENEHMIGUNG_ARTEN.some((x) => x.art === art)) return { ok: false, fehler: 'Unbekannte Art der Genehmigung.' }
  const bis = typeof b.gueltig_bis === 'string' ? b.gueltig_bis : ''
  if (!istIso(bis)) return { ok: false, fehler: 'Bitte „gültig bis“ als Datum eintragen.' }
  const vonRoh = typeof b.gueltig_von === 'string' ? b.gueltig_von : ''
  if (vonRoh && !istIso(vonRoh)) return { ok: false, fehler: 'Das Datum „gültig von“ ist ungültig.' }
  if (vonRoh && vonRoh > bis) return { ok: false, fehler: '„Gültig bis“ liegt vor „gültig von“.' }
  return { ok: true, werte: { art, behoerde: txt(b.behoerde, 120) || null, aktenzeichen: txt(b.aktenzeichen, 80) || null, gueltig_von: vonRoh || null, gueltig_bis: bis, notiz: txt(b.notiz, 1000) || null } }
}

// ---------- Gesamtliste: Stand der Abrechnung je Genehmigung ----------
/** keine = keine Gebühr vorgemerkt; offen = vorgemerkt, noch in keiner Rechnung; storniert zählt als noch abzurechnen. */
export type AbrechStand = 'keine' | 'offen' | 'in_rechnung' | 'bezahlt' | 'storniert' | 'verworfen'
export interface GebuehrKurz { netto: number; rechnung_nr: string | null; zahlung: 'offen' | 'in_rechnung' | 'bezahlt' | 'storniert' | 'verworfen' }
export const abrechStand = (g: { gebuehr?: GebuehrKurz | null }): AbrechStand => (g.gebuehr ? g.gebuehr.zahlung : 'keine')
export const ABRECH_TEXT: Record<AbrechStand, string> = { keine: 'keine Gebühr vorgemerkt', offen: 'noch nicht abgerechnet', in_rechnung: 'in Rechnung – Zahlung offen', bezahlt: 'abgerechnet und bezahlt', storniert: 'Rechnung storniert – neu abrechnen', verworfen: 'Gebühr verworfen' }
export function abrechText(g: { gebuehr?: GebuehrKurz | null }): string {
  const s = abrechStand(g)
  const nr = g.gebuehr?.rechnung_nr
  if (s === 'in_rechnung' && nr) return `in Rechnung ${nr} – Zahlung offen`
  if (s === 'bezahlt' && nr) return `abgerechnet mit Rechnung ${nr} – bezahlt`
  if (s === 'storniert' && nr) return `Rechnung ${nr} storniert – neu abrechnen`
  return ABRECH_TEXT[s]
}
export const LISTEN_FILTER = [
  { id: 'alle', label: 'Alle' },
  { id: 'zu_tun', label: 'Noch abzurechnen' },
  { id: 'in_rechnung', label: 'In Rechnung' },
  { id: 'bezahlt', label: 'Bezahlt' },
  { id: 'keine', label: 'Ohne Gebühr' },
] as const
export type ListenFilter = typeof LISTEN_FILTER[number]['id']
/** „Noch abzurechnen“ = Gebühr vorgemerkt, aber in keiner gültigen Rechnung (offen oder Rechnung storniert). */
export function passtFilter(g: { gebuehr?: GebuehrKurz | null }, f: ListenFilter): boolean {
  const s = abrechStand(g)
  if (f === 'alle') return true
  if (f === 'zu_tun') return s === 'offen' || s === 'storniert'
  if (f === 'keine') return s === 'keine' || s === 'verworfen'
  return s === f
}
export function zaehleFilter<T extends { gebuehr?: GebuehrKurz | null }>(liste: T[]): Record<ListenFilter, number> {
  const z = { alle: 0, zu_tun: 0, in_rechnung: 0, bezahlt: 0, keine: 0 } as Record<ListenFilter, number>
  for (const g of liste) for (const f of LISTEN_FILTER) if (passtFilter(g, f.id)) z[f.id]++
  return z
}
/** Summe der Gebühren netto, die noch in keiner gültigen Rechnung stehen. */
export const summeZuTun = (liste: { gebuehr?: GebuehrKurz | null }[]) => Math.round(liste.filter((g) => passtFilter(g, 'zu_tun')).reduce((s, g) => s + (g.gebuehr?.netto || 0), 0) * 100) / 100
