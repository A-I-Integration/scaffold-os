import { describe, it, expect } from 'vitest'
import { aufmassSchrittZiel } from '../aufmass-projekt-session'

describe('Wohin führt ein Aufmaß-Schritt?', () => {
  it('neues Aufmaß ohne Speicherung: Schritt-Seiten', () => {
    expect(aufmassSchrittZiel(3, null)).toBe('/aufmass/schritt3')
  })
  it('gespeichertes Gebäude: Schritt 2 = Cockpit, 3–5 = Bearbeitung im Cockpit, 1 und 6 eigene Seiten', () => {
    expect(aufmassSchrittZiel(1, 'p')).toBe('/aufmass/schritt1?id=p')
    expect(aufmassSchrittZiel(2, 'p')).toBe('/aufmass/cockpit/p')
    expect(aufmassSchrittZiel(4, 'p')).toBe('/aufmass/cockpit/p?bereich=4')
    expect(aufmassSchrittZiel(6, 'p')).toBe('/aufmass/schritt6?id=p')
  })
  it('Brücke bleibt auf den Schritt-Seiten', () => {
    expect(aufmassSchrittZiel(3, 'p', { bruecke: true })).toBe('/aufmass/schritt3?id=p')
  })
})
