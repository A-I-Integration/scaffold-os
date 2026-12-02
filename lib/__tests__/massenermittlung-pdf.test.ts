import { describe, expect, it } from 'vitest'
import { erzeugeMassenermittlungPdf, massenermittlungPdfZeilen } from '../massenermittlung-pdf'
import { LEERER_KOPF, leereZeile, type Massenermittlung } from '../massenermittlung'

const me: Massenermittlung = {
  kopf: { ...LEERER_KOPF, grundvorhaltungWochen: 0, mieteEndeVorlaeufig: '2026-07-31' },
  zeilen: [
    leereZeile('TK', { bauteil: 'Haus A' }),
    leereZeile('POS', { text: 'Nordseite', laenge: 36.5, hoehe: 8.23, aufbau: '2025-10-17' }),
    leereZeile('POS', { text: 'Ostseite', laenge: 10, hoehe: 5 }),
  ],
}

describe('Massenermittlung PDF', () => {
  it('übernimmt Masse, Wochen und Mietmassen aus der Logik', () => {
    const z = massenermittlungPdfZeilen(me)
    expect(z).toHaveLength(4)
    expect(z[0][1]).toBe('Haus A')
    expect(z[1][8]).toBe('300,40')
    expect(z[1][10]).toBe('17.10.2025')
    expect(z[1][13]).toBe('42')
    expect(z[1][14]).toBe('12.616,80')
    expect(z[3][1]).toBe('Teilsumme Haus A')
    expect(z[3][8]).toBe('350,40')
  })
  it('erzeugt ein Querformat-PDF', () => {
    const doc = erzeugeMassenermittlungPdf({ me, projekt: 'Test' })
    expect(doc.internal.pageSize.getWidth()).toBeGreaterThan(doc.internal.pageSize.getHeight())
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1)
  })
})
