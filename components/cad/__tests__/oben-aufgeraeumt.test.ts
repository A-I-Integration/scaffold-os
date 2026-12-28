import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import SystemLeiste from '../SystemLeiste'
import AnsichtsReiter from '../AnsichtsReiter'
import BuildingForm from '../BuildingForm'

describe('CAD oben aufgeräumt', () => {
  it('Marken-Zeile zeigt nur einen kurzen Katalog-Hinweis', () => {
    const html = renderToStaticMarkup(createElement(SystemLeiste, { systemId: 'layher-allround', onSystemChange: () => {}, gewaehlteArtikel: 0 }))
    expect(html).not.toContain('Bauteil anklicken → Artikel wählen</span>')
    expect(html).toMatch(/● Katalog|○ Kein Katalog/)
  })

  it('„Echtes Gebäude laden“ und „Scans zusammenführen“ liegen ohne geladenes Gebäude hinter einem Aufklapper', () => {
    const q = readFileSync(join(process.cwd(), 'app/cad/page.tsx'), 'utf8')
    expect(q).toContain("data-testid='gebaeude-laden-weitere'")
    expect(q).toContain('Scans zusammenführen')
    expect(q).toContain('Echtes Gebäude laden')
  })

  it('Ansichten-Zeile nimmt rechts einen Zusatz auf und bleibt sonst gleich', () => {
    const mit = renderToStaticMarkup(createElement(AnsichtsReiter, { viewMode: '3d', ansicht2d: 'grundriss', hatModell: false, onWaehle: () => {}, rechts: createElement('span', { id: 'zusatz-rechts' }, 'X') } as never))
    const ohne = renderToStaticMarkup(createElement(AnsichtsReiter, { viewMode: '3d', ansicht2d: 'grundriss', hatModell: false, onWaehle: () => {} } as never))
    expect(mit).toContain('zusatz-rechts')
    expect(ohne).not.toContain('zusatz-rechts')
    expect(mit.replace('<span id="zusatz-rechts">X</span>', '')).toBe(ohne)
  })

  it('Traufen- und Dachhöhe liegen hinter „Weitere Angaben“, Länge, Breite und Höhe bleiben sichtbar', () => {
    const b = { lengthM: 12, widthM: 9, heightM: 8, eavesHeightM: 8, roofHeightM: 0, floors: 2, floorHeightsM: [], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0.3, setbackM: 0, roofForm: 'flachdach', sides: ['front'] }
    const nix = () => {}
    const html = renderToStaticMarkup(createElement(BuildingForm, { building: b, systemId: 'layher-allround', onChange: nix, onSystemChange: nix, onGenerate: nix, warnings: [] } as never))
    const d = html.indexOf('traufe-dach-weitere')
    expect(d).toBeGreaterThan(-1)
    expect(html.slice(d)).toContain('Traufenhöhe (m)')
    expect(html.slice(d)).toContain('Dachhöhe (m)')
    expect(html.slice(0, d)).not.toContain('Traufenhöhe (m)')
    expect(html.slice(0, d)).toContain('Gebäudehöhe (m)')
    expect(html.slice(0, d)).toContain('Gebäudebreite (m)')
  })

  it('Bauteil-Chips unten erscheinen erst mit Gerüst', () => {
    const q = readFileSync(join(process.cwd(), 'app/cad/page.tsx'), 'utf8')
    expect(q).toMatch(/data-testid='bauteil-chips'[^\n]*\$\{model \? '' : 'hidden'\}/)
  })
})
