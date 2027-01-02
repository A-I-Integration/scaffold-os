import { describe, it, expect } from 'vitest'
import { normalisiereZuschlaege, pruefeZuschlaege, zuschlagSpalteFehlt, tagAnzeige, ZUSCHLAG_AUS } from '../zuschlaege'

const gut = { feiertag: { aktiv: true, prozent: 200, prozentSonntag: 75 }, sonntag: { aktiv: true, prozent: 50 }, lohnausgleich: { aktiv: true, tage: ['12-24', '01-01'] } }

describe('Zuschläge je Betrieb', () => {
  it('Standard ist alles aus', () => {
    expect(normalisiereZuschlaege(null)).toEqual(ZUSCHLAG_AUS)
    expect(normalisiereZuschlaege('kaputt')).toEqual(ZUSCHLAG_AUS)
  })
  it('prüft streng beim Speichern', () => {
    expect(pruefeZuschlaege(gut)).toBeNull()
    expect(pruefeZuschlaege(null)).not.toBeNull()
    expect(pruefeZuschlaege({ ...gut, feiertag: { ...gut.feiertag, prozent: -1 } })).toMatch(/Feiertagszuschlag/)
    expect(pruefeZuschlaege({ ...gut, feiertag: { ...gut.feiertag, prozent: 501 } })).toMatch(/Feiertagszuschlag/)
    expect(pruefeZuschlaege({ ...gut, sonntag: { aktiv: true, prozent: 'x' } })).toMatch(/Sonntagszuschlag/)
    expect(pruefeZuschlaege({ ...gut, lohnausgleich: { aktiv: true, tage: ['31-12'] } })).toMatch(/Lohnausgleich/)
    expect(pruefeZuschlaege({ ...gut, lohnausgleich: { aktiv: true, tage: ['02-30'] } })).toMatch(/Lohnausgleich/)
    expect(pruefeZuschlaege({ ...gut, lohnausgleich: { aktiv: true, tage: ['02-29'] } })).toBeNull()
  })
  it('liest tolerant: sortiert, entfernt Doppelte und kaputte Tage', () => {
    const z = normalisiereZuschlaege({ ...gut, lohnausgleich: { aktiv: true, tage: ['12-25', '12-24', '12-24', 'x', '13-01'] } })
    expect(z.lohnausgleich.tage).toEqual(['12-24', '12-25'])
    expect(normalisiereZuschlaege({ feiertag: { aktiv: true, prozent: 'abc' } }).feiertag).toEqual({ aktiv: true, prozent: 0, prozentSonntag: 0 })
  })
  it('erkennt die fehlende Spalte und formatiert Tage', () => {
    expect(zuschlagSpalteFehlt('column company_settings.zuschlaege does not exist')).toBe(true)
    expect(zuschlagSpalteFehlt("Could not find the 'zuschlaege' column of 'company_settings' in the schema cache")).toBe(true)
    expect(zuschlagSpalteFehlt('duplicate key')).toBe(false)
    expect(tagAnzeige('12-24')).toBe('24.12.')
  })
})
