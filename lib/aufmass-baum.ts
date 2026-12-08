// ============================================================
// SCAFFOLD OS – Kundenakte: Aufmaße als Baum (reine Logik, ohne Datenbank)
//
// Kunde → Baustelle → Aufmaß mit Abrechnungsstand und Rechnungen. Gerechnet wird ausschließlich mit der vorhandenen
// Auftragsstand-Logik (lib/auftragsstand.ts) und dem Cockpit-Stand (lib/aufmass-cockpit.ts) – keine zweite Rechenregel.
// ============================================================
import { berechneAuftragsstand, angebotNettoAusProjekt, sortiereRechnungen, TYP_LABEL, type StandRechnung } from './auftragsstand'
import { normalisiereNachtraege } from './nachtrag'
import { cockpitAus } from './aufmass-cockpit'

export interface BaumProjekt { id: string; name?: string | null; adresse?: string | null; status?: string | null; data?: unknown }
export type BaumRechnungEin = StandRechnung & { project_id?: string | null }

export interface BaumRechnung { id: string; nummer: string; art: string; datum: string; netto: number; brutto: number; storniert: boolean }
export interface BaumKnoten {
  projektId: string
  titel: string
  adresse: string
  entwurf: boolean
  /** erledigte Schritte des Aufmaßes */
  fertig: number
  schritte: number
  naechster: string | null
  flaecheM2: number | null
  hatAngebot: boolean
  auftragswert: number
  abgerechnet: number
  prozentAbgerechnet: number | null
  restZuAbrechnen: number
  offenBrutto: number
  ueberfaellig: number
  rechnungen: BaumRechnung[]
}

export function baueAufmassBaum(projekte: BaumProjekt[], rechnungen: BaumRechnungEin[], kranSatz: number, heute: string): BaumKnoten[] {
  return projekte.map((p) => {
    const d = (p.data && typeof p.data === 'object' ? p.data : {}) as Record<string, unknown>
    const s1 = (d.step1 && typeof d.step1 === 'object' ? d.step1 : {}) as Record<string, unknown>
    const eigene = rechnungen.filter((r) => r.project_id === p.id)
    const angebot = angebotNettoAusProjekt(d, kranSatz)
    const stand = berechneAuftragsstand({ angebotNetto: angebot, nachtraege: normalisiereNachtraege(d.nachtraege), rechnungen: eigene, heute })
    const c = cockpitAus(p)
    const baustelle = typeof s1.baustelle === 'string' ? s1.baustelle.trim() : ''
    return {
      projektId: p.id,
      titel: [p.name || 'Unbenannte Baustelle', baustelle].filter(Boolean).join(' – '),
      adresse: p.adresse || '',
      entwurf: p.status === 'entwurf' || d.entwurf === true,
      fertig: c.fertig, schritte: c.schritte.length, naechster: c.naechster ? `${c.naechster.nr}. ${c.naechster.name}` : null,
      flaecheM2: c.flaecheM2,
      hatAngebot: angebot > 0,
      auftragswert: stand.auftragswert, abgerechnet: stand.abgerechnet, prozentAbgerechnet: stand.prozentAbgerechnet,
      restZuAbrechnen: stand.restZuAbrechnen, offenBrutto: stand.offenBrutto, ueberfaellig: stand.ueberfaellig,
      rechnungen: sortiereRechnungen(eigene).map((r) => ({
        id: r.id, nummer: r.invoice_number, art: TYP_LABEL[r.invoice_type || 'standard'] || 'Rechnung', datum: String(r.invoice_date || '').slice(0, 10),
        netto: Number(r.net_amount) || 0, brutto: Number(r.gross_amount) || 0, storniert: r.status === 'storniert',
      })),
    }
  })
}

/** Summen über alle Baustellen des Kunden (Kopfzeile des Baums). */
export function baumSummen(knoten: BaumKnoten[]) {
  const s = (f: (k: BaumKnoten) => number) => Math.round(knoten.reduce((a, k) => a + f(k), 0) * 100) / 100
  return { auftragswert: s((k) => k.auftragswert), abgerechnet: s((k) => k.abgerechnet), restZuAbrechnen: s((k) => k.restZuAbrechnen), offenBrutto: s((k) => k.offenBrutto) }
}
