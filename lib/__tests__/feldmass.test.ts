import { describe, it, expect } from 'vitest'
import { berechneFeldmass, feldFlaeche, feldHoehe, feldmassFormel, hatFeldmass, leeresFeldmass, normalisiereFeldmass, type Feldmass } from '../feldmass'

const f = (b: string, h: string) => ({ breite: b, hoehe: h })

// Handschriftliches Aufmaßblatt „Aufbau 4.11.2026“: je Seite jedes Feld einzeln
const BLATT: Feldmass = {
  hoehenZuschlagM: '2,00',
  seiten: [
    { name: 'Straßenseite', felder: [f('1,57', '6,20'), f('2,57', '6,20'), f('2,07', '8,20'), f('2,57', '8,20'), f('2,57', '8,20'), f('2,57', '8,20'), f('2,57', '6,20'), f('2,07', '6,20')], konsolen: [{ bezeichnung: 'Konsole groß', anzahl: '4', breite: '2,57' }, { bezeichnung: 'Konsole groß', anzahl: '1', breite: '2,07' }] },
    { name: 'Rechte Seite', felder: [f('0,78', '6,20'), f('1,09', '6,20'), f('2,57', '6,20'), f('2,57', '8,20'), f('1,09', '8,20'), f('2,57', '6,10'), f('1,57', '6,00')], konsolen: [] },
    { name: 'Linke Seite', felder: [f('0,78', '6,20'), f('1,09', '6,20'), f('2,57', '6,00'), f('2,57', '8,00'), f('1,09', '8,00'), f('2,57', '6,00'), f('1,57', '6,00')], konsolen: [] },
  ],
}

describe('Feldfläche', () => {
  it('rechnet wie auf dem Blatt (2 Nachkommastellen je Zeile)', () => {
    expect(feldFlaeche(1.57, 6.2)).toBe(9.73)
    expect(feldFlaeche(2.57, 6.2)).toBe(15.93)
    expect(feldFlaeche(2.07, 8.2)).toBe(16.97)
    expect(feldFlaeche(2.57, 8.2)).toBe(21.07)
    expect(feldFlaeche(2.07, 6.2)).toBe(12.83)
    expect(feldFlaeche(0.78, 6.2)).toBe(4.84)
    expect(feldFlaeche(1.09, 6.2)).toBe(6.76)
    expect(feldFlaeche(1.09, 8.2)).toBe(8.94)
    expect(feldFlaeche(2.57, 6.1)).toBe(15.68)
    expect(feldFlaeche(2.57, 8)).toBe(20.56)
    expect(feldFlaeche(1.09, 8)).toBe(8.72)
    expect(feldFlaeche(2.57, 6)).toBe(15.42)
    expect(feldFlaeche(1.57, 6)).toBe(9.42)
  })
  it('Höhe aus oberstem Belag plus Zuschlag', () => {
    expect(feldHoehe(4.2)).toBe(6.2)
    expect(feldHoehe(6.2)).toBe(8.2)
    expect(feldHoehe(6, 1.5)).toBe(7.5)
  })
})

describe('Feldmaß aus dem Blatt', () => {
  const e = berechneFeldmass(BLATT)
  it('Summe je Seite = Summe der gerundeten Zeilen', () => {
    expect(e.seiten.map((s) => s.name)).toEqual(['Straßenseite', 'Rechte Seite', 'Linke Seite'])
    expect(e.seiten[0].summeM2).toBe(134.6) // 9,73+15,93+16,97+21,07+21,07+21,07+15,93+12,83
    expect(e.seiten[1].summeM2).toBeCloseTo(82.64, 2)
    expect(e.seiten[2].summeM2).toBeCloseTo(4.84 + 6.76 + 15.42 + 20.56 + 8.72 + 15.42 + 9.42, 2)
  })
  it('Gesamt, Felder, Konsolen in laufenden Metern', () => {
    expect(e.gesamtM2).toBeCloseTo(e.seiten.reduce((a, s) => a + s.summeM2, 0), 2)
    expect(e.felderAnzahl).toBe(22)
    expect(e.seiten[0].konsolen.map((k) => k.lfm)).toEqual([10.28, 2.07])
    expect(e.seiten[0].konsolenLfm).toBe(12.35)
    expect(e.konsolenLfm).toBe(12.35)
    expect(e.unvollstaendig).toBe(0)
  })
  it('Formelzeile', () => {
    expect(feldmassFormel(e.seiten[0].zeilen[3])).toBe('2,57 m × 8,20 m = 21,07 m²')
  })
})

describe('Eingaben', () => {
  it('unvollständige Zeilen zählen nicht, werden aber gemeldet', () => {
    const e = berechneFeldmass({ hoehenZuschlagM: '2,00', seiten: [{ name: '', felder: [f('2,57', ''), f('', ''), f('2,57', '6,2')], konsolen: [{ bezeichnung: '', anzahl: '2', breite: '' }] }] })
    expect(e.felderAnzahl).toBe(1)
    expect(e.unvollstaendig).toBe(2)
    expect(e.seiten[0].name).toBe('Seite 1')
    expect(e.gesamtM2).toBe(15.93)
  })
  it('leer', () => {
    expect(hatFeldmass(leeresFeldmass())).toBe(false)
    expect(berechneFeldmass(null).gesamtM2).toBe(0)
  })
  it('normalisiert ältere/fremde Daten', () => {
    const n = normalisiereFeldmass({ seiten: [{ name: 'A', felder: [{ breite: 2.57, hoehe: '8,2' }], konsolen: [{ anzahl: 3, breite: 2.57 }] }, null], hoehenZuschlagM: '' })
    expect(n.seiten[0].felder[0]).toEqual({ breite: '2,57', hoehe: '8,2' })
    expect(n.seiten[0].konsolen[0]).toEqual({ bezeichnung: '', anzahl: '3', breite: '2,57' })
    expect(n.hoehenZuschlagM).toBe('2,00')
    expect(normalisiereFeldmass('x').seiten).toEqual([])
  })
})
