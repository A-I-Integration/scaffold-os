// ============================================================
// SCAFFOLD OS – Rechnungserfassung (reine Logik, kein UI)
//
// Eine Zeile = Positionsnummer, Art, Menge, Einheit, Kurztext, Basispreis, Auf/Ab in %, Einzelpreis, Gesamt.
//  • Mit Basispreis: Einzelpreis = Basispreis × Auf/Ab ÷ 100 (auf Cent), leeres Auf/Ab = 100 %. Das ist dieselbe Regel wie bei
//    Listenpreis × Faktor in den strukturierten Positionen (preisMitFaktor).
//  • Ohne Basispreis: der Einzelpreis wird direkt eingegeben.
//  • Gesamt = Menge × Einzelpreis, je Position auf Cent gerundet; die Rechnungssumme ist die Summe dieser gerundeten Gesamtpreise.
//  • Steuer = Netto × Satz, auf Cent gerundet.
// Gespeichert wird über denselben Server-Weg wie alle Rechnungen (Rechnungsnummer, Abrechnungsprüfung, Freigabe).
// ============================================================
import { bereinigePosition, preisMitFaktor, POSITION_ARTEN, type PositionArt, type StrukturPosition } from '@/lib/rechnung-position'

export interface ErfassZeile {
  id: string
  art: PositionArt | ''
  menge: number | null
  einheit: string
  kurztext: string
  basispreis: number | null
  /** Auf-/Abschlag als Faktor in % (100 = unverändert); leer = 100 */
  faktorProzent: number | null
  /** direkt eingegebener Einzelpreis (gilt nur, wenn kein Basispreis gesetzt ist) */
  einzelpreis: number | null
}

export type RechnungsTyp = 'standard' | 'abschlag' | 'schluss'

export interface ErfassKopf {
  typ: RechnungsTyp
  projectId: string
  customerId: string
  kundeName: string
  kundeAnschrift: string
  rechnungsdatum: string
  faelligAm: string
  leistungVon: string
  leistungBis: string
  steuersatz: number
  geruestNr: string
  betreff: string
}

const runde = (n: number) => Math.round((n + Number.EPSILON * Math.sign(n)) * 100) / 100
let zaehler = 0
export const neueZeilenId = () => `ez-${Date.now().toString(36)}-${(zaehler++).toString(36)}`

export const leereZeile = (v: Partial<ErfassZeile> = {}): ErfassZeile => ({ id: neueZeilenId(), art: '', menge: null, einheit: 'Stk.', kurztext: '', basispreis: null, faktorProzent: null, einzelpreis: null, ...v })

export function einzelpreisVon(z: ErfassZeile): number {
  if (z.basispreis != null && Number.isFinite(z.basispreis)) return preisMitFaktor(z.basispreis, z.faktorProzent != null && z.faktorProzent > 0 ? z.faktorProzent : 100)
  return z.einzelpreis != null && Number.isFinite(z.einzelpreis) ? z.einzelpreis : 0
}
export const gesamtVon = (z: ErfassZeile): number => runde((z.menge ?? 0) * einzelpreisVon(z))
/** Eine Zeile zählt, sobald sie Text, Menge oder Preis enthält; ganz leere Zeilen werden ignoriert. */
export const istLeer = (z: ErfassZeile): boolean => !z.kurztext.trim() && !z.menge && z.basispreis == null && z.einzelpreis == null

export interface Summenblock { netto: number; steuer: number; brutto: number; positionen: number }
export function summenblock(zeilen: ErfassZeile[], steuersatz: number): Summenblock {
  const benutzt = zeilen.filter((z) => !istLeer(z))
  const netto = runde(benutzt.reduce((s, z) => s + gesamtVon(z), 0))
  const steuer = runde((netto * (Number.isFinite(steuersatz) ? steuersatz : 0)) / 100)
  return { netto, steuer, brutto: runde(netto + steuer), positionen: benutzt.length }
}

export interface Pruefung { fehler: string[]; zeilenFehler: Map<string, string> }

