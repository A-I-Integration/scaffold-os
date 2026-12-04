import { describe, it, expect } from 'vitest'
import { uebergangErlaubt, bereinigeName, warnungen, statusHinweis, istStatus } from '../geruest-abschnitte'

describe('Gerüstabschnitte', () => {
  it('Übergänge', () => {
    expect(uebergangErlaubt('in_aufbau', 'freigegeben')).toBe(true)
    expect(uebergangErlaubt('freigegeben', 'in_aufbau')).toBe(false)
    expect(uebergangErlaubt('abgebaut', 'freigegeben')).toBe(false)
    expect(uebergangErlaubt('im_abbau', 'abgebaut')).toBe(true)
    expect(uebergangErlaubt('in_umbau', 'freigegeben')).toBe(true) // nach Umbau erneut freigeben
  })
  it('Name der befähigten Person', () => {
    expect(bereinigeName('  Max   Muster ')).toBe('Max Muster')
    expect(bereinigeName('ab')).toBeNull()
    expect(bereinigeName(undefined)).toBeNull()
    expect(bereinigeName('x'.repeat(81))).toBeNull()
  })
  it('Warnungen: gesperrt und Ende erreicht', () => {
    const p = [{ id: 'p1', name: 'Ahaus', ende: '2026-11-30' }, { id: 'p2', name: 'Vreden', ende: '2027-01-10' }]
    const a = [
      { id: 'a1', project_id: 'p1', bezeichnung: 'Nord', status: 'freigegeben' as const },
      { id: 'a2', project_id: 'p1', bezeichnung: 'Süd', status: 'im_abbau' as const },
      { id: 'a3', project_id: 'p1', bezeichnung: 'West', status: 'abgebaut' as const },
      { id: 'a4', project_id: 'p2', bezeichnung: 'Ost', status: 'gesperrt' as const },
    ]
    const w = warnungen(a, p, '2026-12-04')
    expect(w.map((x) => `${x.abschnitt}:${x.art}`).sort()).toEqual(['Nord:ende_erreicht', 'Ost:gesperrt'])
  })
  it('Hinweistexte und Status', () => { expect(statusHinweis('im_abbau')).toContain('Arbeiten und Betreten verboten'); expect(istStatus('gesperrt')).toBe(true); expect(istStatus('x')).toBe(false) })
})
