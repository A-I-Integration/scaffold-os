import { describe, it, expect } from 'vitest'
import { standzeitTage, standzeitWochen, setzeTermine, mietVorschau } from '@/lib/aufmass-standzeit'

describe('Standzeit aus Aufbau- und Abbautermin', () => {
  it('beide Tage zählen, angefangene Wochen zählen ganz', () => {
    expect(standzeitTage('2027-01-11', '2027-01-11')).toBe(1)
    expect(standzeitTage('2027-01-11', '2027-01-17')).toBe(7)
    expect(standzeitWochen('2027-01-11', '2027-01-17')).toBe(1)
    expect(standzeitWochen('2027-01-11', '2027-01-18')).toBe(2)
    expect(standzeitWochen('2027-01-11', '2027-03-21')).toBe(10)
    expect(standzeitWochen('2027-03-22', '2027-04-04')).toBe(2) // über die Zeitumstellung hinweg
  })
  it('fehlende, ungültige oder verdrehte Termine ergeben keine Standzeit', () => {
    expect(standzeitWochen('', '2027-01-18')).toBeNull()
    expect(standzeitWochen('2027-01-11', undefined)).toBeNull()
    expect(standzeitWochen('11.01.2027', '2027-01-18')).toBeNull()
    expect(standzeitWochen('2027-02-30', '2027-03-18')).toBeNull()
    expect(standzeitWochen('2027-01-18', '2027-01-11')).toBeNull()
  })
  it('Termine speichern: übrige Angaben aus Schritt 5 bleiben', () => {
    expect(setzeTermine({ anker: '12', liefertermin: '' }, { aufbau: '2027-01-11', abbau: '2027-03-21' })).toEqual({ step5: { anker: '12', liefertermin: '2027-01-11', abholtermin: '2027-03-21' } })
    expect(setzeTermine(null, { aufbau: '2027-01-11', abbau: '' })).toEqual({ step5: { liefertermin: '2027-01-11', abholtermin: '' } })
    expect(setzeTermine({}, { aufbau: '2027-01-11', abbau: '2027-01-10' })).toEqual({ fehler: 'Der Abbau liegt vor dem Aufbau.' })
    expect(setzeTermine({}, { aufbau: 'morgen', abbau: '' })).toEqual({ fehler: 'Der Aufbautermin ist kein gültiges Datum.' })
  })
})

describe('Miete für die Standzeit', () => {
  const regel = { aktiv: true, wochen: '', preisProWoche: '', inklWochen: '4', satz: '180', basis: 'woche' as const }
  it('10 Wochen Standzeit, 4 enthalten, 180 € je Woche → 6 Mietwochen = 1.080 €', () => {
    expect(mietVorschau(regel, 10, 0)).toMatchObject({ mietwochen: 6, preisProWoche: 180, betrag: 1080, offen: '' })
  })
  it('Standzeit innerhalb der enthaltenen Wochen kostet keine Miete', () => {
    expect(mietVorschau(regel, 3, 0)).toMatchObject({ mietwochen: 0, betrag: 0 })
  })
  it('Satz je m² und Woche rechnet mit der Gerüstfläche; ohne Fläche bleibt der Betrag offen', () => {
    const m2 = { ...regel, satz: '0,12', basis: 'm2woche' as const }
    expect(mietVorschau(m2, 10, 258)).toMatchObject({ mietwochen: 6, preisProWoche: 30.96, betrag: 185.76 })
    expect(mietVorschau(m2, 10, 0)).toMatchObject({ mietwochen: 6, preisProWoche: null, betrag: null })
    expect(mietVorschau(m2, 10, 0).offen).toContain('Gerüstfläche')
  })
  it('ohne Regel, mit ausgeschalteter Regel oder ohne Termine wird nichts gerechnet', () => {
    expect(mietVorschau(undefined, 10, 100).bedingung).toBeNull()
    expect(mietVorschau({ ...regel, aktiv: false }, 10, 100).betrag).toBeNull()
    expect(mietVorschau(regel, null, 100)).toMatchObject({ mietwochen: null, betrag: null, preisProWoche: 180 })
    expect(mietVorschau(regel, null, 100).offen).toContain('Abbautermin')
  })
})
