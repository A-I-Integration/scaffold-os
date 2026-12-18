import { describe, it, expect } from 'vitest'
import { antwortAuf, antwortStandAusData, antwortStandErhoehen, betreffKern } from '@/lib/anfrage-antworten'

const gesendet = [{ projektId: 'p1', an: 'Info@Firma.de', betreff: 'Anfrage Genehmigung: Trier, Bleischmelz 12', gesendetAm: '2026-12-18T10:00:00Z' }]

describe('betreffKern', () => {
  it('entfernt Antwort-Präfixe auch mehrfach', () => { expect(betreffKern('AW: RE:  Anfrage   Genehmigung')).toBe('anfrage genehmigung') })
  it('behandelt leere Werte', () => { expect(betreffKern(null)).toBe('') })
})

describe('antwortAuf', () => {
  it('erkennt die Antwort (Absender und Betreff passen, nach dem Versand)', () => {
    const r = antwortAuf({ id: 'm1', vonAdresse: 'info@firma.de', betreff: 'AW: Anfrage Genehmigung: Trier, Bleischmelz 12', datum: '2026-12-18T12:00:00Z' }, gesendet)
    expect(r?.projektId).toBe('p1')
  })
  it('lehnt anderen Absender ab', () => {
    expect(antwortAuf({ id: 'm1', vonAdresse: 'andere@firma.de', betreff: 'AW: Anfrage Genehmigung: Trier, Bleischmelz 12', datum: '2026-12-18T12:00:00Z' }, gesendet)).toBeNull()
  })
  it('lehnt anderen Betreff ab', () => {
    expect(antwortAuf({ id: 'm1', vonAdresse: 'info@firma.de', betreff: 'Rechnung', datum: '2026-12-18T12:00:00Z' }, gesendet)).toBeNull()
  })
  it('lehnt Mails vor dem Versand ab', () => {
    expect(antwortAuf({ id: 'm1', vonAdresse: 'info@firma.de', betreff: 'AW: Anfrage Genehmigung: Trier, Bleischmelz 12', datum: '2026-12-18T09:00:00Z' }, gesendet)).toBeNull()
  })
  it('lehnt Mails ohne Datum ab', () => {
    expect(antwortAuf({ id: 'm1', vonAdresse: 'info@firma.de', betreff: 'AW: Anfrage Genehmigung: Trier, Bleischmelz 12', datum: null }, gesendet)).toBeNull()
  })
})

describe('antwortStand', () => {
  it('liest nichts, wenn nichts neu ist', () => {
    expect(antwortStandAusData({})).toBeNull()
    expect(antwortStandAusData({ anfrageAntwort: { neu: 0 } })).toBeNull()
  })
  it('zählt hoch', () => {
    const a = antwortStandErhoehen(null, { von: 'Firma', betreff: 'AW: x', am: '2026-12-18T12:00:00Z' }, 1)
    const b = antwortStandErhoehen(a, { von: 'Firma', betreff: 'AW: y', am: '2026-12-18T13:00:00Z' }, 1)
    expect(b.neu).toBe(2)
    expect(antwortStandAusData({ anfrageAntwort: b })?.neu).toBe(2)
  })
})
