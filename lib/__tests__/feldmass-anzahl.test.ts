import { describe, it, expect } from 'vitest'
import { berechneFeldmass, feldWiederholung, leeresFeldmass, normalisiereFeldmass, type Feldmass } from '@/lib/feldmass'

const mit = (felder: { breite: string; hoehe: string; lagen?: string; anzahl?: string }[]): Feldmass => ({ ...leeresFeldmass(), seiten: [{ name: 'Straße', felder, konsolen: [] }] })

describe('Feldmaß: Anzahl gleicher Felder je Zeile', () => {
  it('5 × 2,57 m auf 5 Lagen = 5 Felder à 25,70 m² = 128,50 m²', () => {
    const e = berechneFeldmass(mit([{ anzahl: '5', breite: '2,57', hoehe: '', lagen: '5' }]))
    expect(e.felderAnzahl).toBe(5)
    expect(e.seiten[0].zeilen.map((z) => z.nr)).toEqual([1, 2, 3, 4, 5])
    expect(e.seiten[0].zeilen.every((z) => z.flaecheM2 === 25.7)).toBe(true)
    expect(e.gesamtM2).toBe(128.5)
  })
  it('ohne Anzahl oder mit ungültiger Anzahl zählt die Zeile einmal', () => {
    for (const a of [undefined, '', '0', 'x', '-3', '0,5']) expect(feldWiederholung({ anzahl: a })).toBe(1)
    expect(berechneFeldmass(mit([{ breite: '2,57', hoehe: '8,20' }])).gesamtM2).toBe(21.07)
  })
  it('Anzahl wird auf ganze Zahl abgerundet und auf 99 begrenzt', () => {
    expect(feldWiederholung({ anzahl: '3,9' })).toBe(3)
    expect(feldWiederholung({ anzahl: '500' })).toBe(99)
  })
  it('Zeile ohne Breite zählt nicht, auch nicht mit Anzahl', () => {
    const e = berechneFeldmass(mit([{ anzahl: '4', breite: '', hoehe: '8' }]))
    expect(e.felderAnzahl).toBe(0)
    expect(e.unvollstaendig).toBe(1)
  })
  it('gemischte Zeilen: Nummern laufen durch', () => {
    const e = berechneFeldmass(mit([{ anzahl: '2', breite: '3', hoehe: '2' }, { breite: '1', hoehe: '2' }]))
    expect(e.seiten[0].zeilen.map((z) => [z.nr, z.flaecheM2])).toEqual([[1, 6], [2, 6], [3, 2]])
    expect(e.gesamtM2).toBe(14)
  })
  it('normalisiere behält Anzahl, lässt sie sonst weg', () => {
    const n = normalisiereFeldmass({ seiten: [{ name: 'a', felder: [{ breite: 2.57, hoehe: '', lagen: '5', anzahl: 5 }, { breite: '1', hoehe: '2' }], konsolen: [] }] })
    expect(n.seiten[0].felder[0]).toEqual({ breite: '2,57', hoehe: '', lagen: '5', anzahl: '5' })
    expect(n.seiten[0].felder[1]).toEqual({ breite: '1', hoehe: '2' })
  })
})
