import { describe, it, expect } from 'vitest'
import { istTagesplan, tagesplanDarfPfad, tagesplanEntscheidung, tagesplanSortieren } from '../tagesplan'

describe('Tagesplan-Login', () => {
  it('wird nur am Flag erkannt', () => {
    expect(istTagesplan({ app_metadata: { tagesplan: true } })).toBe(true)
    expect(istTagesplan({ app_metadata: { tagesplan: 'true' } })).toBe(false)
    expect(istTagesplan({ app_metadata: {} })).toBe(false)
    expect(istTagesplan(null)).toBe(false)
  })
  it('darf nur den Plan sehen, alles andere ist gesperrt', () => {
    expect(tagesplanDarfPfad('/tagesplan')).toBe(true)
    expect(tagesplanDarfPfad('/api/tagesplan')).toBe(true)
    for (const p of ['/dashboard', '/disposition', '/api/disposition/einsaetze', '/api/projects', '/tagesplanx', '/tagesplan/../dashboard', '//x']) expect(tagesplanDarfPfad(p), p).toBe(false)
    expect(tagesplanEntscheidung('/api/kunden')).toBe('api-sperre')
    expect(tagesplanEntscheidung('/kunden')).toBe('umleiten')
    expect(tagesplanEntscheidung('/tagesplan')).toBe('erlaubt')
  })
  it('sortiert nach Startzeit, ohne Zeit zuletzt', () => {
    const r = tagesplanSortieren([
      { id: 'c', start_zeit: null, created_at: '1' }, { id: 'b', start_zeit: '10:00', created_at: '2' }, { id: 'a', start_zeit: '07:30', created_at: '3' },
    ])
    expect(r.map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })
})
