import { describe, it, expect } from 'vitest'
import { leseGutschrift, pruefeGutschrift, findeEinsatzZurGutschrift, plusTage } from '../rwe-gutschrift'
import type { PdfText } from '../rwe-anforderung'

// Lage der Textteile aus der echten RWE-Gutschrift 5107380861-S1 (nur die zum Lesen nötigen Teile, ohne Adress- und Bankblock)
const T = (str: string, x: number, y: number): PdfText => ({ str, x, y })
const S1: PdfText[] = [
  T('Gutschrift', 300.5, 711.6), T('09.12.2026', 385.5, 684.4), T('Datum:', 300.5, 685.8), T('Ihre Kundennr.:', 300.5, 664.3), T('3902314', 385.5, 662.8),
  T('5107380861-S1 / 09.12.2026', 385.5, 651.9), T('Belegnr / Budat.:', 300.5, 653.4),
  T('Pos.', 56.7, 427.2), T('Material', 110.6, 427.2), T('Bezeichnung', 286.3, 427.2), T('Nettowert in EUR', 433.7, 381.8),
  T('Abrechnung Werk:', 56.7, 355.4), T('1171,', 286.3, 355.4), T('Betrieb Bernkastel', 319.7, 355.4),
  T('00001', 56.7, 341.3), T('DHRONKRAFTWERK', 110.6, 341.3), T('2000595702', 286.3, 329.9),
  T('3000254050__P010660_0', 110.6, 318.6), T('23.11.2026 - 23.11.2026', 413.9, 318.6), T('L490017003-S1', 110.6, 307.2), T('/', 201.2, 307.2), T('00010', 206.1, 307.2),
  T('00001', 110.6, 295.9), T('LV-Mischstundensatz', 206.1, 295.9), T('-BW', 351.7, 295.9), T('3108451000', 110.6, 284.6), T('23.11.2026', 110.6, 273.2),
  T('1,5', 110.6, 261.9), T('STD', 206.1, 261.9), T('48,00', 300.8, 261.9), T('YN', 378, 261.9), T('72,00', 511.9, 261.9),
  T('00002', 110.6, 244.8), T('LV-Mischstds.-An/Abreis-P VI', 206.1, 244.8), T('-BW', 362.8, 244.8), T('3108451058', 110.6, 233.5), T('23.11.2026', 110.6, 222.2),
  T('1', 110.6, 210.8), T('ST', 206.1, 210.8), T('99,00', 300.8, 210.8), T('YN', 378, 210.8), T('99,00', 511.9, 210.8),
  T('171,00', 506.3, 191.9), T('Gesamtnettowert', 56.7, 160.8), T('171,00', 506.6, 159.8),
  T('Mehrwertsteuer', 56.7, 146), T('Steuerkennz.', 164.4, 146), T('Steuerbasis', 269.3, 146), T('Steuerbetrag', 476.9, 146),
  T('I DE Input VAT deduct.', 56.7, 134.7), T('Standard 19%', 56.7, 123.3), T('(', 164.4, 134.3), T('YN', 170.1, 133.7), T(')', 186.7, 134.3), T('171,00', 281.2, 133.7), T('32,49', 513.6, 133.7),
]
const S2: PdfText[] = [
  T('Belegnummer / Datum', 300.5, 705.8), T('5107380861-S1 / 09.12.2026', 300.5, 692.6), T('Endbetrag', 54, 667.4), T('203,49', 505.3, 667.4),
  T('Zahlungsbedingungen bezogen auf den 04.12.2026:', 54, 645.2), T('innerhalb von 14 Tagen 3 % Skonto', 54, 633),
]
// Einsatz zum Beleg: 1,5 Std. und 1 An-/Abfahrt zu den Rahmenpreisen
const EINSATZ = { ses_nr: '3000254050', zeilen: [
  { ises_nr: '3108451000', leistungsnr: '8451000', leistungstext: 'LV-Mischstundensatz -BW', menge: 1.5, einzelpreis: 48, wert: 72 },
  { ises_nr: '3108451058', leistungsnr: '8451058', leistungstext: 'LV-Mischstds.-An/Abreis-P VI -BW', menge: 1, einzelpreis: 99, wert: 99 },
] }

