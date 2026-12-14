import { describe, it, expect } from 'vitest'
import { findeDoppelte, strasseSchluessel } from '@/lib/projekt-doppelt'

const P = (id: string, name: string, adresse: string) => ({ id, name, adresse })

describe('Doppelte Projekte erkennen', () => {
  it('Straße mit Hausnummer wird vereinheitlicht (Str., Straße, Leerzeichen, PLZ/Ort ignoriert)', () => {
    const a = strasseSchluessel('Hauptstr. 5, 54340 Longuich')
    expect(a).toBe(strasseSchluessel('Hauptstraße 5'))
    expect(a).toBe(strasseSchluessel('hauptstrasse 5, Trier'))
    expect(a).toBe(strasseSchluessel('Hauptstr.5'))
  })
  it('ohne Hausnummer kein Schlüssel (zu unscharf)', () => {
    expect(strasseSchluessel('Hauptstraße, Trier')).toBe('')
    expect(strasseSchluessel('')).toBe('')
  })
  it('gleiche Adresse und gleicher Kunde → gleicher-kunde, andere Firma → anderer-kunde', () => {
    const l = [P('1', 'Müller Bau GmbH', 'Hauptstraße 5, Trier'), P('2', 'Schmidt Dach', 'Hauptstr. 5, 54290 Trier'), P('3', 'Müller Bau GmbH', 'Nebenweg 9, Trier')]
    const t = findeDoppelte({ name: 'Müller Bau', adresse: 'Hauptstrasse 5' }, l)
    expect(t.map((x) => [x.projekt.id, x.art])).toEqual([['1', 'gleicher-kunde'], ['2', 'anderer-kunde']])
  })
  it('anderes Haus derselben Straße und das eigene Projekt zählen nicht', () => {
    const l = [P('1', 'X', 'Hauptstraße 7'), P('2', 'X', 'Hauptstraße 5')]
    expect(findeDoppelte({ name: 'X', adresse: 'Hauptstraße 5' }, l, '2')).toEqual([])
  })
})
