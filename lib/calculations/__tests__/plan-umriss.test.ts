import { describe, it, expect } from 'vitest'
import { generateCADModel, generateGrundriss, generateSchnitt, generateAnsicht, ansichtDesFeldes, untersteFelderJeStandflaeche, type BuildingParams } from '../cad-engine'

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

  describe('Ansichten', () => {
    const seiten = ['front', 'back', 'left', 'right'] as const
    const felderIn = (sd: typeof seiten[number], modell = m) => generateAnsicht(modell, sd).elements.filter((e) => e.id.startsWith('field-'))

    it('jede Ansicht zeigt Gerüst, und jedes Feld erscheint in genau einer Ansicht', () => {
      const anzahl = seiten.map((sd) => felderIn(sd).length)
      anzahl.forEach((n) => expect(n).toBeGreaterThan(0))
      expect(anzahl.reduce((a, b) => a + b, 0)).toBe(m.fields.length)
      const ids = seiten.flatMap((sd) => felderIn(sd).map((e) => e.id))
      expect(new Set(ids).size).toBe(ids.length)
    })

    it('Zuordnung folgt der Außenrichtung des Feldes, nicht dem Seitennamen', () => {
      expect(new Set(m.fields.map((f) => f.side)).size).toBe(1) // im Umriss-Modell heißen alle Felder gleich
      expect(ansichtDesFeldes({ yaw: 0 })).toBe('front')
      expect(ansichtDesFeldes({ yaw: Math.PI })).toBe('back')
      expect(ansichtDesFeldes({ yaw: -Math.PI / 2 })).toBe('left')
      expect(ansichtDesFeldes({ yaw: Math.PI / 2 })).toBe('right')
      expect(ansichtDesFeldes({})).toBeNull()
    })

    it('Gebäudebreite je Ansicht: vorne/hinten die Länge, links/rechts die Tiefe des Umrisses', () => {
      const breite = (sd: typeof seiten[number]) => generateAnsicht(m, sd).elements.find((e) => e.id === 'building-face')!.width
      expect(breite('front')).toBeCloseTo(13.78, 1)
      expect(breite('back')).toBeCloseTo(13.78, 1)
      expect(breite('left')).toBeCloseTo(10.18, 1)
      expect(breite('right')).toBeCloseTo(10.18, 1)
    })

    it('Felder liegen im Bild im Bereich des Gebäudes (mit Überstand an den Ecken), nicht übereinander an einer Stelle', () => {
      for (const sd of seiten) {
        const a = generateAnsicht(m, sd)
        const wand = a.elements.find((e) => e.id === 'building-face')!
        const f = a.elements.filter((e) => e.id.startsWith('field-'))
        expect(Math.min(...f.map((e) => e.x))).toBeGreaterThan(-3)
        expect(Math.max(...f.map((e) => e.x + (e.width || 0)))).toBeLessThan((wand.width || 0) + 3)
        expect(Math.max(...f.map((e) => e.x + (e.width || 0))) - Math.min(...f.map((e) => e.x))).toBeGreaterThan((wand.width || 0) * 0.6)
      }
    })

    it('Fußausgleich wird bis zum Aufstandspunkt gezeichnet (Ansicht und Schnitt)', () => {
      const mitFuss = { ...m, fields: m.fields.map((f) => ({ ...f, fuss: { stielM: 0.5, spindelM: 0.3, spindel80: false } })) }
      const unterste = untersteFelderJeStandflaeche(mitFuss.fields)
      const a = generateAnsicht(mitFuss, 'front')
      const staender = a.elements.filter((e) => /^fuss-/.test(e.id))
      expect(staender.length).toBe(unterste.filter((f) => ansichtDesFeldes(f) === 'front').length * 2)
      staender.forEach((e) => expect((e.y2 as number) - e.y).toBeCloseTo(0.8, 5))
      const s = generateSchnitt(mitFuss)
      const fs = s.elements.filter((e) => e.id.startsWith('fuss-schnitt'))
      expect(fs.length).toBeGreaterThanOrEqual(4)
      fs.forEach((e) => expect((e.y2 as number) - e.y).toBeCloseTo(0.8, 5))
      // ohne Ausgleich wird nichts erfunden
      expect(generateSchnitt(m).elements.some((e) => e.id.startsWith('fuss-schnitt'))).toBe(m.fields.some((f) => f.fuss))
    })

    it('Grundriss und Schnitt: Felder liegen außerhalb der Wandlinie (Innenlinie nach außen, kein Hineinragen in die Wand)', () => {
      const s = generateSchnitt(m)
      const wand = s.elements.find((e) => e.id === 'building-face')!
      for (const e of s.elements.filter((x) => x.id.startsWith('field-schnitt'))) {
        const innerhalb = e.x + (e.width || 0) > wand.x + 0.01 && e.x < wand.x + (wand.width || 0) - 0.01
        expect(innerhalb).toBe(false)
      }
    })

    it('Rechteck-Gebäude ohne Umriss: Ansichten wie bisher nach Seite', () => {
      const r = generateCADModel({ ...basis, umriss: undefined, lengthM: 12, widthM: 9 }, 'layher-allround')
      for (const sd of seiten) expect(felderIn(sd, r).length).toBe(r.fields.filter((f) => f.side === sd).length)
    })
  })
})
