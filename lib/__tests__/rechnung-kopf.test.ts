import { describe, expect, it } from 'vitest'
import { aufmassBezugZu, kopfBezugTeile, leistungszeitraumTeil, zahlungsAufstellung } from '@/lib/rechnung-kopf'

describe('Kopf-Bezug', () => {
  it('druckt nur vorhandene Angaben', () => {
    expect(kopfBezugTeile({})).toEqual([])
    expect(kopfBezugTeile({ projekt_name: ' Neubau Nord ', bestellnummer: '  ', aufmass_bezug: 'ZA-02, Stichtag 30.11.2026' }))
      .toEqual(['Projekt: Neubau Nord', 'Aufmaß: ZA-02, Stichtag 30.11.2026'])
  })
  it('Aufmaß-Bezug nur bei verknüpfter Rechnung', () => {
    const l = [{ nr: 1, stichtag: '2026-10-31', rechnungId: 'a' }, { nr: 2, stichtag: '2026-11-30', rechnungId: 'b' }]
    expect(aufmassBezugZu('b', l)).toBe('ZA-02, Stichtag 30.11.2026')
    expect(aufmassBezugZu('x', l)).toBeNull()
  })
})

describe('Zahlungsaufstellung', () => {
  it('ohne Zahlung keine Aufstellung', () => {
    expect(zahlungsAufstellung({ gross_amount: 1000, paid_amount: 0 })).toBeNull()
    expect(zahlungsAufstellung({ gross_amount: 1000 })).toBeNull()
  })
  it('Teilzahlung: offen = Brutto minus gezahlt', () => {
    expect(zahlungsAufstellung({ gross_amount: '1190.00', paid_amount: 500 })).toEqual({ brutto: 1190, gezahlt: 500, offen: 690 })
  })
  it('zentral berechneter offener Betrag (mit Gutschrift) hat Vorrang, nie unter 0', () => {
    expect(zahlungsAufstellung({ gross_amount: 1000, paid_amount: 300, offen_zentral: 450 })?.offen).toBe(450)
    expect(zahlungsAufstellung({ gross_amount: 1000, paid_amount: 1200 })?.offen).toBe(0)
  })
  it('Gutschrift und Storno bekommen keine Aufstellung', () => {
    expect(zahlungsAufstellung({ gross_amount: -100, paid_amount: 50, invoice_type: 'gutschrift' })).toBeNull()
    expect(zahlungsAufstellung({ gross_amount: 100, paid_amount: 50, status: 'storniert' })).toBeNull()
  })
})

describe('Leistungszeitraum', () => {
  it('Beginn und Ende vorhanden: Zeitraum', () => {
    expect(leistungszeitraumTeil({ leistung_von: '2026-10-01', leistungsdatum: '2026-11-30' })?.text).toBe('Leistungszeitraum: 01.10.2026 – 30.11.2026')
  })
  it('ohne Ende, ohne Beginn, gleicher Tag oder Beginn nach dem Ende: kein Zeitraum (es bleibt beim Leistungsdatum)', () => {
    expect(leistungszeitraumTeil({ leistung_von: '2026-10-01', leistungsdatum: null })).toBeNull()
    expect(leistungszeitraumTeil({ leistung_von: null, leistungsdatum: '2026-11-30' })).toBeNull()
    expect(leistungszeitraumTeil({ leistung_von: '2026-11-30', leistungsdatum: '2026-11-30' })).toBeNull()
    expect(leistungszeitraumTeil({ leistung_von: '2026-12-01', leistungsdatum: '2026-11-30' })).toBeNull()
    expect(leistungszeitraumTeil({ leistung_von: 'gestern', leistungsdatum: '2026-11-30' })).toBeNull()
  })
})
