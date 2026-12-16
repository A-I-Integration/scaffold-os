import { describe, it, expect } from 'vitest'
import { generateCADModel } from '@/lib/calculations/cad-engine'
import { geruestAbwicklung, abwicklungText } from '../geruest-abwicklung'
import { erzeugeAnalyse } from '../analyse'
import { erzeugeLeistungsverzeichnis, LV_STANDARD_EINGABEN } from '@/lib/leistungsverzeichnis'

const haus = (sides: string[]): any => ({ lengthM: 18, widthM: 12, heightM: 10, eavesHeightM: 10, roofHeightM: 0, roofForm: 'flachdach', floors: 3, floorHeightsM: [], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0, setbackM: 0, sides })

describe('Technisch längste Abwicklung des Gerüsts (aus dem CAD-Modell)', () => {
  it('Umlauf um ein 18 × 12 m Haus: ein geschlossener Zug mit 4 Ecken, Länge = Gerüstlänge, Höhe = oberste Lage', () => {
    const m = generateCADModel(haus(['front', 'back', 'left', 'right']), 'mj-uniconnect')
    const a = geruestAbwicklung(m)!
    expect(a.zuege).toHaveLength(1)
    expect(a.laengsterZug.seiten.map((s) => s.name)).toEqual(['Vorderseite', 'Rechts', 'Rückseite', 'Links'])
    expect(a.laengsterZug.geschlossen).toBe(true)
    expect(a.laengsterZug.ecken).toBe(4)
    expect(a.laengsterZug.laengeM).toBeCloseTo(m.totalLengthM, 1)
    expect(a.obersteLageM).toBeCloseTo(Math.max(...m.levels.map((l) => l.topY)), 2)
    expect(a.hoeheMaxM).toBeCloseTo(m.totalHeightM, 2)
    expect(a.gesamtLaengeM).toBe(a.laengsterZug.laengeM)
    expect(abwicklungText(a).breite).toContain('geschlossener Umlauf')
  })
  it('Vorder- und Rückseite ohne Verbindung: zwei getrennte Züge, längster = eine Seite, Gesamt = beide', () => {
    const m = generateCADModel(haus(['front', 'back']), 'mj-uniconnect')
    const a = geruestAbwicklung(m)!
    expect(a.zuege).toHaveLength(2)
    expect(a.laengsterZug.seiten).toHaveLength(1)
    expect(a.laengsterZug.ecken).toBe(0)
    expect(a.gesamtLaengeM).toBeCloseTo(a.zuege[0].laengeM + a.zuege[1].laengeM, 2)
    expect(abwicklungText(a).gesamt).toContain('2 getrennten Gerüstzügen')
  })
  it('Vorderseite + Rechts: ein Zug mit 1 Ecke, nicht geschlossen', () => {
    const a = geruestAbwicklung(generateCADModel(haus(['front', 'right']), 'mj-uniconnect'))!
    expect(a.zuege).toHaveLength(1)
    expect(a.laengsterZug.ecken).toBe(1)
    expect(a.laengsterZug.geschlossen).toBe(false)
    expect(abwicklungText(a).breite).toContain('1 Ecke)')
  })
  it('steht in der Analyse und im LV-Kopf', () => {
    const m = generateCADModel(haus(['front', 'back', 'left', 'right']), 'mj-uniconnect')
    const an = erzeugeAnalyse(m, 1000, 5000)
    expect(an.kennzahlen.map((k) => k.label)).toEqual(expect.arrayContaining(['Technisch längste Abwicklung – Breite', 'Technisch längste Abwicklung – Höhe', 'Gesamte Gerüstabwicklung', 'Größte zusammenhängende Gerüstfläche']))
    const lv = erzeugeLeistungsverzeichnis({ model: m, materials: [], aufbauStunden: 10, abbauStunden: 8 }, { ...LV_STANDARD_EINGABEN, stundensatzFacharbeiter: 50, stundensatzHelfer: 30, mietsatzProzentProWoche: 2 } as any)
    const kopf = Object.fromEntries(lv.kopf.map((k) => [k.label, k.wert]))
    expect(kopf['Technisch längste Abwicklung Breite']).toMatch(/m \(Vorderseite, Rechts, Rückseite, Links; geschlossener Umlauf\)/)
    expect(kopf['Technisch längste Abwicklung Höhe']).toMatch(/m \(Gerüsthöhe wie in der Gerüstfläche; oberste Lage .* m\)/)
  })
})
