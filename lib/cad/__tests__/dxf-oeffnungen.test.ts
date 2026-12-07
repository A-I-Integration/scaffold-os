import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { oeffnungenAusAnsichten, seiteAusTitel } from '../dxf-oeffnungen'
import { leseDxfUmriss } from '../dxf-umriss'
import type { Punkt2 } from '../grundriss-erkennung'

const rechteck = (x: number, y: number, b: number, h: number): Punkt2[] => [[x, y], [x, y + h], [x + b, y + h], [x + b, y]]
const lies = (d: string) => leseDxfUmriss(readFileSync(join(process.cwd(), 'lib/cad/__tests__/daten', d), 'utf8'))

describe('Seite aus dem Titel der Ansicht', () => {
  it('Vorder-, Rück-, links, rechts', () => {
    expect(['Vorderansicht', 'Ansicht Straße', 'Rückansicht', 'Hofansicht', 'Ansicht links', 'Ansicht rechts'].map((t) => seiteAusTitel(t, false))).toEqual(['front', 'front', 'back', 'back', 'left', 'right'])
  })
  it('Himmelsrichtung nur bei ungedrehtem Grundriss: Süd = vorne, Nord = hinten, Ost = rechts, West = links', () => {
    expect(['Ansicht Süd', 'ANSICHT NORD', 'Ansicht Ost', 'Westansicht'].map((t) => seiteAusTitel(t, true))).toEqual(['front', 'back', 'right', 'left'])
    expect(seiteAusTitel('Ansicht Süd', false)).toBeNull()
    expect(seiteAusTitel('Seitenansicht', true)).toBeNull()
  })
})

describe('Fenster und Türen aus den Ansichten', () => {
  const vorne = { figur: rechteck(0, 0, 12, 6), titel: 'Vorderansicht' }
  it('Lage ab Fassadenmitte, Unterkante, Maße; Tür = steht auf dem Boden und ist mindestens 1,80 m hoch', () => {
    const o = oeffnungenAusAnsichten([vorne], [rechteck(1.9, 1.2, 1.2, 1.4), rechteck(4.2, 0, 1, 2.1)], 1, 12, 8, false)!
    expect(o.liste).toEqual([
      { art: 'fenster', seite: 'front', mitteM: -3.5, untenM: 1.2, breiteM: 1.2, hoeheM: 1.4, geschoss: 0 },
      { art: 'tuer', seite: 'front', mitteM: -1.3, untenM: 0, breiteM: 1, hoeheM: 2.1, geschoss: 0 },
    ])
    expect(o.seiten).toEqual(['front'])
  })
  it('von außen gesehen: hinten und rechts laufen gegen die Modellachse, vorne und links mit ihr', () => {
    const f = [rechteck(1, 1, 1, 1)]
    const lage = (titel: string, b: number) => oeffnungenAusAnsichten([{ figur: rechteck(0, 0, b, 6), titel }], f, 1, 12, 8, false)!.liste[0].mitteM
    expect([lage('Vorderansicht', 12), lage('Rückansicht', 12), lage('Ansicht links', 8), lage('Ansicht rechts', 8)]).toEqual([-4.5, 4.5, -2.5, 2.5])
  })
  it('Fensterreihen werden zu Geschossen; was kein Rechteck in Fenstergröße ist, zählt nicht', () => {
    const dreieck: Punkt2[] = [[5, 1], [6, 1], [5.5, 2]]
    const o = oeffnungenAusAnsichten([vorne], [rechteck(1, 0.9, 1.5, 1.4), rechteck(1, 3.7, 1.5, 1.4), rechteck(4, 3.75, 1.5, 1.4), dreieck, rechteck(8, 1, 0.2, 0.2), rechteck(0, 0, 12, 6), rechteck(20, 1, 1, 1)], 1, 12, 8, false)!
    expect(o.liste.map((x) => x.geschoss)).toEqual([0, 1, 1])
  })
  it('Ansicht ohne genannte Seite: nach der Breite, als Vorschlag im Hinweis; jede Seite nur einmal', () => {
    const o = oeffnungenAusAnsichten([vorne, { figur: rechteck(20, 0, 8, 6), titel: 'Seitenansicht' }, { figur: rechteck(40, 0, 12, 6), titel: 'Vorderansicht' }], [rechteck(1, 1, 1, 1), rechteck(21, 1, 1, 1), rechteck(41, 1, 1, 1)], 1, 12, 8, false)!
    expect(o.liste.map((x) => x.seite)).toEqual(['front', 'right'])
    expect(o.hinweise.join(' ')).toContain('„Seitenansicht“ nennt keine Seite; übernommen als rechts – bitte prüfen.')
    expect(o.hinweise.join(' ')).toContain('Für Vorderseite liegt schon eine Ansicht vor')
    expect(o.hinweise.join(' ')).toContain('Keine Ansicht für: Rückseite, links')
  })
  it('quadratisches Gebäude ohne eindeutigen Titel: nichts wird geraten', () => {
    expect(oeffnungenAusAnsichten([{ figur: rechteck(0, 0, 10, 6), titel: 'Seitenansicht' }], [rechteck(1, 1, 1, 1)], 1, 10, 10, false)).toBeNull()
  })
})

