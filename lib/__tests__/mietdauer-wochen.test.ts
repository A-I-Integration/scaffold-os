import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { mietendeAusWochen, mietTage } from '../materialvermietung'

describe('Mietende aus Wochen', () => {
  it('1 Woche = 7 Miettage (Beginn und Ende zählen mit)', () => {
    expect(mietendeAusWochen('2026-12-21', 1)).toBe('2026-12-27')
    expect(mietTage('2026-12-21', mietendeAusWochen('2026-12-21', 1))).toBe(7)
  })
  it('12 Wochen = 84 Miettage, auch über den Jahreswechsel', () => {
    const e = mietendeAusWochen('2026-12-21', 12)
    expect(e).toBe('2027-03-14')
    expect(mietTage('2026-12-21', e)).toBe(84)
  })
  it('ungültige Eingaben ergeben kein Mietende', () => {
    expect(mietendeAusWochen('', 4)).toBeNull()
    expect(mietendeAusWochen('2026-12-21', 0)).toBeNull()
    expect(mietendeAusWochen('2026-12-21', 2.5)).toBeNull()
    expect(mietendeAusWochen('2026-12-21', 9999)).toBeNull()
  })
  it('Feld ist in der Vermietungs-Maske und setzt das Mietende', () => {
    const q = readFileSync(join(process.cwd(), 'components/kunden/MaterialvermietungTab.tsx'), 'utf8')
    expect(q).toContain('data-testid="vermietung-wochen"')
    expect(q).toContain('mietendeAusWochen(b, w)')
  })
})
