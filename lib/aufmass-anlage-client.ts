// ============================================================
// SCAFFOLD OS – Zusammenstellung zum Aufmaß hinter die Browser-Rechnung (jsPDF) hängen
// Die Daten kommen vom Server (/api/invoices/zusammenstellung?daten=1), gezeichnet wird hier, damit der „PDF“-Knopf
// dasselbe Dokument liefert wie die E-Rechnung: Rechnung, dahinter die Zusammenstellung im Querformat.
// ============================================================
import type { jsPDF } from 'jspdf'
import { berechneAufmass, type Aufmass } from './aufmass-kern'
import { erzeugeZusammenstellungPdf, type ZusammenstellungKopf } from './aufmass-zusammenstellung-pdf'
import { erzeugeFeldmassAnlagePdf, type FeldmassAnlageDaten } from './feldmass-anlage'

export interface AnlageDatenAntwort { success: boolean; vorhanden?: boolean; aufmass?: Aufmass; stichtag?: string; lfdNr?: number; kopf?: ZusammenstellungKopf; feldmass?: FeldmassAnlageDaten; error?: string }

/** Hängt die Anlage(n) an, wenn es welche gibt (Zusammenstellung zum Aufmaß und/oder Feldmaß). Liefert die laufende Nummer oder null (keine Anlage). Wirft bei Fehlern des Servers. */
export async function anlageAnRechnungHaengen(doc: jsPDF, invoiceId: string, laden: (url: string) => Promise<AnlageDatenAntwort> = async (u) => (await fetch(u, { cache: 'no-store' })).json()): Promise<number | null> {
  const d = await laden(`/api/invoices/zusammenstellung?invoice_id=${invoiceId}&daten=1`)
  if (!d.success) throw new Error(d.error || 'Die Zusammenstellung konnte nicht geladen werden.')
  let nr: number | null = null
  if (d.vorhanden && d.aufmass && d.stichtag && d.kopf) {
    const ergebnis = berechneAufmass(d.aufmass, { abrechnungsende: d.stichtag })
    erzeugeZusammenstellungPdf(ergebnis, d.kopf, { anhaengenAn: doc })
    nr = d.lfdNr ?? null
  }
  // Rechnung aus einem Zwischenaufmaß nach Feldmaß: die Felder dieses Stands dahinter
  if (d.feldmass?.z && d.feldmass.kopf) {
    erzeugeFeldmassAnlagePdf(d.feldmass, { anhaengenAn: doc })
    nr = nr ?? d.feldmass.z.nr
  }
  return nr
}