describe('Dateien', () => {
  it('Musterhaus: 20 Fenster und 1 Tür an vier Seiten, in zwei Geschossen, an den Stellen des Grundrisses', () => {
    const e = lies('musterhaus-12-50x9-00.dxf')
    if (!e.ok) throw new Error('nicht gelesen')
    const o = e.oeffnungen!
    const zahl = (s: string, a: string) => o.liste.filter((x) => x.seite === s && x.art === a).length
    expect([zahl('front', 'fenster'), zahl('back', 'fenster'), zahl('left', 'fenster'), zahl('right', 'fenster'), zahl('front', 'tuer')]).toEqual([6, 6, 4, 4, 1])
    expect(o.hinweise).toEqual([])
    expect([...new Set(o.liste.filter((x) => x.seite === 'front' && x.art === 'fenster').map((x) => x.mitteM))].sort((a, b) => a - b)).toEqual([-3.995, -0.495, 3.505])
    expect([...new Set(o.liste.filter((x) => x.seite === 'back').map((x) => x.mitteM))].sort((a, b) => a - b)).toEqual([-3.995, -0.495, 3.505])
    expect([...new Set(o.liste.filter((x) => x.seite === 'right').map((x) => x.mitteM))].sort((a, b) => a - b)).toEqual([-1.63, 1.87])
    expect([...new Set(o.liste.filter((x) => x.seite === 'left').map((x) => x.mitteM))].sort((a, b) => a - b)).toEqual([-1.63, 1.87])
    expect(o.liste.find((x) => x.art === 'tuer')).toMatchObject({ seite: 'front', mitteM: 1.455, untenM: 0 })
    expect(Math.max(...o.liste.map((x) => x.geschoss))).toBe(1)
  })
  it('Testblatt 12 × 8 × 6: Vorderansicht 3 Fenster und 1 Tür; Seitenansicht als rechts, mit Hinweis', () => {
    const e = lies('blatt-grundriss-ansichten-12x8x6.dxf')
    if (!e.ok) throw new Error('nicht gelesen')
    expect(e.oeffnungen!.liste.map((x) => `${x.seite} ${x.art} ${x.mitteM}`)).toEqual(['front tuer -1.3', 'front fenster -3.5', 'front fenster 0', 'front fenster 3.5', 'right fenster 1.5', 'right fenster -2'])
    expect(e.oeffnungen!.hinweise).toEqual(['„3. SEITENANSICHT“ nennt keine Seite; übernommen als rechts – bitte prüfen.', 'Keine Ansicht für: Rückseite, links – dort sind keine Fenster eingetragen.'])
  })
})

import { generateBuildingFeatures, type BuildingParams } from '@/lib/calculations/cad-engine'
describe('Übernahme ins Gebäudemodell', () => {
  it('Musterhaus: das Modell zeigt genau die gelesenen 20 Fenster und die Tür', () => {
    const e = lies('musterhaus-12-50x9-00.dxf')
    if (!e.ok) throw new Error('nicht gelesen')
    const f = e.oeffnungen!.liste
    const b = {
      lengthM: 12.5, widthM: 9, heightM: 9.4, eavesHeightM: 6, roofHeightM: 3.4, roofForm: 'satteldach', floors: 2, floorHeightsM: [], windowCount: 20, doorCount: 1, balconyCount: 0, overhangM: 0.5, setbackM: 0,
      sides: ['front', 'back', 'left', 'right'],
      fensterFest: f.filter((o) => o.art === 'fenster').map((o, i) => ({ id: `dxf-${i}`, side: o.seite, offsetAlongM: o.mitteM, bottomY: o.untenM, widthM: o.breiteM, heightM: o.hoeheM, floorIndex: o.geschoss })),
      tueren: f.filter((o) => o.art === 'tuer').map((o, i) => ({ id: `dxf-${i}`, side: o.seite, offsetAlongM: o.mitteM, widthM: o.breiteM, heightM: o.hoeheM })),
    } as unknown as BuildingParams
    const merkmale = generateBuildingFeatures(b)
    expect(merkmale.filter((m) => m.type === 'window')).toHaveLength(20)
    expect(merkmale.filter((m) => m.type === 'door')).toHaveLength(1)
  })
})
