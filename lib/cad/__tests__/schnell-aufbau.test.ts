// Schnelländerung am angeklickten Feld: eine Lage drauf / oberste Lage weg – Rechteck und Umriss.
import { describe, it, expect } from 'vitest'
import { generateCADModel, type BuildingParams, type CADModel } from '../../calculations/cad-engine'
import { schnellAufbau, stockeAuf } from '../bereiche'
import { lFormUmriss } from '../../calculations/cad-umriss'

const basis: BuildingParams = {
  lengthM: 12, widthM: 9, heightM: 9, eavesHeightM: 9, roofHeightM: 0, roofForm: 'flachdach',
  floors: 3, floorHeightsM: [3, 3, 3], windowCount: 0, doorCount: 0, balconyCount: 0,
  overhangM: 0, setbackM: 0, sides: ['front', 'back', 'left', 'right'],
}
const formen: [string, BuildingParams][] = [
  ['Rechteck', basis],
  ['Umriss (L-Form)', { ...basis, umriss: lFormUmriss(12, 9, 6, 5) } as BuildingParams],
]

/** Modell ohne die Bauteile der angegebenen Felder (wie nach „Entfernen“) */
const ohneFelder = (m: CADModel, feldIds: string[]): CADModel => ({ ...m, components3D: m.components3D.filter((c) => !c.fieldId || !feldIds.includes(c.fieldId)) })

for (const [name, b] of formen) {
  describe(`Schnell auf-/abbauen – ${name}`, () => {
    const m = generateCADModel(b, 'layher-allround')
    const teil = m.components3D.find((c) => c.fieldId && m.fields.find((f) => f.id === c.fieldId)?.levelIndex === 0 && !m.fields.find((f) => f.id === c.fieldId)!.isCorner)!
    const feld = m.fields.find((f) => f.id === teil.fieldId)!

    it('„Lage drauf“ setzt genau ein Feld mehr auf genau diese Spalte', () => {
      const s = schnellAufbau(m, teil.id)!
      expect(s.aufstocken).not.toBeNull()
      expect(s.aufstocken!.lagen).toBe(1)
      const neu = stockeAuf(m, s.aufstocken!)
      expect(neu.fields.length).toBe(m.fields.length + 1)
      const hinzu = neu.fields.filter((f) => !m.fields.some((x) => x.id === f.id))
      expect(hinzu).toHaveLength(1)
      expect(hinzu[0].positionX).toBe(feld.positionX)
      expect(hinzu[0].positionZ).toBe(feld.positionZ)
      expect(hinzu[0].levelIndex).toBeGreaterThan(Math.max(...m.fields.filter((f) => f.positionX === feld.positionX && f.positionZ === feld.positionZ).map((f) => f.levelIndex)))
    })

    it('„Oberste Lage weg“ meint die höchste Lage dieser Spalte', () => {
      const s = schnellAufbau(m, teil.id)!
      const spalte = m.fields.filter((f) => f.positionX === feld.positionX && f.positionZ === feld.positionZ && f.side === feld.side && f.kante === feld.kante)
      const hoechste = Math.max(...spalte.map((f) => f.levelIndex))
      expect(s.oberste!.lageNr).toBe(hoechste + 1)
      expect(s.oberste!.feldIds).toEqual(spalte.filter((f) => f.levelIndex === hoechste).map((f) => f.id))
      expect(s.oberste!.bauteilIds.length).toBeGreaterThan(0)
    })

    it('mehrmals abbauen: jedes Mal die nächste Lage; „Lage drauf“ ist dann gesperrt, bis Rückgängig', () => {
      let modell = m
      const spalte = m.fields.filter((f) => f.positionX === feld.positionX && f.positionZ === feld.positionZ && f.side === feld.side && f.kante === feld.kante)
      const lagen = new Set(spalte.map((f) => f.levelIndex)).size
      expect(lagen).toBeGreaterThan(1)
      const erste = schnellAufbau(modell, teil.id)!
      modell = ohneFelder(modell, erste.oberste!.feldIds)
      const zweite = schnellAufbau(modell, teil.id)!
      expect(zweite.oberste!.lageNr).toBe(erste.oberste!.lageNr - 1)
      expect(zweite.oberste!.anzahlLagen).toBe(lagen - 1)
      expect(zweite.aufstocken).toBeNull()
      expect(zweite.aufGrund).toMatch(/Rückgängig/)
    })

    it('ohne Feldbezug (z. B. Anker) gibt es keine Schnelländerung', () => {
      const ohne = m.components3D.find((c) => !c.fieldId)
      if (ohne) expect(schnellAufbau(m, ohne.id)).toBeNull()
      expect(schnellAufbau(m, 'gibt-es-nicht')).toBeNull()
    })
  })
}
