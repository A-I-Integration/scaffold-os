// „Noch abzurechnen“: von Hand erfasste Posten je Baustelle (optional mit Bezug auf eine Rechnung), die später in eine Rechnung übernommen werden.
// Reine Logik ohne Datenbank.

import { parseBetrag } from '@/lib/eingangsrechnung'

export const KATEGORIEN = ['baulage', 'zusatzleistung', 'material', 'standzeit', 'sonstiges', 'genehmigung', 'fremdleistung'] as const
export type PostenKategorie = typeof KATEGORIEN[number]
export const KATEGORIE_LABEL: Record<PostenKategorie, string> = { baulage: 'Lage der Baustelle / Erschwernis', zusatzleistung: 'Zusatzleistung', material: 'Material', standzeit: 'Standzeit', sonstiges: 'Sonstiges', genehmigung: 'Genehmigungsgebühr', fremdleistung: 'Weiterberechnung Fremdleistung' }
export type PostenStatus = 'offen' | 'abgerechnet' | 'verworfen'

export interface Abrechnungsposten {
  id: string
  project_id: string
  bezug_invoice_id: string | null
  /** Bezug zu einer Genehmigung der Baustelle (Genehmigungsgebühr) */
  genehmigung_id?: string | null
  /** Bezug zu einer externen Rechnung der Baustelle (Weiterberechnung an den Kunden) */
  eingangsrechnung_id?: string | null
  kategorie: PostenKategorie
  bezeichnung: string
  menge: number
  einheit: string
  einzelpreis: number
  notiz: string | null
  status: PostenStatus
  abgerechnet_invoice_id: string | null
  abgerechnet_invoice_number: string | null
  abgerechnet_am: string | null
  /** Status der Rechnung, mit der abgerechnet wurde (offen, bezahlt, ueberfaellig, storniert); nur bei abgerechneten Posten */
  rechnung_status?: string | null
  created_at: string
}

const runde = (n: number) => Math.round(n * 100) / 100
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Betrag eines Postens netto (Menge × Einzelpreis, auf Cent gerundet). */
export const postenNetto = (p: Pick<Abrechnungsposten, 'menge' | 'einzelpreis'>) => runde(Number(p.menge) * Number(p.einzelpreis))

export type PostenPruefung =
  | { ok: true; werte: { bezug_invoice_id: string | null; genehmigung_id: string | null; eingangsrechnung_id?: string; kategorie: PostenKategorie; bezeichnung: string; menge: number; einheit: string; einzelpreis: number; notiz: string | null } }
  | { ok: false; fehler: string }

export function pruefePosten(roh: Record<string, unknown>): PostenPruefung {
  const bezeichnung = typeof roh.bezeichnung === 'string' ? roh.bezeichnung.trim().slice(0, 300) : ''
  if (!bezeichnung) return { ok: false, fehler: 'Bitte eine Bezeichnung angeben.' }
  const kategorie = (roh.kategorie ?? 'sonstiges') as PostenKategorie
  if (!KATEGORIEN.includes(kategorie)) return { ok: false, fehler: 'Ungültige Kategorie.' }
  const menge = roh.menge === undefined || roh.menge === null || roh.menge === '' ? 1 : parseBetrag(roh.menge)
  if (menge === null || !(menge > 0) || menge > 1_000_000) return { ok: false, fehler: 'Die Menge muss größer als 0 sein.' }
  const preis = parseBetrag(roh.einzelpreis)
  if (preis === null || preis < 0 || preis > 100_000_000) return { ok: false, fehler: 'Bitte den Einzelpreis netto angeben (0 oder größer).' }
  const bezug = roh.bezug_invoice_id
  if (bezug !== undefined && bezug !== null && bezug !== '' && !(typeof bezug === 'string' && UUID.test(bezug))) return { ok: false, fehler: 'Ungültiger Rechnungsbezug.' }
  const gid = roh.genehmigung_id
  if (gid !== undefined && gid !== null && gid !== '' && !(typeof gid === 'string' && UUID.test(gid))) return { ok: false, fehler: 'Ungültiger Genehmigungsbezug.' }
  const eid = roh.eingangsrechnung_id
  if (eid !== undefined && eid !== null && eid !== '' && !(typeof eid === 'string' && UUID.test(eid))) return { ok: false, fehler: 'Ungültiger Bezug zur externen Rechnung.' }
  const einheit = typeof roh.einheit === 'string' && roh.einheit.trim() ? roh.einheit.trim().slice(0, 12) : 'Stk.'
  const notiz = typeof roh.notiz === 'string' ? roh.notiz.trim().slice(0, 1000) : ''
  return { ok: true, werte: { bezug_invoice_id: typeof bezug === 'string' && bezug ? bezug : null, genehmigung_id: typeof gid === 'string' && gid ? gid : null, ...(typeof eid === 'string' && eid ? { eingangsrechnung_id: eid } : {}), kategorie, bezeichnung, menge: Math.round(menge * 1000) / 1000, einheit, einzelpreis: runde(preis), notiz: notiz || null } }
}

