// ============================================================
// SCAFFOLD OS – Lieferschein zur Materialvermietung (reine Logik): aus den Positionen der Vermietung die Teileliste
// (Pos., Menge, Art.-Nr., Bezeichnung, Gewicht) und die Kopf-Angaben für den Lieferschein-PDF bauen. Keine Preise: der Lieferschein
// geht an Lager, Fahrer und Kunde. Gewicht je Zeile = Menge × Gewicht je Einheit, nur wo das Gewicht bekannt ist.
// ============================================================

import type { VermietungPosition } from '@/lib/materialvermietung'
import type { DeliveryNote } from '@/lib/invoice-pdf'

export interface TeilelisteZeile { pos: number; menge: number; einheit: string; artikelnr: string; bezeichnung: string; gewichtKg: number | null }

const rund = (n: number) => Math.round(n * 100 + 1e-9) / 100

export function teilelisteAusVermietung(positionen: VermietungPosition[]): { zeilen: TeilelisteZeile[]; gesamtKg: number; ohneGewicht: number } {
  const zeilen = positionen.filter((p) => p.menge > 0 && p.bezeichnung.trim()).map((p, i) => ({
    pos: i + 1,
    menge: p.menge,
    einheit: p.einheit || 'Stk.',
    artikelnr: p.sku || '',
    bezeichnung: p.bezeichnung.trim(),
    gewichtKg: p.gewicht_kg && p.gewicht_kg > 0 ? rund(p.menge * p.gewicht_kg) : null,
  }))
  return { zeilen, gesamtKg: rund(zeilen.reduce((s, z) => s + (z.gewichtKg ?? 0), 0)), ohneGewicht: zeilen.filter((z) => z.gewichtKg === null).length }
}

export interface LieferscheinVermietungEingabe {
  nummer: string
  customer_name: string
  customer_address: string | null
  mietbeginn: string
  bemerkung?: string | null
  /** Kopfzeilen der Teileliste (z. B. aus dem eingelesenen Hersteller-PDF) */
  kopf?: string[]
}

/** Lieferschein-Daten im Format des bestehenden Lieferschein-PDFs. Die Vermietungsnummer ist die Lieferscheinnummer. */
export function lieferscheinAusVermietung(v: LieferscheinVermietungEingabe, firma: unknown): { ln: DeliveryNote; leistung: string; einleitung: string } {
  return {
    ln: {
      id: v.nummer, ls_number: v.nummer, project_id: null, customer_name: v.customer_name, customer_address: v.customer_address,
      type: 'aufbau', performed_date: v.mietbeginn, materials: [], notes: v.bemerkung?.trim() || null,
      signed_by_name: null, signature_data_url: null, company_snapshot: firma, created_at: v.mietbeginn,
    },
    leistung: 'Materialvermietung',
    einleitung: 'Folgendes Material wurde zur Miete übergeben. Bitte Menge und Zustand bei Übergabe prüfen und den Empfang unten bestätigen.',
  }
}
