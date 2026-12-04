import { describe, it, expect } from 'vitest'
import { abgabeStatus, abgabeText, faelligeAbgabeStufe, markiereAbgabe, pruefeAbgabe } from '../abgabetermine'

describe('Abgabetermine', () => {
  it('Status und Text', () => {
    expect(abgabeStatus('2026-12-30', '2026-12-04').status).toBe('offen')
    expect(abgabeStatus('2026-12-10', '2026-12-04')).toEqual({ status: 'bald', tage: 6 })
    expect(abgabeStatus('2026-12-04', '2026-12-04').status).toBe('heute')
    expect(abgabeStatus('2026-12-03', '2026-12-04').status).toBe('ueberschritten')
    expect(abgabeText(0, '12:00')).toBe('heute, 12:00 Uhr'); expect(abgabeText(1)).toBe('morgen'); expect(abgabeText(5)).toBe('in 5 Tagen'); expect(abgabeText(-2)).toBe('seit 2 Tagen überschritten')
  })
  it('Erinnerung nur bei offener Anfrage, jede Stufe einmal', () => {
    expect(faelligeAbgabeStufe('2026-12-30', '2026-12-04', true, null)).toBeNull()
    expect(faelligeAbgabeStufe('2026-12-16', '2026-12-04', true, null)).toBe(14)
    expect(faelligeAbgabeStufe('2026-12-16', '2026-12-04', true, { '14': 'x' })).toBeNull()
    expect(faelligeAbgabeStufe('2026-12-09', '2026-12-04', true, { '14': 'x' })).toBe(7)
    expect(faelligeAbgabeStufe('2026-12-06', '2026-12-04', true, null)).toBe(3)
    expect(faelligeAbgabeStufe('2026-12-04', '2026-12-04', true, { '14': 'x', '7': 'x', '3': 'x' })).toBe(0)
    expect(faelligeAbgabeStufe('2026-12-06', '2026-12-04', false, null)).toBeNull() // übernommen/abgelehnt
    expect(faelligeAbgabeStufe('2026-12-01', '2026-12-04', true, null)).toBeNull() // überschritten: keine Mail mehr
    expect(faelligeAbgabeStufe(null, '2026-12-04', true, null)).toBeNull()
  })
  it('Markieren deckt weiter entfernte Stufen ab', () => {
    expect(markiereAbgabe(null, 3, 'h')).toEqual({ '3': 'h', '7': 'h', '14': 'h' })
    expect(Object.keys(markiereAbgabe(null, 0, 'h')).length).toBe(4)
  })
  it('Eingabe', () => {
    expect(pruefeAbgabe({ abgabedatum: '2026-12-20', abgabe_uhrzeit: '12:00' })).toEqual({ ok: true, datum: '2026-12-20', uhrzeit: '12:00' })
    expect(pruefeAbgabe({ abgabedatum: '', abgabe_uhrzeit: '' })).toEqual({ ok: true, datum: null, uhrzeit: null })
    expect(pruefeAbgabe({ abgabedatum: 'morgen' }).ok).toBe(false)
    expect(pruefeAbgabe({ abgabedatum: '2026-12-20', abgabe_uhrzeit: '25:00' }).ok).toBe(false)
    expect(pruefeAbgabe({ abgabe_uhrzeit: '10:00' }).ok).toBe(false)
  })
})
