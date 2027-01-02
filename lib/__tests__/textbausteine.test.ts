import { describe, it, expect } from 'vitest'
import { bereichOk, bereichSpalteFehlt, fuegeBausteinEin } from '../textbausteine'

describe('Textbausteine', () => {
  it('fügt in ein leeres Feld direkt ein, sonst in einer neuen Zeile', () => {
    expect(fuegeBausteinEin('', 'Gerüst aufgebaut.')).toBe('Gerüst aufgebaut.')
    expect(fuegeBausteinEin('Fassade gestellt.', 'Gerüst aufgebaut.')).toBe('Fassade gestellt.\nGerüst aufgebaut.')
    expect(fuegeBausteinEin('Fassade gestellt.\n\n', 'Gerüst aufgebaut.')).toBe('Fassade gestellt.\nGerüst aufgebaut.')
  })
  it('leerer Baustein ändert nichts, zu langer Text wird gekürzt', () => {
    expect(fuegeBausteinEin('Text', '   ')).toBe('Text')
    expect(fuegeBausteinEin('a'.repeat(3990), 'b'.repeat(50)).length).toBe(4000)
  })
  it('kennt nur die Bereiche Angebot und Bautagebuch', () => {
    expect(bereichOk('angebot')).toBe(true)
    expect(bereichOk('bautagebuch')).toBe(true)
    expect(bereichOk('lager')).toBe(false)
    expect(bereichOk(undefined)).toBe(false)
  })
  it('erkennt die fehlende Spalte (und verwechselt sie nicht mit anderen Fehlern)', () => {
    expect(bereichSpalteFehlt('column textbausteine.bereich does not exist')).toBe(true)
    expect(bereichSpalteFehlt("Could not find the 'bereich' column of 'textbausteine' in the schema cache")).toBe(true)
    expect(bereichSpalteFehlt('relation "public.textbausteine" does not exist')).toBe(false)
  })
})
