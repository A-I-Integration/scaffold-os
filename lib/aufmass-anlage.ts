// ============================================================
// SCAFFOLD OS – Zusammenstellung zum Aufmaß als Anlage der Rechnung (reine Logik)
//
// Verbindung Rechnung ↔ Aufmaß: Beim Anlegen einer Rechnung aus der Massenermittlung wird der Abrechnungsstand
// (Stichtag + Rechnungsnummer) im Auftrag festgehalten (projects.data.aufmassStand.abrechnungen). Die Rechnung findet
// ihre Zusammenstellung über die eigene Rechnungsnummer; die laufende Nummer ist die Position in der Reihe der Stände.
// Kein eigenes Feld an der Rechnung nötig.
// ============================================================
import { berechneAufmass, type AmAbrechnungsStand, type AufmassErgebnis, type AufmassStand } from './aufmass-kern'
import type { ZusammenstellungKopf } from './aufmass-zusammenstellung-pdf'

export interface AnlageStand { abrechnung: AmAbrechnungsStand; lfdNr: number }

/** Festgehaltener Stand zu einer Rechnungsnummer; null, wenn die Rechnung nicht aus dem Aufmaß kommt. */
export function standFuerRechnung(stand: AufmassStand | null | undefined, rechnungNr: string | null | undefined): AnlageStand | null {
  const nr = String(rechnungNr ?? '').trim()
  if (!stand || !nr) return null
  const sortiert = [...stand.abrechnungen].sort((a, b) => (a.stichtag < b.stichtag ? -1 : a.stichtag > b.stichtag ? 1 : a.festgehaltenAm.localeCompare(b.festgehaltenAm)))
  const i = sortiert.findIndex((a) => a.rechnungNr.trim() === nr)
  return i < 0 ? null : { abrechnung: sortiert[i], lfdNr: i + 1 }
}

/** Aufmaß zum Stichtag des festgehaltenen Stands rechnen (so, wie es abgerechnet wurde). */
export function ergebnisZumStand(stand: AufmassStand, anlage: AnlageStand): AufmassErgebnis {
  return berechneAufmass(stand.aufmass, { abrechnungsende: anlage.abrechnung.stichtag })
}

const zeile = (teile: (string | null | undefined)[], trenner = ' · ') => teile.map((t) => (t ?? '').toString().trim()).filter(Boolean).join(trenner)

export interface AnlageKopfEingabe {
  firma: { name?: string | null; company_name?: string | null; street?: string | null; zip?: string | null; city?: string | null } | null
  kunde: { name?: string | null; street?: string | null; zip?: string | null; city?: string | null; kundennummer?: string | number | null } | null
  projekt: { name?: string | null; adresse?: string | null } | null
  rechnungNr: string
  rechnungsdatum: string
  projektnummer?: string | null
  lfdNr: number
}

export function anlageKopf(e: AnlageKopfEingabe): ZusammenstellungKopf {
  const f = e.firma, k = e.kunde
  return {
    absender: zeile([f?.company_name ?? f?.name, f?.street, zeile([f?.zip, f?.city], ' ')]),
    empfaenger: zeile([k?.name, k?.street, zeile([k?.zip, k?.city], ' ')]),
    bauvorhaben: e.projekt?.name || '',
    baustellenAnschrift: e.projekt?.adresse || undefined,
    rechnungNr: e.rechnungNr,
    datum: e.rechnungsdatum,
    projektnummer: e.projektnummer || undefined,
    kundennummer: k?.kundennummer != null && k.kundennummer !== '' ? String(k.kundennummer) : undefined,
    lfdNr: e.lfdNr,
  }
}
