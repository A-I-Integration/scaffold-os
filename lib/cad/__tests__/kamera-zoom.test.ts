import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ZOOM_NAH_M, ZOOM_FERN_M, lodStufe } from '../kamera-zoom'

describe('Zoom der 3D-Kamera', () => {
  it('nah genug für ein einzelnes Bauteil, weit genug für das Gelände', () => {
    expect(ZOOM_NAH_M).toBeLessThanOrEqual(1)
    expect(ZOOM_NAH_M).toBeGreaterThan(0.2)
    expect(ZOOM_FERN_M).toBe(150)
  })
  it('Detailstufen wie bisher: voll bis rund 85 m, vereinfacht bis 121 m, darüber grob', () => {
    expect([0.8, 5, 40, 84].map(lodStufe)).toEqual([0, 0, 0, 0])
    expect([85, 100, 120].map(lodStufe)).toEqual([1, 1, 1])
    expect([122, 150].map(lodStufe)).toEqual([2, 2])
  })
  it('die 3D-Ansicht zoomt auf den Zeiger und nutzt diese Grenzen', () => {
    const quelle = readFileSync(join(process.cwd(), 'components/cad/Scaffold3D.tsx'), 'utf8')
    const steuerung = quelle.slice(quelle.indexOf('<OrbitControls'), quelle.indexOf('</Canvas>'))
    expect(steuerung).toContain('zoomToCursor')
    expect(steuerung).toContain('minDistance={ZOOM_NAH_M}')
    expect(steuerung).toContain('maxDistance={ZOOM_FERN_M}')
    expect(steuerung).not.toMatch(/minDistance=\{\d/)
  })
})