const ISO = /^\d{4}-\d{2}-\d{2}$/
export function pruefeErfassung(kopf: ErfassKopf, zeilen: ErfassZeile[]): Pruefung {
  const fehler: string[] = []
  const zeilenFehler = new Map<string, string>()
  if (!kopf.kundeName.trim()) fehler.push('Kunde fehlt.')
  if (!ISO.test(kopf.rechnungsdatum)) fehler.push('Rechnungsdatum fehlt.')
  if (kopf.faelligAm && ISO.test(kopf.faelligAm) && ISO.test(kopf.rechnungsdatum) && kopf.faelligAm < kopf.rechnungsdatum) fehler.push('Fälligkeit liegt vor dem Rechnungsdatum.')
  if (kopf.leistungVon && kopf.leistungBis && kopf.leistungBis < kopf.leistungVon) fehler.push('Leistungszeitraum: „bis“ liegt vor „von“.')
  if (!(kopf.steuersatz >= 0 && kopf.steuersatz <= 100)) fehler.push('Steuersatz ungültig.')
  const benutzt = zeilen.filter((z) => !istLeer(z))
  if (benutzt.length === 0) fehler.push('Mindestens eine Position erfassen.')
  for (const z of benutzt) {
    if (!z.kurztext.trim()) zeilenFehler.set(z.id, 'Kurztext fehlt.')
    else if (!z.menge) zeilenFehler.set(z.id, 'Menge fehlt.')
    else if (z.faktorProzent != null && !(z.faktorProzent > 0 && z.faktorProzent <= 1000)) zeilenFehler.set(z.id, 'Auf/Ab % muss zwischen 0 und 1000 liegen.')
    else if (einzelpreisVon(z) === 0) zeilenFehler.set(z.id, 'Preis fehlt.')
    else if (z.menge < 0) zeilenFehler.set(z.id, 'Menge darf nicht negativ sein (Gutschrift über „Gutschrift“ anlegen).')
  }
  if (zeilenFehler.size > 0) fehler.push(`${zeilenFehler.size} Position(en) unvollständig.`)
  return { fehler, zeilenFehler }
}

export function zeilenAlsPositionen(zeilen: ErfassZeile[]): StrukturPosition[] {
  return zeilen.filter((z) => !istLeer(z)).map((z) => {
    const faktor = z.faktorProzent != null && z.faktorProzent > 0 ? z.faktorProzent : undefined
    return bereinigePosition({
      bezeichnung: z.kurztext, menge: z.menge ?? 0, einheit: z.einheit, einzelpreis: einzelpreisVon(z),
      art: z.art && (POSITION_ARTEN as readonly string[]).includes(z.art) ? z.art : undefined,
      listenpreis: z.basispreis ?? undefined, faktorProzent: z.basispreis != null ? faktor : undefined,
    })
  })
}

const dat = (iso: string) => iso.split('-').reverse().join('.')

/** Körper für POST /api/invoices. Der Server kennt nur ein Leistungsdatum: das Ende des Zeitraums; der volle Zeitraum steht zusätzlich im Hinweistext. */
export function baueRechnungBody(kopf: ErfassKopf, zeilen: ErfassZeile[]): Record<string, unknown> {
  const zeitraum = kopf.leistungVon && kopf.leistungBis && kopf.leistungVon !== kopf.leistungBis ? `Leistungszeitraum: ${dat(kopf.leistungVon)} bis ${dat(kopf.leistungBis)}` : ''
  const notes = [kopf.betreff.trim(), zeitraum].filter(Boolean).join('\n')
  return {
    ...(kopf.projectId ? { project_id: kopf.projectId } : {}),
    ...(kopf.customerId ? { customer_id: kopf.customerId } : {}),
    customer_name: kopf.kundeName.trim(),
    ...(kopf.kundeAnschrift.trim() ? { customer_address: kopf.kundeAnschrift.trim() } : {}),
    invoice_type: kopf.typ,
    invoice_date: kopf.rechnungsdatum,
    ...(kopf.faelligAm ? { due_date: kopf.faelligAm } : {}),
    tax_rate: kopf.steuersatz,
    ...(kopf.leistungBis || kopf.leistungVon ? { leistungsdatum: kopf.leistungBis || kopf.leistungVon } : {}),
    ...(kopf.geruestNr.trim() ? { geruest_nr: kopf.geruestNr.trim() } : {}),
    ...(notes ? { notes } : {}),
    positions: zeilenAlsPositionen(zeilen),
  }
}
