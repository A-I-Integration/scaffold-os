// SCAFFOLD OS – Auftragsbestätigung zur Materialvermietung: Positionen und Summen aus der Miete (reine Logik)
// Je Position steht der Mietsatz (je Woche, Monat, Tag oder pauschal) im Text; der Gesamtpreis gilt für die vorgesehene Mietzeit.
// Ohne Mietende bleibt der Gesamtpreis einer Position offen (Eventualposition: nur der Satz steht im Dokument).

import type { AbPosition } from '@/lib/ab-pdf'
import { mietTage, positionNettoCent, tageFuerPosition, vermietungSummen, wochenmieteJeEinheit, zeitFaktor, STANDARD_MIETSATZ, type VermietungPosition } from '@/lib/materialvermietung'

const tag = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`
const MODELL_TEXT = { woche: 'je Woche', monat: 'je Monat', tag: 'je Tag', pauschale: 'pauschal', listenanteil: 'je Woche' } as const

export interface MietAb { positionen: AbPosition[]; nettoEur: number; ustEur: number; bruttoEur: number; offen: number }

export function mietAbAusPositionen(positionen: VermietungPosition[], beginn: string, ende: string | null, ustSatz: number): MietAb {
  const tage = mietTage(beginn, ende)
  const liste = positionen.filter((p) => p.menge > 0 && p.bezeichnung.trim())
  const ab: AbPosition[] = liste.map((p) => {
    const t = tageFuerPosition(p, tage)
    const faktor = zeitFaktor(p.preismodell, t)
    const satzEur = p.preismodell === 'listenanteil' ? wochenmieteJeEinheit(p.einzelpreis, p.satz ?? STANDARD_MIETSATZ) : p.einzelpreis
    const zeitraum = p.von ? `${tag(p.von)}${p.bis ? ` – ${tag(p.bis)}` : ' (Ende offen)'}` : ''
    const dauer = p.preismodell !== 'pauschale' && faktor !== null ? `, ${faktor} ${p.preismodell === 'tag' ? (faktor === 1 ? 'Tag' : 'Tage') : p.preismodell === 'monat' ? (faktor === 1 ? 'Monat' : 'Monate') : (faktor === 1 ? 'Woche' : 'Wochen')}` : ''
    const netto = positionNettoCent(p, t)
    return {
      beschreibung: `${p.bezeichnung.trim()} (Miete ${MODELL_TEXT[p.preismodell]}${dauer}${zeitraum ? `, ${zeitraum}` : ''})`,
      menge: p.menge, einheit: p.einheit || 'Stk.', einzelpreisEur: Math.round(satzEur * 10000) / 10000,
      gesamtpreisEur: netto === null ? 0 : netto / 100,
      ...(netto === null ? { eventual: true } : {}),
    }
  })
  const s = vermietungSummen(liste, tage, ustSatz)
  return { positionen: ab, nettoEur: s.nettoCent / 100, ustEur: s.ustCent / 100, bruttoEur: s.bruttoCent / 100, offen: s.offenePositionen }
}
