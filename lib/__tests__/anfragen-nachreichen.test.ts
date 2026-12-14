import { describe, it, expect } from 'vitest'
import { haengeNachtrag, nachreichParameter, teileMitLinks } from '../anfragen'

describe('Nachreichen', () => {
  it('hängt die Ergänzung mit Datum an und lässt die bisherige Beschreibung stehen', () => {
    expect(haengeNachtrag('Gerüst für Dach', 'Plan folgt als PDF', '14.12.2026')).toBe('Gerüst für Dach\n\n— Ergänzung vom 14.12.2026 —\nPlan folgt als PDF')
    expect(haengeNachtrag(null, 'Nur Ergänzung', '14.12.2026')).toBe('— Ergänzung vom 14.12.2026 —\nNur Ergänzung')
    expect(haengeNachtrag('Alt', '   ', '14.12.2026')).toBe('Alt')
  })
  it('liest den Nachreich-Parameter streng', () => {
    const id = '123e4567-e89b-12d3-a456-426614174000', code = 'a'.repeat(32)
    expect(nachreichParameter(`${id}.${code}`)).toEqual({ id, code })
    expect(nachreichParameter(`${id}.zzz`)).toBeNull()
    expect(nachreichParameter(`x.${code}`)).toBeNull()
    expect(nachreichParameter(null)).toBeNull()
  })
})

describe('Links im Text', () => {
  it('erkennt Links, trennt Satzzeichen ab und lässt andere Schemata als Text', () => {
    expect(teileMitLinks('Plan: https://s.airteam.cloud/rwpqubup.\nDanke')).toEqual([{ text: 'Plan: ' }, { url: 'https://s.airteam.cloud/rwpqubup' }, { text: '.\nDanke' }])
    expect(teileMitLinks('javascript:alert(1) und ftp://x.de')).toEqual([{ text: 'javascript:alert(1) und ftp://x.de' }])
    expect(teileMitLinks('ohne Link')).toEqual([{ text: 'ohne Link' }])
    expect(teileMitLinks('')).toEqual([])
  })
})
