// ============================================================
// SCAFFOLD OS – Aufmaß-Cockpit: Kalkulation (reine Logik, ohne Datenbank)
//
// Zeigt die Positionen des Angebots mit Menge, Einzelpreis und Summe. Es wird nichts neu gerechnet:
// die Zeilen kommen aus derselben Funktion wie Angebot und Rechnung (lib/schlussrechnung.ts, Basis „angebot“).
// Ohne Berechnung aus Schritt 6 (bzw. ohne Festpreis/Pauschale) gibt es keine Zeilen.
// ============================================================
import { baueRechnungsPositionen, eingabeAusProjektData, summeNetto } from './schlussrechnung'

export interface KalkZeile { bezeichnung: string; menge: number; einheit: string; einzelpreis: number; gesamt: number }
export interface Kalkulation { vorhanden: boolean; zeilen: KalkZeile[]; netto: number }

const runde = (n: number) => Math.round(n * 100) / 100

export function kalkulationAus(data: unknown, kranTagessatz: number): Kalkulation {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  if (!d.kiResult && !d.festpreisProM2 && !d.pauschale) return { vorhanden: false, zeilen: [], netto: 0 }
  try {
    const pos = baueRechnungsPositionen({ eingabe: eingabeAusProjektData(d, kranTagessatz), basis: 'angebot' })
    const zeilen = pos.map((p) => ({ bezeichnung: String(p.bezeichnung || ''), menge: Number(p.menge) || 0, einheit: String(p.einheit || ''), einzelpreis: Number(p.einzelpreis) || 0, gesamt: runde((Number(p.menge) || 0) * (Number(p.einzelpreis) || 0)) }))
    return { vorhanden: zeilen.length > 0, zeilen, netto: summeNetto(pos) }
  } catch { return { vorhanden: false, zeilen: [], netto: 0 } }
}