describe('RWE-Gutschrift lesen', () => {
  it('liest Kopf, Positionen, Summen und Skonto', () => {
    const g = leseGutschrift([S1, S2])
    expect(g).toMatchObject({
      erkannt: true, belegNr: '5107380861-S1', buchungsdatum: '2026-12-09', datum: '2026-12-09', referenz: '3000254050__P010660_0', sesNr: '3000254050', bestellung: '2000595702', weBeleg: 'L490017003-S1',
      werk: '1171', betrieb: 'Betrieb Bernkastel', kraftwerk: 'DHRONKRAFTWERK', zeitraumVon: '2026-11-23', zeitraumBis: '2026-11-23',
      nettowert: 171, steuersatz: 19, steuerbasis: 171, steuerbetrag: 32.49, endbetrag: 203.49, bezugsdatum: '2026-12-04', skontoTage: 14, skontoProzent: 3, skontoBis: '2026-12-18',
    })
    expect(g.positionen).toEqual([
      { pos: 1, text: 'LV-Mischstundensatz -BW', material: '3108451000', menge: 1.5, einheit: 'STD', einzelpreis: 48, wert: 72, leistungsdatum: '2026-11-23' },
      { pos: 2, text: 'LV-Mischstds.-An/Abreis-P VI -BW', material: '3108451058', menge: 1, einheit: 'ST', einzelpreis: 99, wert: 99, leistungsdatum: '2026-11-23' },
    ])
  })
  it('erkennt Fremdbelege nicht', () => {
    const g = leseGutschrift([[{ str: 'iSES', x: 480, y: 497 }]])
    expect(g.erkannt).toBe(false)
    expect(pruefeGutschrift(g)).toEqual(['Das ist keine RWE-Gutschrift. Es wurde nichts übernommen.'])
  })
  it('rechnet die Skontofrist über Monats- und Jahresgrenzen', () => {
    expect(plusTage('2026-12-04', 14)).toBe('2026-12-18'); expect(plusTage('2026-12-25', 14)).toBe('2027-01-08'); expect(plusTage('x', 1)).toBe('')
  })
})

describe('RWE-Gutschrift prüfen', () => {
  it('meldet nichts, wenn Gutschrift und Einsatz übereinstimmen', () => {
    expect(pruefeGutschrift(leseGutschrift([S1, S2]), EINSATZ)).toEqual([])
  })
  it('meldet andere SES-Nr., Mengen-, Preis- und Summenabweichung', () => {
    const g = leseGutschrift([S1, S2])
    const h = pruefeGutschrift(g, { ses_nr: '3000258909', zeilen: [{ ...EINSATZ.zeilen[0], menge: 24, wert: 1152 }, { ...EINSATZ.zeilen[1], einzelpreis: 90, wert: 90 }] }).join(' | ')
    expect(h).toMatch(/SES 3000254050, dieser Einsatz hat SES 3000258909/); expect(h).toMatch(/weicht vom Einsatz/); expect(h).toMatch(/Menge 1,5 in der Gutschrift, 24 im Einsatz/); expect(h).toMatch(/Preis 99,00 € in der Gutschrift, 90,00 € im Einsatz/)
  })
  it('meldet fehlende und überzählige Positionen', () => {
    const g = leseGutschrift([S1, S2])
    const h = pruefeGutschrift(g, { ses_nr: '3000254050', zeilen: [EINSATZ.zeilen[0], { ises_nr: '3108451999', leistungsnr: '999', leistungstext: 'Sonstiges', menge: 2, einzelpreis: 10, wert: 20 }] }).join(' | ')
    expect(h).toMatch(/Position 2 der Gutschrift .* steht nicht im Einsatz/); expect(h).toMatch(/„Sonstiges“ des Einsatzes fehlt in der Gutschrift/)
  })
  it('erkennt Rechenfehler im Beleg selbst', () => {
    const g = leseGutschrift([S1, S2]); g.steuerbetrag = 30; g.endbetrag = 210
    const h = pruefeGutschrift(g).join(' | ')
    expect(h).toMatch(/Steuerbetrag .* passt nicht zu 19 %/); expect(h).toMatch(/Netto plus Steuer ergibt 201,00 €/)
  })
})

describe('Einsatz zur Gutschrift finden', () => {
  it('nimmt nur einen eindeutigen Treffer über die SES-Nr.', () => {
    const g = leseGutschrift([S1, S2])
    expect(findeEinsatzZurGutschrift(g, [{ ses_nr: '3000258909' }, { ses_nr: '3000254050' }])).toEqual({ ses_nr: '3000254050' })
    expect(findeEinsatzZurGutschrift(g, [{ ses_nr: '3000254050' }, { ses_nr: ' 3000254050 ' }])).toBeNull()
    expect(findeEinsatzZurGutschrift(g, [{ ses_nr: '1' }])).toBeNull()
  })
})

import { skontoBetraege } from '../rwe-gutschrift'
describe('skontoBetraege', () => {
  it('rechnet Skonto vom Bruttobetrag und rundet auf Cent', () => {
    expect(skontoBetraege(1000, 3)).toEqual({ skonto: 30, zahlbetrag: 970 })
    expect(skontoBetraege(333.33, 3)).toEqual({ skonto: 10, zahlbetrag: 323.33 })
  })
  it('liefert nichts ohne gültigen Betrag oder Prozentsatz', () => {
    expect(skontoBetraege(null, 3)).toBeNull(); expect(skontoBetraege(100, null)).toBeNull(); expect(skontoBetraege(0, 3)).toBeNull(); expect(skontoBetraege(100, 0)).toBeNull(); expect(skontoBetraege(100, 150)).toBeNull()
  })
})
