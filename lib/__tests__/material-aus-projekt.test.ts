import { describe, it, expect } from 'vitest'
import { materialStandAusProjekt, verladelisteDateiname } from '@/lib/material-aus-projekt'

// Der Block „Material für das Lager“ liest dieselbe Quelle wie der Materialmanager.
const liste = [
  { name: 'Stellrahmen 2,00', quantity: 10, unit: 'Stk', articleNumber: '1001', weightKg: 20 },
  { name: 'Stellrahmen 2,00', quantity: 5, unit: 'Stk', articleNumber: '1001', weightKg: 20 },
  { name: 'Belag 3,07', quantity: 8, unit: 'Stk', weightKg: 15.5 },
]

describe('Material aus dem gespeicherten Projekt', () => {
  it('berechnete Stückliste: zusammengefasst je Artikel, Stück und Gewicht', () => {
    const s = materialStandAusProjekt({ kiResult: { materialList: liste } })
    expect(s.quelle).toBe('berechnet')
    expect(s.zeilen).toHaveLength(2)
    expect(s.zeilen.find((z) => z.articleNumber === '1001')?.menge).toBe(15)
    expect(s.stueck).toBe(23)
    expect(s.gewichtKg).toBe(15 * 20 + 8 * 15.5)
  })
  it('Stückliste unter step4 (ältere Projekte) zählt genauso', () => {
    expect(materialStandAusProjekt({ step4: { kiResult: { materialList: liste } } }).quelle).toBe('berechnet')
    expect(materialStandAusProjekt({ step4: { ki_result: { materialList: liste } } }).stueck).toBe(23)
  })
  it('ohne Berechnung gilt die Ladeliste von Hand, sonst nichts', () => {
    const hand = materialStandAusProjekt({ ladeliste: { positionen: [{ name: 'Kupplung', quantity: 40 }] } })
    expect(hand.quelle).toBe('ladeliste')
    expect(hand.stueck).toBe(40)
    expect(materialStandAusProjekt({}).quelle).toBe('keine')
    expect(materialStandAusProjekt(null).zeilen).toEqual([])
  })
  it('beschädigte Einträge werden übergangen', () => {
    const s = materialStandAusProjekt({ kiResult: { materialList: [null, 'x', { name: 'Ok', quantity: 2 }, { quantity: 3 }] } })
    expect(s.positionen).toHaveLength(1)
  })
  it('Dateiname wie im Materialmanager', () => {
    expect(verladelisteDateiname('Müller Bau GmbH', 'pdf')).toBe('Verladeliste-Müller-Bau-GmbH.pdf')
    expect(verladelisteDateiname('', 'xlsx')).toBe('Verladeliste-Projekt.xlsx')
  })
})
