// @vitest-environment node
// Linke Seite im CAD (Reiter „Gebäude“): kurzer Upload-Kasten, Formatliste und Weitere Wege aufklappbar – nichts entfernt.
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import BuildingForm from '../BuildingForm'
import AusrichtungBereich from '../AusrichtungBereich'
import type { BuildingParams } from '@/lib/calculations/cad-engine'

const b = { lengthM: 12, widthM: 9, heightM: 8, eavesHeightM: 8, roofHeightM: 0, floors: 2, floorHeightsM: [], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0.3, setbackM: 0, roofForm: 'flachdach', sides: ['front'] } as unknown as BuildingParams
const nix = () => {}
const html = renderToStaticMarkup(createElement(BuildingForm, { building: b, systemId: 'layher-allround', onChange: nix, onSystemChange: nix, onGenerate: nix, warnings: [] } as never))
const pos = (t: string) => html.indexOf(t)

describe('Reiter Gebäude aufgeräumt', () => {
  it('Upload-Kasten zeigt nur eine kurze Zeile, die volle Formatliste steht aufklappbar darunter', () => {
    expect(pos('Bilder, PDF, DXF, IFC, 3D-Modelle, Scans')).toBeGreaterThan(-1)
    expect(html).toMatch(/<details[^>]*data-testid="upload-formate"[^>]*>/)
    const kasten = html.slice(pos('Grundriss/Foto hochladen'), pos('upload-formate'))
    expect(kasten).not.toContain('Erlaubt: JPG')
    expect(html.slice(pos('upload-formate'))).toContain('Erlaubt: JPG')
  })
  it('Adresse und amtliches 3D-Modell sind noch da, aber hinter „Weitere Wege zum Gebäude“ (zugeklappt)', () => {
    expect(html).toMatch(/<details[^>]*data-testid="weitere-wege"[^>]*>/)
    expect(html).not.toMatch(/<details[^>]*data-testid="weitere-wege"[^>]*open/)
    const ab = pos('Weitere Wege zum Gebäude')
    expect(pos('Gebäude über Adresse suchen')).toBeGreaterThan(ab)
    expect(pos('Amtliches 3D-Gebäudemodell')).toBeGreaterThan(ab)
  })
  it('Umriss zeichnen und Projektdatei bleiben direkt sichtbar', () => {
    expect(pos('Umriss per Klick zeichnen')).toBeGreaterThan(-1)
    expect(pos('Umriss per Klick zeichnen')).toBeLessThan(pos('Weitere Wege zum Gebäude'))
  })
})

describe('Gebäudeausrichtung', () => {
  const h = renderToStaticMarkup(createElement(AusrichtungBereich, { building: b, onChange: nix }))
  it('Eingabe und Schnellwahl bleiben, der lange Erklärtext ist aufklappbar', () => {
    expect(h).toContain('Nordrichtung (°)')
    expect(h).toContain('>Nord<')
    expect(h).toMatch(/<details[^>]*><summary[^>]*>Was bedeutet das\?<\/summary>/)
    expect(h).toContain('Das Modell wird nicht gedreht')
  })
})
