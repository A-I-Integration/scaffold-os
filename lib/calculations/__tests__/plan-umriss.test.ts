import { describe, it, expect } from 'vitest'
import { generateCADModel, generateGrundriss, generateSchnitt, untersteFelderJeStandflaeche, type BuildingParams } from '../cad-engine'

const umriss = [{ x: 0, z: 0 }, { x: 13.78, z: 0 }, { x: 13.78, z: 8.68 }, { x: 9.42, z: 8.68 }, { x: 9.42, z: 10.18 }, { x: 3.11, z: 10.18 }, { x: 3.11, z: 8.84 }, { x: 0, z: 8.84 }]
const basis: BuildingParams = {
  lengthM: 13.78, widthM: 10.34, heightM: 6.94, eavesHeightM: 6.94, roofHeightM: 0, roofForm: 'flachdach',
  floors: 2, floorHeightsM: [3.5, 3.44], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0, setbackM: 0,
  sides: ['front', 'back', 'left', 'right'], umriss,
}

describe('Pläne für Gebäude mit Umriss', () => {
  const m = generateCADModel(basis, 'layher-allround')
  const standflaechen = untersteFelderJeStandflaeche(m.fields).length

  it('Grundriss zeigt jedes Feld einmal', () => {
    const felder = generateGrundriss(m).elements.filter((e) => e.id.startsWith('field'))
    expect(felder.length).toBe(standflaechen)
    expect(felder.length).toBeGreaterThan(8)
  })

  it('Grundriss zeigt das Gerüst auch, wenn die unterste Lage nicht den Index 0 hat (Gelände, Unterbau)', () => {
    // wie im Browser gemessen: Lagenindizes 1 bis 4, keine Lage 0
    const verschoben = { ...m, fields: m.fields.map((f) => ({ ...f, levelIndex: f.levelIndex + 1 })) }
    const felder = generateGrundriss(verschoben).elements.filter((e) => e.id.startsWith('field'))
    expect(felder.length).toBe(standflaechen)
  })

  it('unterste Felder: je Standfläche genau das Feld mit dem kleinsten Lagenindex', () => {
    const u = untersteFelderJeStandflaeche(m.fields)
    const min = Math.min(...m.fields.map((f) => f.levelIndex))
    expect(u.every((f) => f.levelIndex === min)).toBe(true)
  })

  it('Schnitt A-A zeigt das Gerüst vor und hinter dem Gebäude mit allen Lagen', () => {
    const s = generateSchnitt(m)
    const felder = s.elements.filter((e) => e.id.startsWith('field-schnitt'))
    const reihen = new Set(felder.map((e) => e.id.split('-')[2]))
    expect(reihen.size).toBeGreaterThanOrEqual(2)
    const wand = s.elements.find((e) => e.id === 'building-face')!
    const mitte = (e: { x: number; width?: number }) => e.x + (e.width || 0) / 2
    const links = felder.filter((e) => mitte(e) < wand.x)
    const rechts = felder.filter((e) => mitte(e) > wand.x + (wand.width || 0))
    expect(links.length).toBeGreaterThanOrEqual(m.levelCount - 1)
    expect(rechts.length).toBeGreaterThanOrEqual(m.levelCount - 1)
    // Gebäudetiefe an der Schnittstelle: Vorsprung in der Mitte, also 10,18 m und nicht die 8,68 m der Seiten
    expect(wand.width).toBeCloseTo(10.18, 1)
  })

  it('Rechteck-Gebäude ohne Umriss: Schnitt und Grundriss unverändert vorhanden', () => {
    const r = generateCADModel({ ...basis, umriss: undefined, lengthM: 12, widthM: 9 }, 'layher-allround')
    expect(generateGrundriss(r).elements.filter((e) => e.id.startsWith('field')).length).toBeGreaterThan(4)
    expect(generateSchnitt(r).elements.filter((e) => e.id.startsWith('field-schnitt')).length).toBeGreaterThan(2)
  })
})
