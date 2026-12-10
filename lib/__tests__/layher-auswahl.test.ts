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
