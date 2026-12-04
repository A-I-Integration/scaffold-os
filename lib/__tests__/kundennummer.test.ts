import { describe, it, expect } from 'vitest'
import { erkenneSchema, naechsteNummer, naechsteNummern, zerlege, kundennummerText, START_NUMMER } from '../kundennummer'

describe('Kundennummern', () => {
  it('beginnt ohne Bestand bei 10001', () => {
    expect(START_NUMMER).toBe(10001)
    expect(naechsteNummer([])).toBe('10001')
    expect(naechsteNummer([null, '', '  '])).toBe('10001')
    expect(erkenneSchema([]).abgelesen).toBe(false)
  })
  it('führt reine Zahlen fort', () => {
    expect(naechsteNummer(['10450', '10457', '10003'])).toBe('10458')
  })
  it('übernimmt Präfix und führende Nullen', () => {
    expect(naechsteNummer(['K-00123', 'K-00124', 'K-00099'])).toBe('K-00125')
    expect(naechsteNummer(['KD0042'])).toBe('KD0043')
  })
  it('lässt Ausreißer das Schema nicht bestimmen', () => {
    const s = erkenneSchema(['K-100', 'K-101', 'K-102', 'T-9999'])
    expect(s.praefix).toBe('K-')
    expect(s.hoechste).toBe(102)
    expect(naechsteNummer(['K-100', 'K-101', 'K-102', 'T-9999'])).toBe('K-103')
  })
  it('meldet nicht lesbare Nummern und rechnet mit den lesbaren weiter', () => {
    const s = erkenneSchema(['12', '13', 'abc', '14/2'])
    expect(s.nichtLesbar).toBe(2)
    expect(naechsteNummer(['12', '13', 'abc', '14/2'])).toBe('14')
  })
  it('vergibt mehrere Nummern lückenlos nacheinander', () => {
    expect(naechsteNummern(['K-009'], 3)).toEqual(['K-010', 'K-011', 'K-012'])
    expect(naechsteNummern([], 2)).toEqual(['10001', '10002'])
    expect(naechsteNummern(['5'], 0)).toEqual([])
  })
  it('zerlegt korrekt und zeigt Text', () => {
    expect(zerlege('K-0007')).toEqual({ praefix: 'K-', zahl: 7, stellen: 4 })
    expect(zerlege('abc')).toBeNull()
    expect(kundennummerText('10457')).toBe('Kd.-Nr. 10457')
    expect(kundennummerText(null)).toBe('')
  })
})
