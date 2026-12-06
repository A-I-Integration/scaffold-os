import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUEHNE_HELL, BUEHNE_DUNKEL, buehnenFarben, helligkeit } from '../buehne'

const kontrast = (a: string, b: string) => { const [h, d] = [helligkeit(a), helligkeit(b)].sort((x, y) => y - x); return (h + 0.05) / (d + 0.05) }

describe('3D-Bühne', () => {
  it('hell und dunkel sind eindeutig getrennt', () => {
    expect(buehnenFarben(false)).toBe(BUEHNE_HELL)
    expect(buehnenFarben(true)).toBe(BUEHNE_DUNKEL)
    expect(helligkeit(BUEHNE_HELL.unten)).toBeGreaterThan(0.7)
    expect(helligkeit(BUEHNE_DUNKEL.unten)).toBeLessThan(0.05)
  })

  it('Verlauf ist ruhig: oben und unten liegen nah beieinander', () => {
    for (const b of [BUEHNE_HELL, BUEHNE_DUNKEL]) expect(kontrast(b.oben, b.unten)).toBeLessThan(1.4)
  })

  it('Raster bleibt dezent: geringer Kontrast zum Hintergrund, Hauptlinien etwas deutlicher als Zellen', () => {
    for (const b of [BUEHNE_HELL, BUEHNE_DUNKEL]) {
      expect(kontrast(b.rasterHaupt, b.unten)).toBeLessThan(1.8)
      expect(kontrast(b.rasterHaupt, b.unten)).toBeGreaterThan(kontrast(b.rasterZelle, b.unten))
    }
  })

  it('3D-Ansicht nutzt die Bühne statt Himmel und grauer Bodenplatte', () => {
    const t = readFileSync(join(process.cwd(), 'components/cad/Scaffold3D.tsx'), 'utf8')
    expect(t).toContain('<BuehnenHintergrund')
    expect(t).not.toContain('<Sky ')
    expect(t).toContain('buehne.rasterZelle')
  })
})