export interface PostenSumme { anzahl: number; netto: number }
export function summierePosten(liste: Pick<Abrechnungsposten, 'menge' | 'einzelpreis' | 'status'>[], status: PostenStatus = 'offen'): PostenSumme {
  let netto = 0, anzahl = 0
  for (const p of liste) if (p.status === status) { anzahl++; netto += postenNetto(p) }
  return { anzahl, netto: runde(netto) }
}

/** Positionen für das Rechnungsformular (Format der Rechnungspositionen). */
export function alsRechnungsPositionen(liste: Pick<Abrechnungsposten, 'bezeichnung' | 'menge' | 'einheit' | 'einzelpreis'>[]) {
  return liste.map((p) => ({ bezeichnung: p.bezeichnung, menge: Number(p.menge), einheit: p.einheit || 'Stk.', einzelpreis: Number(p.einzelpreis) }))
}

/** Welche übernommenen Posten stehen nach dem Bearbeiten wirklich noch als Position auf der Rechnung? (nur diese gelten als abgerechnet) */
export function aufRechnungVorhanden(uebernommen: { id: string; bezeichnung: string }[], positionen: { bezeichnung: string }[]): string[] {
  const vorhanden = new Map<string, number>()
  for (const p of positionen) vorhanden.set(p.bezeichnung.trim(), (vorhanden.get(p.bezeichnung.trim()) || 0) + 1)
  const ids: string[] = []
  for (const u of uebernommen) {
    const k = u.bezeichnung.trim()
    const n = vorhanden.get(k) || 0
    if (n > 0) { ids.push(u.id); vorhanden.set(k, n - 1) }
  }
  return ids
}

export type GebuehrStatus = 'offen' | 'abgerechnet' | 'verworfen'
export interface GebuehrAnzeige { id: string; netto: number; status: GebuehrStatus; rechnung_nr: string | null; zahlung: ZahlStand }

/** Weg eines Postens: noch nicht in einer Rechnung → in Rechnung (Zahlung offen) → bezahlt. Storniert = Rechnung wurde storniert, Posten muss neu abgerechnet werden. */
export type ZahlStand = 'offen' | 'in_rechnung' | 'bezahlt' | 'storniert' | 'verworfen'
export function zahlStand(p: Pick<Abrechnungsposten, 'status'> & { rechnung_status?: string | null }): ZahlStand {
  if (p.status === 'verworfen') return 'verworfen'
  if (p.status === 'offen') return 'offen'
  if (p.rechnung_status === 'bezahlt') return 'bezahlt'
  if (p.rechnung_status === 'storniert') return 'storniert'
  return 'in_rechnung'
}
export const ZAHL_TEXT: Record<ZahlStand, string> = { offen: 'noch nicht abgerechnet', in_rechnung: 'in Rechnung – Zahlung offen', bezahlt: 'bezahlt', storniert: 'Rechnung storniert – neu abrechnen', verworfen: 'verworfen' }

/** Zeile der Genehmigungsgebühr für die Anzeige an der Genehmigung (nimmt je Genehmigung den aktuellsten nicht verworfenen Posten, sonst den neuesten). */
export function gebuehrAnzeige(posten: (Pick<Abrechnungsposten, 'id' | 'menge' | 'einzelpreis' | 'status' | 'abgerechnet_invoice_number' | 'created_at'> & { rechnung_status?: string | null })[]): GebuehrAnzeige | null {
  if (!posten.length) return null
  const neueste = (l: typeof posten) => [...l].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]
  const aktiv = posten.filter((p) => p.status !== 'verworfen')
  const p = aktiv.length ? neueste(aktiv) : neueste(posten)
  return { id: p.id, netto: postenNetto(p), status: p.status, rechnung_nr: p.abgerechnet_invoice_number || null, zahlung: zahlStand(p) }
}

/** Anzahl offener Genehmigungsgebühren je Baustelle (für „Noch keine Rechnung“ in der Monatsabrechnung). */
export function offeneGenehmigungsgebuehren(posten: Pick<Abrechnungsposten, 'project_id' | 'kategorie' | 'status'>[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const p of posten) if (p.kategorie === 'genehmigung' && p.status === 'offen') m.set(p.project_id, (m.get(p.project_id) || 0) + 1)
  return m
}

/** Vorschlag für die Weiterberechnung einer externen Rechnung: Nettobetrag der Rechnung, neutrale Bezeichnung ohne Namen des Lieferanten. */
export function weiterVorschlag(e: { netto: number; art: string }): { betrag: string; bezeichnung: string } {
  const was = e.art === 'material' ? 'Material' : 'Fremdleistung'
  return { betrag: Number(e.netto).toFixed(2).replace('.', ','), bezeichnung: `${was} laut Aufwand` }
}
/** Aufschlag der Weiterberechnung gegenüber dem Einkauf in Prozent (eine Nachkommastelle); null, wenn der Einkauf 0 ist. */
export function weiterAufschlag(einkaufNetto: number, weiterNetto: number): number | null {
  if (!(einkaufNetto > 0)) return null
  return Math.round(((weiterNetto - einkaufNetto) / einkaufNetto) * 1000) / 10
}
