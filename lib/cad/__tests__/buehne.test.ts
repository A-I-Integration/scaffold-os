import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUEHNE_HELL, BUEHNE_DUNKEL, GRUNDGRENZE_HALBE_BREITE_M, GEBAEUDE_FARBEN, BUEHNEN_LICHT, STUDIO_LICHT, buehnenFarben, helligkeit } from '../buehne'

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

  it('Gelände tritt zurück: näher am Hintergrund als die Gebäudewand', () => {
    const wand = GEBAEUDE_FARBEN.wand
    for (const b of [BUEHNE_HELL, BUEHNE_DUNKEL]) {
      expect(kontrast(b.gelaende, b.unten)).toBeLessThan(2.2)
      expect(kontrast(b.gelaende, b.unten)).toBeGreaterThan(1.05) // aber noch als Fläche erkennbar
    }
    expect(kontrast(BUEHNE_DUNKEL.gelaende, BUEHNE_DUNKEL.unten)).toBeLessThan(kontrast(wand, BUEHNE_DUNKEL.unten))
  })

  it('Grundgrenze: schmal und grau statt breit und orange, aber lesbar', () => {
    expect(GRUNDGRENZE_HALBE_BREITE_M).toBeLessThan(0.05)
    for (const b of [BUEHNE_HELL, BUEHNE_DUNKEL]) expect(kontrast(b.grundgrenze, b.gelaende)).toBeGreaterThan(2)
    const t = readFileSync(join(process.cwd(), 'components/cad/Scaffold3D.tsx'), 'utf8')
    const stelle = t.slice(t.indexOf('function Grundgrenze3D'), t.indexOf('function Grundgrenze3D') + 1800)
    expect(stelle).not.toContain('#e8590c')
    expect(stelle).toContain('buehne.grundgrenze')
    const hang = t.slice(t.indexOf('function Hanggelaende'), t.indexOf('function Hanggelaende') + 700)
    expect(hang).toContain('buehne.gelaende')
  })

  it('helle Bühne: Gelände hebt sich von Hintergrund UND Hauswand ab (nicht ausgewaschen)', () => {
    expect(kontrast(BUEHNE_HELL.gelaende, BUEHNE_HELL.unten)).toBeGreaterThan(1.35)
    expect(kontrast(GEBAEUDE_FARBEN.wand, BUEHNE_HELL.gelaende)).toBeGreaterThan(1.5)
  })

  it('Gebäude: Dach klar von der Wand abgesetzt, Wand hell', () => {
    expect(helligkeit(GEBAEUDE_FARBEN.wand)).toBeGreaterThan(0.75)
    expect(kontrast(GEBAEUDE_FARBEN.wand, GEBAEUDE_FARBEN.dach)).toBeGreaterThan(3)
    const t = readFileSync(join(process.cwd(), 'components/cad/Scaffold3D.tsx'), 'utf8')
    expect(t).toContain('GEBAEUDE_FARBEN.wand')
    expect(t).toContain('GEBAEUDE_FARBEN.dach')
    expect(t).not.toContain('color="#8a5a3c"')
  })

  it('Licht: auf der Bühne mehr Richtung, weniger Grundhelligkeit als im weißen Studio', () => {
    expect(BUEHNEN_LICHT.grund).toBeLessThan(STUDIO_LICHT.grund)
    expect(BUEHNEN_LICHT.sonne).toBeGreaterThan(STUDIO_LICHT.sonne)
    expect(BUEHNEN_LICHT.umgebung).toBeLessThan(STUDIO_LICHT.umgebung) // Rundumlicht hellt sonst jede Schattenseite auf
    expect(BUEHNEN_LICHT.himmel).toBeLessThan(STUDIO_LICHT.himmel)
    expect(STUDIO_LICHT).toEqual({ grund: 0.55, himmel: 0.35, sonne: 1.3, umgebung: 0.6 }) // Präsentation und Statik unverändert
    const t = readFileSync(join(process.cwd(), 'components/cad/Scaffold3D.tsx'), 'utf8')
    expect(t).toContain('<LokaleUmgebung staerke={licht.umgebung} />')
    expect(t).toContain('licht.himmel')
  })
})
