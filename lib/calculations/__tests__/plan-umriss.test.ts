import { describe, it, expect } from 'vitest'
import { generateCADModel, generateGrundriss, generateSchnitt, generateAnsicht, ansichtDesFeldes, zeichneKoten, gelaendeLinieAusPunkten, untersteFelderJeStandflaeche, type SVGElement2D, type BuildingParams } from '../cad-engine'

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

  describe('Gelände und Koten', () => {
    it('ebenes Gelände: Geländelinie liegt auf ±0,00, keine zusätzliche Bezugslinie', () => {
      const a = generateAnsicht(m, 'front')
      const g = a.elements.find((e) => e.id === 'building-gelaende')!
      const hoehen = (g.d as string).replace('M ', '').split(' L ').map((q) => -parseFloat(q.split(',')[1]))
      hoehen.forEach((h) => expect(Math.abs(h)).toBeLessThan(0.051))
      expect(a.elements.some((e) => e.id === 'building-null')).toBe(false)
    })

    it('Hang: Geländelinie läuft durch die Aufstandspunkte, kein Fuß endet unter dem Gelände', () => {
      // Fußausgleich wächst entlang x: Gelände fällt von links nach rechts
      const hang = { ...m, fields: m.fields.map((f) => { const t = Math.round((0.2 + (f.positionX + 8) * 0.1) * 100) / 100; return { ...f, fuss: { stielM: 0, spindelM: t, spindel80: false } } }) }
      const a = generateAnsicht(hang, 'front')
      const g = a.elements.find((e) => e.id === 'building-gelaende')!
      const pkt = (g.d as string).replace('M ', '').split(' L ').map((q) => q.split(',').map(parseFloat) as [number, number])
      const yBei = (x: number) => { for (let i = 1; i < pkt.length; i++) if (x <= pkt[i][0] + 1e-9) { const [x0, y0] = pkt[i - 1], [x1, y1] = pkt[i]; return x1 === x0 ? y1 : y0 + (y1 - y0) * (x - x0) / (x1 - x0) } return pkt[pkt.length - 1][1] }
      const platten = a.elements.filter((e) => e.id.startsWith('fussplatte-'))
      expect(platten.length).toBeGreaterThan(2)
      // y nach unten positiv: Keine Fußplatte liegt unter jeder Geländelinie – sie steht auf oder über der vorderen Linie
      // oder auf bzw. über der dünnen Linie ihrer eigenen Reihe dahinter (Rücksprung)
      const linien = [pkt, ...a.elements.filter((e) => e.id.startsWith('building-gelaende-hinten-')).map((e) => (e.d as string).replace('M ', '').split(' L ').map((q) => q.split(',').map(parseFloat) as [number, number]))]
      const yAuf = (l: Array<[number, number]>, x: number): number | null => {
        if (x < l[0][0] - 0.06 || x > l[l.length - 1][0] + 0.06) return null
        for (let i = 1; i < l.length; i++) if (x <= l[i][0] + 1e-9) { const [x0, y0] = l[i - 1], [x1, y1] = l[i]; return x1 - x0 < 1e-9 ? Math.max(y0, y1) : y0 + (y1 - y0) * (Math.max(x, x0) - x0) / (x1 - x0) }
        return l[l.length - 1][1]
      }
      platten.forEach((e) => {
        const mx = (e.x + (e.x2 as number)) / 2
        expect(linien.some((l) => { const yl = yAuf(l, mx); return yl !== null && e.y <= yl + 0.011 })).toBe(true)
      })
      expect(a.elements.some((e) => e.id === 'building-null')).toBe(true)
      const s = generateSchnitt(hang)
      const gl = s.elements.find((e) => e.id === 'building-gelaende-links')!, gr = s.elements.find((e) => e.id === 'building-gelaende-rechts')!
      expect(gl.y).toBeGreaterThan(0)
      expect(gr.y).toBeGreaterThan(0)
      for (const e of s.elements.filter((x) => x.id.startsWith('fussplatte-schnitt'))) expect(e.y).toBeLessThanOrEqual(Math.max(gl.y, gr.y) + 0.001)
    })

    it('Geländelinie: je Bildlage zählt der vorderste Aufstandspunkt', () => {
      const l = gelaendeLinieAusPunkten([{ s: 2, h: -1, vorn: 0 }, { s: 2, h: -0.2, vorn: 3 }, { s: 5, h: -0.5, vorn: 3 }], 0, 8)
      expect(l).toEqual([[0, -0.2], [2, -0.2], [5, -0.5], [8, -0.5]])
      expect(gelaendeLinieAusPunkten([], 0, 8)).toEqual([[0, 0], [8, 0]])
    })

    it('Geländelinie: Reihe dahinter auf anderer Höhe erzeugt keinen Zacken', () => {
      // vordere Reihe (Haus) über die ganze Breite auf -1,0; dahinter eine kurze Reihe (Anbau) auf ±0,00 mit Ständern dazwischen
      const vorne = [0, 3, 6].map((s) => ({ s, h: -1, vorn: 5 }))
      const hinten = [1.5, 4.5].map((s) => ({ s, h: 0, vorn: 0 }))
      const l = gelaendeLinieAusPunkten([...vorne, ...hinten], -1, 7)
      l.forEach(([, h]) => expect(h).toBeCloseTo(-1, 6))
      expect(l[0][0]).toBe(-1)
      expect(l[l.length - 1][0]).toBe(7)
    })

    it('Geländelinie: wo die vordere Reihe endet, gilt die Reihe dahinter; geneigte Reihe wird zwischen den Ständern verbunden', () => {
      const vorne = [{ s: 0, h: -2, vorn: 5 }, { s: 4, h: -1, vorn: 5 }]
      const hinten = [{ s: 2, h: 0, vorn: 0 }, { s: 6, h: 0, vorn: 0 }, { s: 9, h: 0.5, vorn: 0 }]
      const l = gelaendeLinieAusPunkten([...vorne, ...hinten], 0, 9)
      const bei = (x: number) => l.find(([s]) => Math.abs(s - x) < 1e-6)![1]
      expect(bei(0)).toBeCloseTo(-2, 6)
      expect(bei(2)).toBeCloseTo(-1.5, 6) // Ständer der hinteren Reihe: hier gilt die geneigte vordere Reihe
      expect(bei(4)).toBeCloseTo(-1, 6)
      expect(bei(6)).toBeCloseTo(0, 6) // vordere Reihe zu Ende
      expect(bei(9)).toBeCloseTo(0.5, 6)
    })

    it('Koten: dicht beieinander liegende Höhen stehen in zwei Spalten', () => {
      const el: SVGElement2D[] = []
      const zwei = zeichneKoten(el, new Map([[0, '±0,00'], [0.3, '+0,30'], [2.92, '+2,92'], [3.2, '+3,20'], [3.5, '+3,50']]), -0.2)
      expect(zwei).toBe(true)
      const x = (h: number) => el.find((e) => e.id === `kote-text-${h}`)!.x
      expect(x(0.3)).toBeLessThan(x(0) - 2)
      expect(x(2.92)).toBe(x(0))
      expect(x(3.2)).toBeLessThan(x(2.92) - 2)
      expect(x(3.5)).toBe(x(0)) // nach einer versetzten Kote wieder die erste Spalte
      const el2: SVGElement2D[] = []
      expect(zeichneKoten(el2, new Map([[0, 'a'], [2, 'b'], [4, 'c']]), -0.2)).toBe(false)
    })
  })
})
