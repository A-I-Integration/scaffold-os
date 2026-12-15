// ============================================================
// SCAFFOLD OS – Angebot aus dem gespeicherten Projekt (reine Logik, ohne Server, Browser und PDF-Bibliothek)
//
// Das Angebot wird in Aufmaß Schritt 6 berechnet und mit dem Projekt gespeichert (projects.data: kiResult, preisModus,
// festpreisProM2, pauschale, angebotAnpassungen, angebotsStatus, step1–step4). Im Projekt-Cockpit soll das Angebot ohne
// Seitenwechsel angesehen, als PDF geladen und versendet werden. Dafür liest dieses Modul den gespeicherten Stand und
// rechnet ihn mit DERSELBEN Rechnung wie Schritt 6, Rechnung und Auftragsstand (lib/schlussrechnung: berechneAngebot).
// ============================================================
import { berechneAngebot, eingabeAusProjektData } from '@/lib/schlussrechnung'
import { leiteStepsAusKiResultAb } from '@/lib/aufmass-projekt-session'
import { wendeMietregelAn, type MieteFelder } from '@/lib/mietregel'

export type AngebotStatus = 'erstellt' | 'versendet' | 'gelesen' | 'angenommen' | 'korrektur' | 'abgelehnt'
export const ANGEBOT_STATUS_TEXT: Record<AngebotStatus, string> = {
  erstellt: 'Angebot erstellt, noch nicht versendet', versendet: 'Angebot versendet', gelesen: 'Vom Kunden gelesen',
  angenommen: 'Angebot angenommen', korrektur: 'Kunde wünscht Korrektur', abgelehnt: 'Angebot abgelehnt',
}
const STATUS: readonly string[] = ['erstellt', 'versendet', 'gelesen', 'angenommen', 'korrektur', 'abgelehnt']
export const PREISBASIS_TEXT = { ki: 'Kalkulation', festpreis: 'Festpreis je m²', pauschale: 'Pauschale', lv: 'LV-Preise' } as const

const obj = (v: unknown): Record<string, unknown> => {
  if (typeof v === 'string') { try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : {} } catch { return {} } }
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
}

/** Vorgaben der Angebots-Anpassungen wie im Speicher von Schritt 6; gespeicherte Werte gehen vor, fehlende Teile werden ergänzt (das PDF liest z. B. miete.aktiv direkt) */
export function mitVorgaben(roh: unknown): Record<string, unknown> {
  const a = obj(roh)
  return {
    skonto: false, angebotAnsicht: 'fassaden', zulagen: [], zusatz: [], ...a,
    miete: { aktiv: false, wochen: '', preisProWoche: '', inklWochen: '', standzeit: '', satz: '', basis: 'woche', ...obj(a.miete) },
    nachtrag: { aktiv: false, text: '', betrag: '', ...obj(a.nachtrag) },
    statik: { aktiv: false, text: '', betrag: '', ...obj(a.statik) },
    rabatt: { aktiv: false, betrag: '', ...obj(a.rabatt) },
    fahrt: { aktiv: false, km: '', satzProKm: '', ...obj(a.fahrt) },
  }
}

export interface AngebotStand {
  /** Berechnung aus Schritt 6 liegt vor (ohne sie gibt es kein PDF) */
  berechnet: boolean
  status: AngebotStatus
  preisModus: 'ki' | 'festpreis' | 'pauschale' | 'lv'
  /** Angebotswert netto (Endpreis), 0 ohne Berechnung */
  netto: number
  /** Gerüstfläche aus der Berechnung in m² */
  flaecheM2: number
  /** Mietregel im Angebot hinterlegt */
  mitMiete: boolean
  /** E-Mail des Kunden aus Schritt 1, falls dort eingetragen */
  kundenEmail: string
  /** Eingaben für das PDF (gleiche Felder wie in Schritt 6) */
  pdf: { kiResult: unknown; s1: Record<string, unknown>; s2: Record<string, unknown>; s3: Record<string, unknown>; preisModus: 'ki' | 'festpreis' | 'pauschale' | 'lv'; festpreisProM2: string; lvPositionen: ReturnType<typeof eingabeAusProjektData>['lvPositionen']; anpassungen: Record<string, unknown>; ang: ReturnType<typeof berechneAngebot> & { kranTage: number; kranTagessatz: number; kranAktiv: boolean } }
}

