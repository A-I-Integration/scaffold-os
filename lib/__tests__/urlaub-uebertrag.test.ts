import { describe, it, expect } from 'vitest'
import { pruefeUebertrag } from '../urlaub-uebertrag'

describe('pruefeUebertrag', () => {
  it('nimmt Komma, halbe Tage und eine Notiz', () => {
    expect(pruefeUebertrag({ jahr: '2027', tage: '7,5', notiz: ' Rest 2026 ' })).toEqual({ ok: true, jahr: 2027, tage: 7.5, notiz: 'Rest 2026' })
  })
  it('0 Tage ist erlaubt', () => {
    expect(pruefeUebertrag({ jahr: 2027, tage: 0 })).toMatchObject({ ok: true, tage: 0, notiz: null })
  })
  it('lehnt falsches Jahr, negative, zu große und Viertel-Tage ab', () => {
    expect(pruefeUebertrag({ jahr: 'abc', tage: 3 }).ok).toBe(false)
    expect(pruefeUebertrag({ jahr: 1999, tage: 3 }).ok).toBe(false)
    expect(pruefeUebertrag({ jahr: 2027, tage: -1 }).ok).toBe(false)
    expect(pruefeUebertrag({ jahr: 2027, tage: 91 }).ok).toBe(false)
    expect(pruefeUebertrag({ jahr: 2027, tage: 2.25 }).ok).toBe(false)
    expect(pruefeUebertrag({ jahr: 2027, tage: '' }).ok).toBe(false)
  })
})
