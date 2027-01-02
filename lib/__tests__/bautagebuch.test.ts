import { describe, it, expect } from 'vitest'
import { datumOk, normWetter, normTemperatur, normAnwesende, normText, hatInhalt, leer, kurztext, deDatum, wochentag, fehlendeWerktage, MAX_ANWESENDE, MAX_TEXT } from '@/lib/bautagebuch'

describe('Bautagebuch: Eingaben prüfen', () => {
  it('datumOk nimmt nur echte Tage', () => {
    expect(datumOk('2027-01-02')).toBe('2027-01-02')
    for (const x of ['2027-02-30', '2027-13-01', '02.01.2027', '', null, undefined, 20270102]) expect(datumOk(x)).toBeNull()
  })
  it('normWetter nur aus der Liste', () => {
    expect(normWetter('Regen')).toBe('Regen')
    expect(normWetter(' sonnig ')).toBe('sonnig')
    expect(normWetter('Hagel')).toBeNull()
    expect(normWetter(5)).toBeNull()
  })
  it('normTemperatur: Komma, Grenzen, Rundung', () => {
    expect(normTemperatur('7,5')).toBe(7.5)
    expect(normTemperatur(' -3 ')).toBe(-3)
    expect(normTemperatur(12.345)).toBe(12.3)
    expect(normTemperatur(0)).toBe(0)
    for (const x of ['', null, undefined, 'abc', '61', '-61', '7°C']) expect(normTemperatur(x)).toBeNull()
  })
  it('normAnwesende: trimmen, Doppelte und Leere raus, Obergrenze', () => {
    expect(normAnwesende(['  Max   Muster ', 'max muster', '', 5, 'Eva'])).toEqual(['Max Muster', 'Eva'])
    expect(normAnwesende('Max')).toEqual([])
    expect(normAnwesende(Array.from({ length: 60 }, (_, i) => `Name ${i}`))).toHaveLength(MAX_ANWESENDE)
    expect(normAnwesende(['x'.repeat(100)])[0]).toHaveLength(60)
  })
  it('normText kürzt und trimmt', () => {
    expect(normText('  hallo ')).toBe('hallo')
    expect(normText('a'.repeat(MAX_TEXT + 50))).toHaveLength(MAX_TEXT)
    expect(normText(null)).toBe('')
  })
  it('hatInhalt: Datum allein ist kein Eintrag', () => {
    expect(hatInhalt(leer('2027-01-02'))).toBe(false)
    expect(hatInhalt({ ...leer('2027-01-02'), temperatur: 0 })).toBe(true)
    expect(hatInhalt({ ...leer('2027-01-02'), wetter: 'Frost' })).toBe(true)
    expect(hatInhalt({ ...leer('2027-01-02'), anwesende: ['Eva'] })).toBe(true)
    expect(hatInhalt({ ...leer('2027-01-02'), behinderungen: 'Regen' })).toBe(true)
  })
})

describe('Bautagebuch: Anzeige', () => {
  it('kurztext nimmt die erste nicht leere Zeile und kürzt', () => {
    expect(kurztext({ taetigkeiten: '\n  \nStellung aufgebaut\nzweite Zeile' })).toBe('Stellung aufgebaut')
    expect(kurztext({ taetigkeiten: 'x'.repeat(200) })).toHaveLength(90)
    expect(kurztext({ taetigkeiten: null })).toBe('')
  })
  it('deDatum und wochentag', () => {
    expect(deDatum('2027-01-02')).toBe('02.01.2027')
    expect(deDatum('')).toBe('–')
    expect(wochentag('2027-01-02')).toBe('Sa')
    expect(wochentag('2027-01-04')).toBe('Mo')
    expect(wochentag('kaputt')).toBe('')
  })
})

describe('Bautagebuch: fehlende Werktage', () => {
  it('findet Lücken zwischen den Einträgen, ohne Wochenende', () => {
    // Mo 2026-12-28, Mi 2026-12-30 eingetragen → Di 29. fehlt
    expect(fehlendeWerktage(['2026-12-28', '2026-12-30'])).toEqual(['2026-12-29'])
  })
  it('Wochenende zählt nicht', () => {
    expect(fehlendeWerktage(['2026-12-25', '2026-12-28'])).toEqual([])
  })
  it('bis-Datum verlängert den Zeitraum bis heute, aber nur nach vorn', () => {
    expect(fehlendeWerktage(['2026-12-31'], '2027-01-05')).toEqual(['2027-01-01', '2027-01-04', '2027-01-05'])
    expect(fehlendeWerktage(['2026-12-31'], '2026-12-01')).toEqual([])
  })
  it('leer, Doppelte und ungültige Daten', () => {
    expect(fehlendeWerktage([])).toEqual([])
    expect(fehlendeWerktage(['x', '2026-12-28', '2026-12-28'])).toEqual([])
  })
})
