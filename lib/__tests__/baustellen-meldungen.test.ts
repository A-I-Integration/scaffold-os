import { describe, it, expect } from 'vitest'
import { meldungsText, istMeldungsArt, tonVon } from '../baustellen-meldungen'

describe('Baustellen-Meldungen', () => {
  it('Freimeldung mit Datum', () => expect(meldungsText('freigemeldet', '2026-12-03', '2026-12-10')).toBe('Gerüst freigemeldet am 03.12.2026 zum 10.12.2026.'))
  it('Freimeldung ohne Datum und nur mit einem Datum', () => {
    expect(meldungsText('freigemeldet')).toBe('Gerüst freigemeldet.')
    expect(meldungsText('freigemeldet', '2026-12-03')).toBe('Gerüst freigemeldet am 03.12.2026.')
  })
  it('Abbau: Arbeiten und Betreten verboten, mit Zusatz', () => {
    expect(meldungsText('abbau')).toBe('Gerüst befindet sich im Abbau. Arbeiten und Betreten verboten.')
    expect(meldungsText('abbau', null, null, 'Nordseite')).toContain('Nordseite')
  })
  it('Eigener Hinweis ist nur der Zusatz', () => expect(meldungsText('hinweis', null, null, ' Zufahrt gesperrt ')).toBe('Zufahrt gesperrt'))
  it('Arten und Farben', () => { expect(istMeldungsArt('abbau')).toBe(true); expect(istMeldungsArt('x')).toBe(false); expect(tonVon('abbau')).toBe('rot'); expect(tonVon('freigegeben')).toBe('gruen') })
})
