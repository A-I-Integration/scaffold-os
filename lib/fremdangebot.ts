import type { FremdPosition } from '@/lib/fremdangebot-lesen'

// ============================================================
// SCAFFOLD OS – Angebot eines Nachunternehmers: Aufschlag und Summen, Markierung von Sätzen zum Prüfen (reine Logik)
// Geld wird in Cent gerechnet. Der Aufschlag gilt je Position (eigener Wert, sonst der allgemeine). Eventualpositionen bekommen den
// Aufschlag auch, zählen aber nicht in die Summe.
// ============================================================

export const MAX_AUFSCHLAG = 500

/** Aufschlag in Prozent: nur endliche Zahlen von 0 bis 500; alles andere zählt als 0. */
export const aufschlagWert = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) ? Math.min(MAX_AUFSCHLAG, Math.max(0, n)) : 0
}

/** Einzelpreis mit Aufschlag, auf ganze Cent gerundet. */
export const verkaufsEpCent = (epEuro: number, prozent: number): number => Math.round(epEuro * 100 * (1 + prozent / 100) + 1e-9)

export interface BerechnetePosition { ekCent: number | null; vkEpCent: number; vkGesamtCent: number | null; prozent: number; eventual: boolean }
export interface AngebotSummen {
  zeilen: BerechnetePosition[]
  ekNettoCent: number
  vkNettoCent: number
  margeCent: number
  /** Marge bezogen auf den Verkaufspreis; null bei Summe 0 */
  margeProzent: number | null
  ustCent: number
  bruttoCent: number
}

export function berechneAngebot(positionen: FremdPosition[], allgemeinProzent: number, ustSatz = 19): AngebotSummen {
  const basis = aufschlagWert(allgemeinProzent)
  let ek = 0, vk = 0
  const zeilen = positionen.map((p): BerechnetePosition => {
    const prozent = p.prozent === null || p.prozent === undefined ? basis : aufschlagWert(p.prozent)
    const vkEp = verkaufsEpCent(p.ep, prozent)
    if (p.eventual) return { ekCent: null, vkEpCent: vkEp, vkGesamtCent: null, prozent, eventual: true }
    const ekGesamt = Math.round(p.menge * Math.round(p.ep * 100 + 1e-9))
    const vkGesamt = Math.round(p.menge * vkEp)
    ek += ekGesamt; vk += vkGesamt
    return { ekCent: ekGesamt, vkEpCent: vkEp, vkGesamtCent: vkGesamt, prozent, eventual: false }
  })
  const ust = Math.round(vk * ustSatz / 100)
  return { zeilen, ekNettoCent: ek, vkNettoCent: vk, margeCent: vk - ek, margeProzent: vk > 0 ? Math.round(((vk - ek) / vk) * 1000) / 10 : null, ustCent: ust, bruttoCent: vk + ust }
}

/**
 * Gründe, warum ein Satz aus dem Angebot des Anbieters vor der Übernahme geprüft werden sollte.
 * `anbieterName` stammt aus der Grußformel des Angebots (nie fest im Code); fehlt er, greifen die allgemeinen Muster.
 */
export function pruefGruende(text: string, anbieterName?: string | null): string[] {
  const g: string[] = []
  const name = (anbieterName || '').trim()
  const kern = name.replace(/\b(GmbH|KG|AG|UG|OHG|mbH|Co\.?|&|und)\b/gi, ' ').split(/\s+/).filter((w) => w.length >= 4)
  if ((name && text.toLowerCase().includes(name.toLowerCase())) || kern.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text))) g.push('Firmenname')
  else if (/\bFirma\s+[A-ZÄÖÜ]|\b(GmbH|KG|UG|OHG|AG)\b/.test(text)) g.push('Firmenname')
  if (/(?:€|EUR)\s*\d|\d[\d.,]*\s*(?:€|EUR)\b/i.test(text)) g.push('Betrag')
  if (/\bLager\b|\bNiederlassung\b|\bStandort\b/i.test(text)) g.push('Ortsangabe')
  if (/www\.|https?:|\b[a-z0-9-]+\.(de|com|net)\b|@/i.test(text)) g.push('Link oder Adresse')
  return g
}

export const GRUND_TEXT: Record<string, string> = {
  Firmenname: 'nennt eine Firma',
  Betrag: 'nennt einen Betrag des Anbieters',
  Ortsangabe: 'nennt einen Lager- oder Standortbezug',
  'Link oder Adresse': 'enthält einen Link oder eine Adresse',
}

// ─── Eingabeprüfung (Server und Tests) ───
import type { FremdHinweis } from '@/lib/fremdangebot-lesen'

const txt = (v: unknown, max: number): string => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, max)
const zahl = (v: unknown, min: number, max: number): number | null => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : null }

/** Positionen aus einer Eingabe prüfen und säubern; null = Eingabe unbrauchbar (Grund in `fehler`). */
export function bereinigePositionen(v: unknown): { ok: true; positionen: FremdPosition[] } | { ok: false; fehler: string } {
  if (!Array.isArray(v) || v.length === 0) return { ok: false, fehler: 'Das Angebot braucht mindestens eine Position.' }
  if (v.length > 200) return { ok: false, fehler: 'Zu viele Positionen (höchstens 200).' }
  const out: FremdPosition[] = []
  for (const [i, r] of v.entries()) {
    const p = (r ?? {}) as Record<string, unknown>
    const menge = zahl(p.menge, 0, 1_000_000), ep = zahl(p.ep, 0, 10_000_000)
    const text = txt(p.text, 3000)
    if (menge === null || ep === null) return { ok: false, fehler: `Position ${i + 1}: Menge und Einzelpreis müssen Zahlen sein (nicht negativ).` }
    if (!text) return { ok: false, fehler: `Position ${i + 1}: Bitte einen Text eintragen.` }
    const prozent = p.prozent === null || p.prozent === undefined || p.prozent === '' ? null : zahl(p.prozent, 0, MAX_AUFSCHLAG)
    if (p.prozent !== null && p.prozent !== undefined && p.prozent !== '' && prozent === null) return { ok: false, fehler: `Position ${i + 1}: Der Aufschlag muss zwischen 0 und ${MAX_AUFSCHLAG} Prozent liegen.` }
    const eventual = p.eventual === true
    out.push({ pos: txt(p.pos, 20) || String(i + 1), ueberschrift: txt(p.ueberschrift, 200) || null, menge, einheit: txt(p.einheit, 20), text, ep, eventual, gesamt: eventual ? null : zahl(p.gesamt, 0, 1e9), prozent })
  }
  return { ok: true, positionen: out }
}

export function bereinigeHinweise(v: unknown): FremdHinweis[] {
  if (!Array.isArray(v)) return []
  return v.slice(0, 200).map((r) => ({ art: (r as { art?: unknown })?.art === 'ueberschrift' ? 'ueberschrift' as const : 'punkt' as const, text: txt((r as { text?: unknown })?.text, 2000) })).filter((h) => h.text)
}
