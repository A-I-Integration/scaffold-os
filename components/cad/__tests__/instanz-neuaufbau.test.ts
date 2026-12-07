import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Wechsel der Darstellung (Real / Nach Bauteil / Präsentation) tauscht Material bzw. Geometrie der Instanzgruppen.
 * Die 3D-Schicht baut die Gruppe dann neu auf; Lage und Farbe jeder Instanz müssen danach erneut gesetzt werden,
 * sonst liegen alle Bauteile der Gruppe in Einheitsgröße im Ursprung.
 */
describe('Instanzgruppen nach Wechsel der Darstellung', () => {
  const t = readFileSync(join(process.cwd(), 'components/cad/Scaffold3D.tsx'), 'utf8')
  const abhaengigkeiten = (marke: string) => {
    const i = t.indexOf(marke)
    expect(i).toBeGreaterThan(0)
    const rest = t.slice(i)
    const m = rest.match(/\n  \}, \[([^\]]+)\]\)/)
    expect(m).not.toBeNull()
    return m![1].split(',').map((x) => x.trim())
  }

  it('Lagen werden neu gesetzt, wenn sich Geometrie oder Material der Gruppe ändert', () => {
    const d = abhaengigkeiten('mesh.setMatrixAt(i, instanzMatrix(item, type, tube, dummy))')
    expect(d).toContain('geometry')
    expect(d).toContain('material')
    expect(d).toContain('items')
  })

  it('Farben werden neu gesetzt, wenn sich Geometrie oder Material der Gruppe ändert', () => {
    const d = abhaengigkeiten('mesh.setColorAt(i, col)')
    expect(d).toContain('geometry')
    expect(d).toContain('material')
  })

  it('die Instanzgruppe hängt tatsächlich an Geometrie und Material (Neuaufbau bei Wechsel)', () => {
    expect(t).toContain('args={[geometry, material, items.length]}')
  })
})
