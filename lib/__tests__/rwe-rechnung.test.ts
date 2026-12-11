import { describe, it, expect } from 'vitest'
import { rechnungsEntwurf, bruttoVorschau } from '../rwe-rechnung'
import { bereinigeEntwurf } from '../rechnung-entwurf'
import { erfassungsZeilen } from '../rwe'

const zeilen = erfassungsZeilen([
  { leistungsnr: '8451000', ises_nr: '3108451000', leistungstext: 'LV-Mischstundensatz -BW', einheit: 'STD', einzelpreis: 48, art: 'stunden', menge_manuell: 24 },
  { leistungsnr: '8451058', ises_nr: '3108451058', leistungstext: 'LV-Mischstds.-An/Abreis-P VI -BW', einheit: 'ST', einzelpreis: 99, art: 'anfahrt', menge_manuell: 3 },
  { leistungsnr: '1', leistungstext: 'Ohne Menge', einheit: 'ST', einzelpreis: 5, art: 'sonstige', menge_manuell: 0 },
], [])
const KUNDE = { id: '11111111-1111-4111-8111-111111111111', name: 'RWE Generation SE', street: 'RWE Platz 3', zip: '45141', city: 'Essen' }
const E = { ses_nr: '3000258909', bestellposition: 'L490017003', werk: '1171/Betrieb Bernkastel', kontierung: '20114783', zeitraum_von: '2026-12-02', zeitraum_bis: '2026-12-08' }

describe('RWE-Rechnungsentwurf', () => {
  const d = rechnungsEntwurf(E, zeilen, KUNDE, '22222222-2222-4222-8222-222222222222', (nr) => (nr === '8451000' ? 'stunden' : 'anfahrt'))
  it('übernimmt nur Positionen mit Menge, mit Netto 1.449,00 und 19 % Satz', () => {
    expect(d.positions).toHaveLength(2)
    expect(d.positions.reduce((s, p) => s + p.menge * p.einzelpreis, 0)).toBe(1449)
    expect(d.tax_rate).toBe(19); expect(d.positions[0]).toMatchObject({ einheit: 'Std.', art: 'regie' }); expect(d.positions[1]).toMatchObject({ einheit: 'Stk.', art: 'sonstiges' })
  })
  it('nennt in der Position die Leistungsnummer der Rahmenpreisliste, nicht die iSES-Nummer', () => {
    expect(d.positions[0].bezeichnung).toBe('LV-Mischstundensatz -BW (Leistung 8451000)')
    expect(d.positions.some((p) => p.bezeichnung.includes('3108451000'))).toBe(false)
  })
  it('trägt SES-Nr., Bestellposition, Werk, Kontierung und Zeitraum in die Notiz ein', () => {
    expect(d.notes).toBe('SES-Nr. 3000258909\nBestellposition L490017003\nWerk 1171/Betrieb Bernkastel\nKontierung 20114783\nLeistungszeitraum 02.12.2026 bis 08.12.2026')
    expect(d.customer_address).toBe('RWE Platz 3\n45141 Essen'); expect(d.leistungsdatum).toBe('2026-12-08')
  })
  it('wird von der bestehenden Entwurfsprüfung angenommen', () => {
    const r = bereinigeEntwurf(d)
    expect(r.ok).toBe(true); if (r.ok) { expect(r.netto).toBe(1449); expect(r.daten.positions).toHaveLength(2); expect(r.daten.tax_rate).toBe(19) }
  })
  it('rechnet die Vorschau mit 19 %', () => { expect(bruttoVorschau(1449)).toEqual({ netto: 1449, ust: 275.31, brutto: 1724.31 }) })
})
