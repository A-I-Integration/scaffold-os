import { describe, it, expect } from 'vitest'
import { GERUEST_SYSTEME, STANDARD_SYSTEM_ID, findeSystem } from '@/lib/calculations/geruest-systeme'

describe('Layher in den Auswahllisten (Aufmaß und CAD)', () => {
  it('Blitz und Allround stehen zur Auswahl', () => {
    const ids = GERUEST_SYSTEME.map((s) => s.id)
    expect(ids).toContain('layher-speedyscaf')
    expect(ids).toContain('layher-allround')
    expect(ids).toContain('layher-allround-alu')
  })
  it('die Vorbelegung (erster Eintrag) ist kein Layher-System', () => {
    expect(GERUEST_SYSTEME[0].hersteller).not.toBe('Layher')
    expect(findeSystem(STANDARD_SYSTEM_ID)).not.toBeNull()
  })
  it('alle Layher-Systeme stehen hinter den übrigen', () => {
    const erstes = GERUEST_SYSTEME.findIndex((s) => s.hersteller === 'Layher')
    expect(GERUEST_SYSTEME.slice(erstes).every((s) => s.hersteller === 'Layher')).toBe(true)
  })
  it('Blitz heißt in der Auswahl „Blitz Gerüst“ und hat 0,73 und 1,09 m Breite', () => {
    const s = findeSystem('layher-speedyscaf')!
    expect(s.systemName).toContain('Blitz')
    expect(s.rahmenBreitenM).toEqual([0.73, 1.09])
    expect(s.feldlangenM).toContain(3.07)
  })
  it('keine doppelten System-IDs', () => {
    expect(new Set(GERUEST_SYSTEME.map((s) => s.id)).size).toBe(GERUEST_SYSTEME.length)
  })
})

describe('Layher Blitz: Katalog und Systemdaten', () => {
  it('Feldlängen des Systems stehen als Beläge und Geländer in der Blitz-Preisliste', async () => {
    const { alleMjArtikel } = await import('@/lib/mj-katalog')
    const blitz = alleMjArtikel().filter((a) => a.liste === 'layher-blitz')
    const s = findeSystem('layher-speedyscaf')!
    for (const l of s.feldlangenM) {
      expect(blitz.some((a) => a.untertitel.startsWith('U-Stahlboden LW') && a.attribute['Länge (m)'] === l)).toBe(true)
      expect(blitz.some((a) => /^Geländer/.test(a.untertitel) && a.attribute['Länge (m)'] === l)).toBe(true)
    }
  })
  it('Stellrahmen 2,00 × 0,73 und 2,00 × 1,09 m stehen mit Preis und Gewicht im Katalog', async () => {
    const { alleMjArtikel } = await import('@/lib/mj-katalog')
    const f = (nr: string) => alleMjArtikel().find((a) => a.liste === 'layher-blitz' && a.nr === nr)!
    expect(f('1773.200').preis).toBe(88.8)
    expect(f('1773.200').attribute['Gewicht (kg)']).toBe(19.3)
    expect(f('1773.200').attribute['Breite (m)']).toBe(0.73)
    expect(f('1782.200').preis).toBe(111.8)
    expect(f('1782.200').attribute['Breite (m)']).toBe(1.09)
  })
})