/** Liest den gespeicherten Angebotsstand eines Projekts. kranTagessatz aus den Firmeneinstellungen (calc_crane_day), sonst 850. */
export function angebotStandAusProjekt(data: unknown, kranTagessatz = 850): AngebotStand {
  const d = obj(data)
  const steps = { step1: obj(d.step1), step2: obj(d.step2), step3: obj(d.step3), step4: obj(d.step4) }
  // Fehlende Gebäude-/Gerüstangaben aus der Berechnung ableiten (ältere CAD-Projekte), wie in Schritt 6
  const ki = d.kiResult && typeof d.kiResult === 'object' ? (d.kiResult as Record<string, unknown>) : null
  Object.assign(steps, leiteStepsAusKiResultAb(steps, ki as { building?: unknown; systemId?: string } | null))
  const anpassungen = mitVorgaben(d.angebotAnpassungen)
  // Mietregel wie in Schritt 6 anwenden: aus Satz, enthaltenen Wochen und Standzeit entstehen wochen und preisProWoche
  const flaeche = Number((ki as { totalAreaM2?: unknown } | null)?.totalAreaM2) || 0
  anpassungen.miete = wendeMietregelAn(obj(anpassungen.miete) as unknown as MieteFelder, flaeche)
  const miete = obj(anpassungen.miete)
  const eingabe = eingabeAusProjektData({ ...d, ...steps, angebotAnpassungen: anpassungen }, kranTagessatz)
  const ang = berechneAngebot(eingabe)
  const status = STATUS.includes(String(d.angebotsStatus)) ? (d.angebotsStatus as AngebotStatus) : 'erstellt'
  // Schritt 1 speichert die Mail des Ansprechpartners (ansprechpartnerEmail); ältere Projekte: email
  const roh = [steps.step1.ansprechpartnerEmail, steps.step1.email].find((v) => typeof v === 'string' && v.trim())
  const email = typeof roh === 'string' ? roh.trim() : ''
  return {
    berechnet: !!ki,
    status,
    preisModus: eingabe.preisModus,
    netto: ki ? Math.round(ang.endpreis * 100) / 100 : 0,
    flaecheM2: Number((ki as { totalAreaM2?: unknown } | null)?.totalAreaM2) || 0,
    mitMiete: miete.aktiv === true,
    kundenEmail: email,
    pdf: { kiResult: ki, s1: steps.step1, s2: steps.step2, s3: steps.step3, preisModus: eingabe.preisModus, festpreisProM2: eingabe.festpreisProM2, lvPositionen: eingabe.lvPositionen, anpassungen, ang: { ...ang, kranTage: eingabe.kranTage, kranTagessatz: eingabe.kranTagessatz, kranAktiv: eingabe.kranAktiv } },
  }
}

/** Vorschau: Endpreis netto mit geänderter Preisbasis und Mietregel (dieselbe Rechnung wie Schritt 6, ohne zu speichern) */
export function angebotVorschau(data: unknown, aenderung: { preisModus?: 'ki' | 'festpreis' | 'pauschale' | 'lv'; festpreisProM2?: string; pauschale?: string; miete?: Record<string, unknown> }, kranTagessatz = 850): { netto: number; mieteBetrag: number; mieteWochen: number; mietePreisProWoche: string } {
  const d = obj(data)
  const alt = mitVorgaben(d.angebotAnpassungen)
  const anpassungen = { ...alt, miete: { ...obj(alt.miete), ...(aenderung.miete ?? {}) } }
  const neu = { ...d, ...(aenderung.preisModus ? { preisModus: aenderung.preisModus } : {}), ...(aenderung.festpreisProM2 !== undefined ? { festpreisProM2: aenderung.festpreisProM2 } : {}), ...(aenderung.pauschale !== undefined ? { pauschale: aenderung.pauschale } : {}), angebotAnpassungen: anpassungen }
  const s = angebotStandAusProjekt(neu, kranTagessatz)
  const m = obj(s.pdf.anpassungen.miete)
  return { netto: s.netto, mieteBetrag: Math.round((s.pdf.ang.mieteBetrag || 0) * 100) / 100, mieteWochen: Number(m.wochen) || 0, mietePreisProWoche: String(m.preisProWoche ?? '') }
}

/** Dateiname für den Download, wie in Schritt 6 */
export function angebotDateiname(projektName: unknown, heute = new Date()): string {
  const name = String(projektName || 'Projekt').trim().replace(/\s+/g, '_').replace(/[^\wäöüÄÖÜß.-]+/g, '') || 'Projekt'
  return `Angebot_${name}_${heute.toISOString().slice(0, 10)}.pdf`
}
