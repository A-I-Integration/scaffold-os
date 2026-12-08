import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { seitenGebaeude } from '../aufmass-seiten'
import { aufmassZuCad } from '../aufmass-zu-cad'
import { leseDxfUmriss } from '../dxf-umriss'
import { uebernimmPlan } from '@/lib/aufmass-planerkennung'

const O = (id: string, art: string, abstand: string, bruestung = '0,90', breite = '1,20', hoehe = '1,40') => ({ id, art, breite, hoehe, abstand, bruestung })
const S2 = {
  laenge: '12', hoehe: '6', dachform: 'Flachdach',
  oeffnungenHaupt: [O('a', 'fenster', '1,90'), O('t', 'tuer', '4,20', '0', '1,00', '2,10'), O('b', 'fenster', '1,90', '3,70')],
  abschnitte: [
    { bezeichnung: 'Rückseite', laenge: '12', hoehe: '6', oeffnungen: [O('c', 'fenster', '1,90')] },
    { bezeichnung: 'Linke Seite', laenge: '8', hoehe: '6', oeffnungen: [O('d', 'fenster', '1,00')] },
    { bezeichnung: 'Rechte Seite', laenge: '8', hoehe: '6', oeffnungen: [O('e', 'fenster', '1,00')] },
  ],
}

describe('Vier Gebäudeseiten aus dem Aufmaß', () => {
  it('Rechteck mit Länge, Breite, allen Seiten; Öffnungen ab Fassadenmitte, hinten und rechts gespiegelt', () => {
    const r = seitenGebaeude(S2)
    if (!r.gebaeude) throw new Error(r.grund)
    expect([r.gebaeude.lengthM, r.gebaeude.widthM, r.gebaeude.sides, r.gebaeude.reihen]).toEqual([12, 8, ['front', 'back', 'left', 'right'], 2])
    expect(r.gebaeude.fensterFest.map((f) => [f.side, f.offsetAlongM, f.bottomY, f.floorIndex])).toEqual([['front', -3.5, 0.9, 0], ['front', -3.5, 3.7, 1], ['back', 3.5, 0.9, 0], ['left', -2.4, 0.9, 0], ['right', 2.4, 0.9, 0]])
    expect(r.gebaeude.tueren).toEqual([{ id: 'aufmass-0', side: 'front', offsetAlongM: -1.3, widthM: 1, heightM: 2.1 }])
  })
  it('nur Vorderseite und eine Giebelseite erfasst: Breite von dieser Seite, nur diese Seiten eingerüstet', () => {
    const r = seitenGebaeude({ laenge: '12', hoehe: '6', abschnitte: [{ bezeichnung: 'Rückseite', laenge: '', hoehe: '' }, { bezeichnung: 'Rechte Seite', laenge: '8', hoehe: '6' }] })
    expect(r.gebaeude && [r.gebaeude.widthM, r.gebaeude.sides]).toEqual([8, ['front', 'right']])
  })
  it('kein Rechteck: Grund wird genannt', () => {
    const grund = (ab: unknown[]) => { const r = seitenGebaeude({ laenge: '12', hoehe: '6', abschnitte: ab }); return r.gebaeude ? 'ok' : r.grund }
    expect(grund([{ bezeichnung: 'Anbau', laenge: '4', hoehe: '3' }])).toBe('„Anbau“ ist keine der vier Gebäudeseiten')
    expect(grund([{ bezeichnung: 'Rückseite', laenge: '10', hoehe: '6' }, { bezeichnung: 'Linke Seite', laenge: '8', hoehe: '6' }])).toBe('die Rückseite ist 10 m lang, die Hauptfassade 12 m')
    expect(grund([{ bezeichnung: 'Linke Seite', laenge: '8', hoehe: '6' }, { bezeichnung: 'Rechte Seite', laenge: '9', hoehe: '6' }])).toBe('linke und rechte Seite sind unterschiedlich lang (8 m und 9 m)')
    expect(grund([{ bezeichnung: 'Rückseite', laenge: '12', hoehe: '6' }])).toBe('die Gebäudebreite fehlt (linke oder rechte Seite ohne Maß)')
    expect(grund([{ bezeichnung: 'Linke Seite', laenge: '8', hoehe: '4' }])).toBe('die Seiten sind unterschiedlich hoch')
    expect(grund([])).toBe('')
  })
})

