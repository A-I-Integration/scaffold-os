import { describe, it, expect } from 'vitest'
import { wendeMietregelAn, mietBedingung, mietPosition, mietPreisProWoche, mietAbWoche, hatMietregel, type MieteFelder } from '../mietregel'
import { berechneAngebotBetraege } from '../schlussrechnung'

const M = (o: Partial<MieteFelder> = {}): MieteFelder => ({ aktiv: true, wochen: '', preisProWoche: '', ...o })

describe('Mietregel: Miete ab der n. Woche zu Satz y', () => {
  it('Satz je m² und Woche: Preis je Woche = Satz × Fläche; Mietwochen = geplante Standzeit − enthaltene Wochen', () => {
    const m = wendeMietregelAn(M({ inklWochen: '4', standzeit: '10', satz: '0,12', basis: 'm2woche' }), 258)
    expect([m.wochen, m.preisProWoche]).toEqual(['6', '30,96'])
    expect(mietAbWoche(m)).toBe(5)
  })
  it('fester Betrag je Woche; Standzeit kürzer als die enthaltene: 0 Mietwochen, nie negativ', () => {
    expect(wendeMietregelAn(M({ inklWochen: '4', standzeit: '3', satz: '180', basis: 'woche' }), 258)).toMatchObject({ wochen: '0', preisProWoche: '180' })
    expect(wendeMietregelAn(M({ inklWochen: '4', satz: '180' }), 0)).toMatchObject({ wochen: '0', preisProWoche: '180' })
  })
  it('je m² ohne bekannte Fläche: kein Preis je Woche, statt einer geratenen Zahl', () => {
    expect(mietPreisProWoche(M({ satz: '0,12', basis: 'm2woche' }), 0)).toBeNull()
    expect(wendeMietregelAn(M({ satz: '0,12', basis: 'm2woche', standzeit: '8', inklWochen: '4' }), 0)).toMatchObject({ wochen: '4', preisProWoche: '' })
  })
  it('ohne Regel bleiben die von Hand eingetragenen Werte genau so stehen', () => {
    const hand = M({ wochen: '4', preisProWoche: '180' })
    expect(wendeMietregelAn(hand, 258)).toBe(hand)
    expect(hatMietregel(hand)).toBe(false)
    expect(mietBedingung(hand, 258)).toBeNull()
    expect(mietPosition(hand, 258)).toBe('Mietverlängerung 4 Wo. à 180 €')
  })
  it('unverändertes Ergebnis liefert dasselbe Objekt (kein endloses Neusetzen)', () => {
    const m = wendeMietregelAn(M({ inklWochen: '4', standzeit: '10', satz: '0,12', basis: 'm2woche' }), 258)
    expect(wendeMietregelAn(m, 258)).toBe(m)
  })
})

describe('Text fürs Angebot', () => {
  it('nennt enthaltene Wochen, erste Mietwoche und den Satz', () => {
    expect(mietBedingung(M({ inklWochen: '4', satz: '0,12', basis: 'm2woche' }), 258)).toBe('Im Preis sind 4 Wochen Standzeit enthalten. Miete ab der 5. Woche: 0,12 € je m² und Woche (bei 258,00 m² = 30,96 € je Woche).')
    expect(mietBedingung(M({ inklWochen: '1', satz: '180', basis: 'woche' }), 0)).toBe('Im Preis ist 1 Woche Standzeit enthalten. Miete ab der 2. Woche: 180,00 € je Woche.')
    expect(mietBedingung(M({ satz: '0,12', basis: 'm2woche' }), 0)).toBe('Miete ab der 1. Woche: 0,12 € je m² und Woche.')
  })
  it('Positionszeile mit Regel', () => {
    expect(mietPosition(M({ inklWochen: '4', standzeit: '10', satz: '0,12', basis: 'm2woche' }), 258)).toBe('Miete ab der 5. Woche (6 Wo. à 30,96 €)')
  })
})

describe('Die Regel fließt über die vorhandenen Felder ins Angebot', () => {
  it('Mietbetrag = Mietwochen × Preis je Woche, wie bisher gerechnet', () => {
    const miete = wendeMietregelAn(M({ inklWochen: '4', standzeit: '10', satz: '0,12', basis: 'm2woche' }), 258)
    const b = berechneAngebotBetraege({ kiResult: { totalAreaM2: 258, suggestedPrice: 5000 }, preisModus: 'ki', festpreisProM2: '', anpassungen: { miete }, kranAktiv: false, kranTage: 0, kranTagessatz: 0 } as never)
    expect(b.mieteBetrag).toBeCloseTo(185.76, 2)
  })
})

import { erzeugeAngebotPdf } from '../angebot-pdf'
import { baueDirektAngebot } from '../ki-angebot-direkt'
describe('Angebots-PDF mit Mietregel', () => {
  const ki = { riskLevel: 'green', warnings: [], tips: [], totalAreaM2: 258, suggestedPrice: 5000, totalCost: 4000, materialList: [{ articleNumber: '1', name: 'Rahmen 2,00 m', quantity: 10, unit: 'Stk', unitPrice: 5, totalPrice: 50 }] } as never
  const d = baueDirektAngebot({ daten: {}, ergebnis: ki, kundenPreis: null, firmaFahrtSatz: null, kmGesamt: '' })
  const pdfText = (miete: MieteFelder) => {
    const anpassungen = { ...d.anpassungen, miete }
    const uri = erzeugeAngebotPdf({ kiResult: ki, s1: { name: 'Muster GmbH', adresse: 'Musterweg 1, 12345 Musterstadt' }, s2: {}, s3: {}, projektnummer: null, companyProfile: { company_name: 'Test' }, preisModus: 'ki', anpassungen, ang: { ...d.ang, mieteBetrag: Number(miete.wochen) * Number(String(miete.preisProWoche).replace(',', '.')) || 0 }, cadAnsicht: null } as never) as string
    return Buffer.from(uri.split(',')[1], 'base64').toString('latin1')
  }
  it('die Bedingung steht im PDF, auch ohne Betrag (keine geplante Mietwoche)', () => {
    const t = pdfText(wendeMietregelAn(M({ inklWochen: '4', satz: '180', basis: 'woche' }), 258))
    // der Satz wird auf die Spaltenbreite umbrochen, deshalb Teile prüfen
    expect(t).toContain('Im Preis sind 4 Wochen Standzeit')
    expect(t).toContain('Miete ab der')
    expect(t).toMatch(/Woche: 180,00/)
    expect(t).not.toContain('Mietverl')
  })
  it('mit geplanter Standzeit: Zeile „Miete ab der 5. Woche (6 Wo.)“ mit Betrag', () => {
    const t = pdfText(wendeMietregelAn(M({ inklWochen: '4', standzeit: '10', satz: '180', basis: 'woche' }), 258))
    expect(t).toContain('Miete ab der 5. Woche \\(6 Wo.\\)')
    expect(t).toContain('+1080.00')
  })
  it('ohne Regel bleibt die bisherige Zeile „Mietverlängerung“', () => {
    expect(pdfText(M({ wochen: '4', preisProWoche: '180' }))).toContain('Mietverl')
  })
})
