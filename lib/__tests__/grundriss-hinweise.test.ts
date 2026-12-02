import { describe, it, expect } from 'vitest'
import { bereinigeHinweise, pruefeUndFiltere } from '../grundriss-parsing'

describe('bereinigeHinweise', () => {
  it('entfernt Verneinungen und erfundene Geschossnutzung, behält Belegbares', () => {
    const r = bereinigeHinweise('Gerüst für Satteldach mit Traufhöhe 6,50 m.,Keine Erker, Balkone oder Gauben vorhanden.,Im Obergeschoss Wohn- und Nutzräume.,Garage im Erdgeschoss')
    expect(r.text).toBe('Gerüst für Satteldach mit Traufhöhe 6,50 m\nGarage im Erdgeschoss')
    expect(r.verworfen).toHaveLength(2)
  })
  it('trennt Kommalisten ohne Leerzeichen und prüft jeden Eintrag einzeln', () => {
    const r = bereinigeHinweise('Garage im Erdgeschoss eingezeichnet,Keine Gauben vorhanden,Satteldach 9,20 m')
    expect(r.text).toBe('Garage im Erdgeschoss eingezeichnet\nSatteldach 9,20 m')
    expect(r.verworfen).toEqual(['Keine Gauben vorhanden'])
  })
  it('leerer Text bleibt leer', () => {
    expect(bereinigeHinweise('').text).toBe('')
  })
})

describe('Hinweise als Liste', () => {
  it('fügt eine Liste zu Zeilen zusammen und prüft jeden Eintrag', () => {
    const s: Record<string, any> = { hinweise: ['Garage im Erdgeschoss', 'Keine Gauben vorhanden'] }
    const v = pruefeUndFiltere(s, '')
    expect(s.hinweise).toBe('Garage im Erdgeschoss')
    expect(v.some((t) => t.includes('Keine Gauben'))).toBe(true)
  })
})

describe('Höhenschätzung', () => {
  it('bietet keine Schätzung unterhalb der Traufhöhe an', () => {
    const s: Record<string, any> = { hoehe: null, traufhoehe: 6.5, geschosse: 2, belege: { traufhoehe: 'Traufhöhe 6,50 m' } }
    pruefeUndFiltere(s, '')
    expect(s.hoehe_geschaetzt).toBeUndefined()
  })
  it('schätzt weiter, wenn keine Traufhöhe bekannt ist', () => {
    const s: Record<string, any> = { hoehe: null, traufhoehe: null, geschosse: 2 }
    pruefeUndFiltere(s, '')
    expect(s.hoehe_geschaetzt).toBe(6)
  })
})
