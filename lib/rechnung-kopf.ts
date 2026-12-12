// ============================================================
// SCAFFOLD OS – Bezugsangaben im Rechnungskopf und Zahlungsaufstellung (reine Logik)
//
// Beide PDFs (Browser und E-Rechnung) benutzen dieselben Zeilen. Es wird nur gedruckt, was tatsächlich vorliegt:
// nichts wird geraten oder ergänzt. Die Daten kommen vom Server (lib/rechnung-kopf-server.ts), gespeichert wird nichts zusätzlich.
// ============================================================

export interface KopfBezug {
  /** Name des Projekts (Bauvorhaben) */
  projekt_name?: string | null
  /** Bestellnummer des Kunden aus dem Projekt */
  bestellnummer?: string | null
  /** Zwischen-/Schlussaufmaß, aus dem diese Rechnung stammt, z. B. „ZA-02, Stichtag 30.11.2026“ */
  aufmass_bezug?: string | null
}

export interface ZahlungsStand {
  invoice_type?: string | null
  status?: string
  gross_amount: number | string
  paid_amount?: number | string | null
  offen_zentral?: number | null
}

const runde2 = (n: number) => Math.round(n * 100) / 100
const zahl = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }

/** Bezugszeilen für den Kopf: leere Angaben entfallen. */
export function kopfBezugTeile(inv: KopfBezug): string[] {
  const t = (s?: string | null) => (typeof s === 'string' ? s.trim() : '')
  return [
    t(inv.projekt_name) ? `Projekt: ${t(inv.projekt_name)}` : '',
    t(inv.bestellnummer) ? `Bestellnummer: ${t(inv.bestellnummer)}` : '',
    t(inv.aufmass_bezug) ? `Aufmaß: ${t(inv.aufmass_bezug)}` : '',
  ].filter(Boolean)
}

/**
 * Zahlungsaufstellung: nur wenn auf die Rechnung schon gezahlt wurde (Teilzahlung).
 * Offen = zentral berechneter Wert (Zahlungen und Gutschriften), sonst Rechnungsbetrag minus Zahlungen, nie unter 0.
 * Gutschriften und stornierte Rechnungen bekommen keine Aufstellung.
 */
export function zahlungsAufstellung(inv: ZahlungsStand): { brutto: number; gezahlt: number; offen: number } | null {
  if (inv.invoice_type === 'gutschrift' || inv.status === 'storniert') return null
  const gezahlt = runde2(zahl(inv.paid_amount))
  if (!(gezahlt > 0)) return null
  const brutto = runde2(zahl(inv.gross_amount))
  const offen = typeof inv.offen_zentral === 'number' && Number.isFinite(inv.offen_zentral) ? inv.offen_zentral : brutto - gezahlt
  return { brutto, gezahlt, offen: Math.max(0, runde2(offen)) }
}

/** „ZA-02, Stichtag 30.11.2026“ aus den Zwischenaufmaßen des Projekts; leer, wenn keines mit dieser Rechnung verknüpft ist. */
export function aufmassBezugZu(rechnungId: string, liste: { nr: number; stichtag: string; rechnungId?: string }[]): string | null {
  const z = liste.find((x) => x.rechnungId === rechnungId)
  if (!z) return null
  const m = String(z.stichtag).match(/^(\d{4})-(\d{2})-(\d{2})/)
  const nr = `ZA-${String(z.nr).padStart(2, '0')}`
  return m ? `${nr}, Stichtag ${m[3]}.${m[2]}.${m[1]}` : nr
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
const deDatum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`

/**
 * Leistungszeitraum für den Kopf: nur wenn ein Beginn UND ein Ende (leistungsdatum) vorliegen und der Beginn vor dem Ende liegt.
 * Sonst bleibt es beim einzelnen Leistungsdatum (Ende bzw. Rechnungsdatum). Es wird nichts abgeleitet oder geraten.
 */
export function leistungszeitraumTeil(inv: { leistung_von?: string | null; leistungsdatum?: string | null }): { von: string; bis: string; text: string } | null {
  const von = inv.leistung_von, bis = inv.leistungsdatum
  if (typeof von !== 'string' || typeof bis !== 'string' || !ISO.test(von) || !ISO.test(bis) || von >= bis) return null
  return { von, bis, text: `Leistungszeitraum: ${deDatum(von)} – ${deDatum(bis)}` }
}
