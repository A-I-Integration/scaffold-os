// ============================================================
// SCAFFOLD OS – Aufstellung für den Kunden: Gerüstleistung nach Fassaden statt Materialliste (reine Logik)
//
// Der Kunde bekommt im Angebot keine Liste jedes einzelnen Bauteils, sondern die Gerüstleistung je Fassade
// (Abschnitt) mit Fläche und Preis. Die Zeilen entstehen aus derselben Funktion, mit der beim Abrechnen die
// Rechnungspositionen gebildet werden (geruestPositionen) – Angebot und Rechnung zeigen also dieselben Positionen,
// und die Summe ist immer der Gerüstpreis des Angebots.
//
// Welche Darstellung im Angebot steht, wird bei den Angebots-Anpassungen gespeichert (`angebotAnsicht`):
//   'fassaden' (Vorgabe) = Leistung nach Fassaden · 'material' = Materialliste wie bisher
// ============================================================

import { geruestPositionen, type AufmassAbschnitt } from '@/lib/aufmass-rechnung'
import type { StrukturPosition } from '@/lib/rechnung-position'

export type AngebotAnsicht = 'fassaden' | 'material'
export const ANSICHT_NAME: Record<AngebotAnsicht, string> = { fassaden: 'Leistung nach Fassaden', material: 'Materialliste' }
/** Gespeicherte Darstellung; alles Unbekannte (auch alte Aufträge ohne Angabe) gilt als 'fassaden'. */
export const angebotAnsicht = (anpassungen: unknown): AngebotAnsicht =>
  (anpassungen as { angebotAnsicht?: unknown } | null | undefined)?.angebotAnsicht === 'material' ? 'material' : 'fassaden'

export type PreisModus = 'ki' | 'festpreis' | 'pauschale' | 'lv'
const zahl = (v: unknown): number => { const n = parseFloat(String(v ?? '').trim().replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0 }
const cent = (v: number) => Math.round(v * 100) / 100

/** Text der Sammelposition, wenn nicht nach Fassaden aufgeteilt werden kann (eine Fassade oder keine Flächen). */
export function sammelText(preisModus: PreisModus, flaecheM2: number | null | undefined, festpreisProM2: string): string {
  if (preisModus === 'pauschale') return 'Gerüstbau gemäß Angebot (Pauschale)'
  if (preisModus === 'festpreis') return `Gerüstbau gemäß Angebot (${flaecheM2 ?? '–'} m² × ${festpreisProM2.replace('.', ',')} €/m²)`
  return 'Gerüstbau gemäß Angebot (Material, Arbeit, Transport)'
}

export interface GeruestEingabe {
  /** Gerüstpreis netto laut Angebot */
  basis: number
  flaecheM2: number | null | undefined
  preisModus: PreisModus
  /** Eingabefeld „Festpreis je m²“ (Text, Komma oder Punkt) */
  festpreisProM2: string
  abschnitte?: AufmassAbschnitt[]
  /** interne Zulagen sind im Gerüstpreis eingerechnet: überall gleicher Preis je m² */
  einheitlichJeM2?: boolean
}
/** Gerüstpositionen für Angebot und Rechnung: je Fassade eine Zeile, sonst eine Sammelposition. */
export function geruestZeilen(e: GeruestEingabe): StrukturPosition[] {
  return geruestPositionen({
    basis: e.basis,
    flaecheM2: e.flaecheM2 ?? 0,
    festpreisProM2: e.preisModus === 'festpreis' ? zahl(e.festpreisProM2) || undefined : undefined,
    abschnitte: e.abschnitte,
    einheitlichJeM2: e.einheitlichJeM2,
    pauschaleText: sammelText(e.preisModus, e.flaecheM2, e.festpreisProM2),
  })
}

export interface AufstellungZeile { pos: number; leistung: string; menge: number; einheit: string; einzelpreis: number; gesamt: number }
export interface Aufstellung { zeilen: AufstellungZeile[]; summe: number; /** true = je Fassade aufgeteilt, false = eine Sammelposition */ aufgeteilt: boolean }
/** Aufstellung fürs Angebot (Bildschirm und PDF). */
export function kundenAufstellung(e: GeruestEingabe): Aufstellung {
  const pos = geruestZeilen(e)
  const zeilen = pos.map((p, i) => ({ pos: i + 1, leistung: p.bezeichnung, menge: p.menge, einheit: p.einheit, einzelpreis: p.einzelpreis, gesamt: cent(p.menge * p.einzelpreis) }))
  return { zeilen, summe: cent(pos.reduce((s, p) => s + p.menge * p.einzelpreis, 0)), aufgeteilt: zeilen.length > 1 }
}