describe('Aufmaß → CAD mit vier Seiten', () => {
  it('das CAD bekommt ein Gebäude 12 × 8 m, alle Seiten, feste Fenster und die Tür – keine Abschnitte in einer Reihe, Breite muss nicht eigens eingetragen sein', () => {
    const r = aufmassZuCad({ step2: S2, step3: { system: 'mj-uniconnect' } })
    expect(r.ok).toBe(true)
    expect(r.building).toMatchObject({ lengthM: 12, widthM: 8, heightM: 6, sides: ['front', 'back', 'left', 'right'], windowCount: 5, doorCount: 1, floors: 2, roofForm: 'flachdach' })
    expect(r.building!.sections).toBeUndefined()
    expect(r.building!.fensterFest).toHaveLength(5)
    expect(r.hinweise.join(' ')).toContain('Gebäude 12 × 8 m aus den Gebäudeseiten des Aufmaßes. Eingerüstet: Vorderseite, Rückseite, links, rechts. 5 Fenster und 1 Tür an der erfassten Stelle.')
  })
  it('andere Fassaden-Namen: wie bisher Abschnitte in einer Reihe, mit dem Grund im Hinweis', () => {
    const r = aufmassZuCad({ step2: { laenge: '12', breite: '8', hoehe: '6', abschnitte: [{ bezeichnung: 'Anbau', laenge: '4', hoehe: '3' }] }, step3: { system: 'mj-uniconnect' } })
    expect(r.building!.sections).toHaveLength(2)
    expect(r.building!.sides).toEqual(['front'])
    expect(r.hinweise.join(' ')).toContain('weil „Anbau“ ist keine der vier Gebäudeseiten')
  })
  it('Kreis geschlossen: Musterhaus aus der DXF ins Aufmaß und von dort ins CAD – die Fenster sitzen dort, wo die DXF sie zeigt', () => {
    const e = leseDxfUmriss(readFileSync(join(process.cwd(), 'lib/cad/__tests__/daten/musterhaus-12-50x9-00.dxf'), 'utf8'))
    if (!e.ok) throw new Error('nicht gelesen')
    let n = 0
    const r = aufmassZuCad({ step2: uebernimmPlan({}, e, () => `o${++n}`).step2, step3: { system: 'mj-uniconnect' } })
    expect(r.building).toMatchObject({ lengthM: 12.5, widthM: 9, heightM: 9.4, eavesHeightM: 6, roofHeightM: 3.4, windowCount: 20, doorCount: 1, floors: 2, roofForm: 'satteldach' })
    const lage = (side: string) => [...new Set(r.building!.fensterFest!.filter((f) => f.side === side).map((f) => f.offsetAlongM))].sort((a, b) => a - b)
    const dxf = (side: string) => [...new Set(e.oeffnungen!.liste.filter((o) => o.seite === side && o.art === 'fenster').map((o) => o.mitteM))].sort((a, b) => a - b)
    for (const s of ['front', 'back', 'left', 'right']) for (let i = 0; i < dxf(s).length; i++) expect(Math.abs(lage(s)[i] - dxf(s)[i]), s).toBeLessThanOrEqual(0.006)
    expect(r.building!.tueren![0]).toMatchObject({ side: 'front', widthM: 1.01 })
    expect(Math.abs(r.building!.tueren![0].offsetAlongM - 1.455)).toBeLessThanOrEqual(0.006)
  })
})

describe('Hinweise in deutscher Schreibweise und mit dem wirklich gesetzten System', () => {
  it('Komma statt Punkt; ohne System im Aufmaß nennt der Hinweis MJ Uni-Connect, nicht ein anderes System', () => {
    const r = aufmassZuCad({ step2: { ...S2, laenge: '12,5', abschnitte: [{ bezeichnung: 'Linke Seite', laenge: '8,25', hoehe: '6' }] } })
    expect(r.systemId).toBe('mj-uniconnect')
    expect(r.hinweise.join(' ')).toContain('Gebäude 12,5 × 8,25 m aus den Gebäudeseiten')
    expect(r.hinweise.join(' ')).toMatch(/im CAD wurde MJ.*Uni-Connect gesetzt/)
    expect(r.hinweise.join(' ')).not.toContain('Layher')
  })
})
