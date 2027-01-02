import { describe, it, expect } from 'vitest'
import { nachtStunden, normalisiereZuschlaege, pruefeZuschlaege, zuschlagSpalteFehlt, tagAnzeige, ZUSCHLAG_AUS } from '../zuschlaege'

const gut = { feiertag: { aktiv: true, prozent: 200, prozentSonntag: 75 }, sonntag: { aktiv: true, prozent: 50 }, nacht: { aktiv: true, prozent: 20, von: '20:00', bis: '05:00' }, mehrarbeit: { aktiv: true, prozent: 25, grenzeStunden: 39 }, lohnausgleich: { aktiv: true, tage: ['12-24', '01-01'] } }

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
  it('prüft Nacht und Mehrarbeit', () => {
    expect(pruefeZuschlaege({ ...gut, nacht: { ...gut.nacht, von: '25:00' } })).toMatch(/Nachtzuschlag/)
    expect(pruefeZuschlaege({ ...gut, nacht: { ...gut.nacht, von: '20:00', bis: '20:00' } })).toMatch(/Nachtzuschlag/)
    expect(pruefeZuschlaege({ ...gut, mehrarbeit: { aktiv: true, prozent: 25, grenzeStunden: 0 } })).toMatch(/Mehrarbeitszuschlag/)
    expect(pruefeZuschlaege({ ...gut, mehrarbeit: { aktiv: true, prozent: 25, grenzeStunden: null } })).toBeNull()
  })
  it('Nachtstunden: Fenster über Mitternacht, Schicht über Mitternacht, Fenster am Tag', () => {
    // Dezember = MEZ: 17:00Z = 18:00 Berlin
    expect(nachtStunden('2026-12-08T17:00:00Z', '2026-12-09T01:00:00Z', '20:00', '05:00')).toBe(6)
    expect(nachtStunden('2026-12-08T05:00:00Z', '2026-12-08T13:00:00Z', '20:00', '05:00')).toBe(0)        // 06:00–14:00
    expect(nachtStunden('2026-12-08T03:00:00Z', '2026-12-08T09:00:00Z', '20:00', '05:00')).toBe(1)        // 04:00–10:00 Berlin: nur 04–05 liegt in der Nacht
    expect(nachtStunden('2026-12-08T21:00:00Z', '2026-12-09T05:00:00Z', '22:00', '06:00')).toBe(8)        // 22:00–06:00 Berlin = ganzes Fenster
    expect(nachtStunden('2026-12-08T10:00:00Z', '2026-12-08T12:00:00Z', '11:00', '13:00')).toBe(2)        // Fenster am Tag, Schicht 11–13 Berlin
    expect(nachtStunden(null, '2026-12-09T01:00:00Z', '20:00', '05:00')).toBe(0)
  })
  it('erkennt die fehlende Spalte und formatiert Tage', () => {
    expect(zuschlagSpalteFehlt('column company_settings.zuschlaege does not exist')).toBe(true)
    expect(zuschlagSpalteFehlt("Could not find the 'zuschlaege' column of 'company_settings' in the schema cache")).toBe(true)
    expect(zuschlagSpalteFehlt('duplicate key')).toBe(false)
    expect(tagAnzeige('12-24')).toBe('24.12.')
  })
})
