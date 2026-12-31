import { describe, it, expect } from 'vitest'
import { berechneFeldmass, feldHoeheM, normalisiereFeldmass, leeresFeldmass, type Feldmass } from '../feldmass'

const fm = (felder: { breite: string; hoehe: string; lagen?: string }[], lagenhoeheM?: string): Feldmass => ({ seiten: [{ name: 'Straße', felder, konsolen: [] }], hoehenZuschlagM: '2,00', ...(lagenhoeheM ? { lagenhoeheM } : {}) })

describe('Feldmaß mit Gerüstlagen', () => {
  it('Höhe aus Lagen × Lagenhöhe (Vorgabe 2,00 m)', () => {
    const e = berechneFeldmass(fm([{ breite: '2,57', hoehe: '', lagen: '5' }]))
    expect(e.seiten[0].zeilen[0]).toMatchObject({ breiteM: 2.57, hoeheM: 10, flaecheM2: 25.7 })
  })
  it('Lagenhöhe einstellbar', () => {
    expect(feldHoeheM({ hoehe: '', lagen: '4' }, '2,50')).toBe(10)
    expect(feldHoeheM({ hoehe: '', lagen: '4' }, '')).toBe(8)
  })
  it('eingetragene Höhe geht vor den Lagen', () => {
    expect(feldHoeheM({ hoehe: '8,20', lagen: '5' }, '2,00')).toBe(8.2)
  })
  it('ohne Höhe und Lagen: unvollständig, zählt nicht', () => {
    const e = berechneFeldmass(fm([{ breite: '2,57', hoehe: '' }, { breite: '', hoehe: '', lagen: '3' }]))
    expect(e.felderAnzahl).toBe(0); expect(e.unvollstaendig).toBe(2)
  })
  it('Summe: Felder mit Höhe und mit Lagen gemischt, je Zeile gerundet', () => {
    const e = berechneFeldmass(fm([{ breite: '2,57', hoehe: '8,20' }, { breite: '3,07', hoehe: '', lagen: '4' }]))
    expect(e.gesamtM2).toBe(45.63)
  })
  it('Speichern/Laden bewahrt Lagen und Lagenhöhe; alte Daten ohne beides bleiben lesbar', () => {
    const n = normalisiereFeldmass({ seiten: [{ name: 'A', felder: [{ breite: 2.57, hoehe: '', lagen: 5 }, { breite: '3', hoehe: '8' }], konsolen: [] }], lagenhoeheM: '2,5' })
    expect(n.seiten[0].felder[0]).toEqual({ breite: '2,57', hoehe: '', lagen: '5' })
    expect(n.seiten[0].felder[1]).toEqual({ breite: '3', hoehe: '8' })
    expect(n.lagenhoeheM).toBe('2,5')
    expect(normalisiereFeldmass({ seiten: [] }).lagenhoeheM).toBe('2,00')
    expect(leeresFeldmass().lagenhoeheM).toBe('2,00')
  })
})
