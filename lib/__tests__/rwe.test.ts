import { describe, it, expect } from 'vitest'
import { erfassungsZeilen, nettoSumme, leseZahl, rweHinweise, positionsMenge, type RwePosition, type RweZettel } from '../rwe'

const POS: RwePosition[] = [
  { leistungsnr: '3108451000', leistungstext: 'LV-Mischstundensatz -BW', einheit: 'STD', einzelpreis: 48, art: 'stunden' },
  { leistungsnr: '3108451058', leistungstext: 'LV-Mischstds.-An/Abreis-P VI -BW', einheit: 'ST', einzelpreis: 99, art: 'anfahrt' },
]
const ZETTEL: RweZettel[] = [
  { stunden: 8, anfahrten: 1 }, { stunden: 8, anfahrten: 1 }, { stunden: 8, anfahrten: 1 },
]

describe('RWE Erfassungsblatt', () => {
  it('reproduziert das LAB: 24 STD à 48 + 3 ST à 99 = 1.449,00', () => {
    const z = erfassungsZeilen(POS, ZETTEL)
    expect(z.map((x) => [x.pos, x.menge, x.wert])).toEqual([[10, 24, 1152], [20, 3, 297]])
    expect(nettoSumme(z)).toBe(1449)
  })
  it('2x An-/Abfahrt auf einem Zettel zählt doppelt', () => {
    const z = erfassungsZeilen(POS, [{ stunden: 6, anfahrten: 2 }])
    expect(z[1].menge).toBe(2); expect(z[1].wert).toBe(198)
  })
  it('manuelle Menge überschreibt die Regiezettel', () => {
    expect(positionsMenge({ ...POS[1], menge_manuell: 5 }, ZETTEL)).toBe(5)
    expect(positionsMenge({ ...POS[1], menge_manuell: 0 }, ZETTEL)).toBe(0)
  })
  it('rundet Werte auf 2 Stellen', () => {
    const z = erfassungsZeilen([{ ...POS[0], einzelpreis: 48.33 }], [{ stunden: 7.5, anfahrten: 0 }])
    expect(z[0].wert).toBe(362.48)
  })
  it('liest deutsche Zahlen', () => {
    expect(leseZahl('7,5')).toBe(7.5); expect(leseZahl('1.234,50')).toBe(1234.5); expect(leseZahl('0')).toBe(0)
    expect(leseZahl('-1')).toBeNull(); expect(leseZahl('abc')).toBeNull(); expect(leseZahl('')).toBeNull()
  })
  it('weist auf fehlende Mengen und Kopfdaten hin', () => {
    const h = rweHinweise({}, erfassungsZeilen(POS, []))
    expect(h.join(' ')).toMatch(/keine Menge/); expect(h).toContain('Bestellposition fehlt.'); expect(h).toContain('Kontierung fehlt.')
    expect(rweHinweise({ bestellposition: 'L1', kontierung: '1' }, erfassungsZeilen(POS, ZETTEL))).toEqual([])
  })
})
