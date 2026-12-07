import { describe, it, expect } from 'vitest'
import { leseOffeneGruppen, setzeGruppe, STANDARD_OFFEN, EIGENSCHAFTEN_GRUPPEN, GRUPPEN_TITEL } from '../eigenschaften-gruppen'

describe('Gruppen der Bauteil-Eigenschaften', () => {
  it('ohne gespeicherte Wahl ist nur „Verschieben und Drehen“ offen', () => {
    expect(leseOffeneGruppen(null)).toEqual(['griff'])
    expect(leseOffeneGruppen(undefined)).toEqual(STANDARD_OFFEN)
  })
  it('gespeicherte Wahl gilt, auch „alles zu“; Unbekanntes fällt weg, Reihenfolge wie in der Leiste', () => {
    expect(leseOffeneGruppen('[]')).toEqual([])
    expect(leseOffeneGruppen('["feld","unbekannt",5,"position","feld"]')).toEqual(['position', 'feld'])
  })
  it('Unlesbares führt zum Standard, nie zu einem Fehler', () => {
    for (const roh of ['', '{', '"griff"', '{"griff":true}', 'null']) expect(leseOffeneGruppen(roh)).toEqual(['griff'])
  })
  it('auf- und zuklappen ändert nur die eine Gruppe', () => {
    expect(setzeGruppe(['griff'], 'masse', true)).toEqual(['griff', 'masse'])
    expect(setzeGruppe(['griff', 'masse'], 'griff', false)).toEqual(['masse'])
    expect(setzeGruppe(['masse'], 'masse', true)).toEqual(['masse'])
    expect(setzeGruppe([], 'lage', false)).toEqual([])
  })
  it('jede Gruppe hat einen Titel', () => {
    for (const g of EIGENSCHAFTEN_GRUPPEN) expect(GRUPPEN_TITEL[g]).toBeTruthy()
  })
})
