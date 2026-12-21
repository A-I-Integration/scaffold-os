import { describe, it, expect } from 'vitest'
import { abrechnungsvorschau, naechsterBeginn, pruefeZeitraum } from '../miet-abrechnung'
import type { VermietungPosition } from '../materialvermietung'

const p = (bez: string, menge: number, lp: number): VermietungPosition => ({ kategorie: 'fremd', inventory_id: '', sku: '4711', bezeichnung: bez, einheit: 'Stk.', menge, preismodell: 'listenanteil', einzelpreis: lp, satz: 0.625 })

describe('Mietrechnung je Zeitraum', () => {
  it('erste Rechnung bis 21.12.2026, zweite bis 31.01.2027', () => {
    const pos = [p('Stahlboden', 11, 64.6)]
    const a = abrechnungsvorschau(pos, '2026-03-12', '2026-12-21', true)
    expect(a.wochen).toBe(41); expect(a.nettoCent).toBe(18209)
    expect(a.zeilen[0].bezeichnung).toContain('Miete 12.03.2026 – 21.12.2026 (41 Wochen)')
    expect(naechsterBeginn('2026-03-12', '2026-12-21')).toBe('2026-12-22')
    const b = abrechnungsvorschau(pos, '2026-12-22', '2027-01-31', false)
    expect(b.tage).toBe(41); expect(b.wochen).toBe(6); expect(b.nettoCent).toBe(Math.round(11 * 6 * 6460 * 0.625 / 100))
  })
  it('Pauschalen nur in der ersten Rechnung', () => {
    const pos: VermietungPosition[] = [{ kategorie: 'fremd', inventory_id: '', sku: '', bezeichnung: 'Anlieferung', einheit: 'Pausch.', menge: 1, preismodell: 'pauschale', einzelpreis: 100 }]
    expect(abrechnungsvorschau(pos, '2026-01-01', '2026-01-31', true).nettoCent).toBe(10000)
    expect(abrechnungsvorschau(pos, '2026-02-01', '2026-02-28', false).nettoCent).toBe(0)
  })
  it('Zeitraum-Prüfung: vor Mietbeginn, Überschneidung, Bis vor Von', () => {
    expect(pruefeZeitraum('2026-03-12', '2026-12-21', '2026-03-12', null)).toEqual([])
    expect(pruefeZeitraum('2026-03-01', '2026-04-01', '2026-03-12', null)).toContain('Der Zeitraum beginnt vor dem Mietbeginn.')
    expect(pruefeZeitraum('2026-12-21', '2027-01-31', '2026-03-12', '2026-12-21')[0]).toContain('überschneidet')
    expect(pruefeZeitraum('2026-05-02', '2026-05-01', '2026-03-12', null)).toContain('Das Bis-Datum liegt vor dem Von-Datum.')
    expect(pruefeZeitraum('', '2026-05-01', '2026-03-12', null)).toEqual(['Bitte Von- und Bis-Datum eintragen.'])
  })
})

describe('Abrechnung mit eigenem Mietzeitraum je Position', () => {
  const pp = { kategorie: 'fremd' as const, inventory_id: '', sku: '', bezeichnung: 'Bauzaun', einheit: 'Stk.', menge: 1, preismodell: 'woche' as const, einzelpreis: 10 }
  it('rechnet nur die Überschneidung', () => {
    const v = abrechnungsvorschau([pp, { ...pp, bezeichnung: 'Stütze', von: '2027-01-15', bis: '2027-01-21' }], '2027-01-01', '2027-01-31', true)
    expect(v.zeilen).toHaveLength(2)
    expect(v.zeilen[0].nettoCent).toBe(5 * 1000) // 31 Tage = 5 Wochen
    expect(v.zeilen[1].nettoCent).toBe(1000) // 7 Tage = 1 Woche
  })
  it('Position außerhalb des Zeitraums erscheint nicht', () => {
    const v = abrechnungsvorschau([{ ...pp, von: '2027-02-01', bis: '2027-02-28' }], '2027-01-01', '2027-01-31', true)
    expect(v.zeilen).toHaveLength(0)
  })
})

import { pruefeZuruecknehmen } from '@/lib/miet-abrechnung'
describe('Mietrechnung zurücknehmen', () => {
  const liste = [
    { id: 'a1', bis: '2026-06-30', invoice_id: 'i1', invoice_number: 'RE-2026-0001' },
    { id: 'a2', bis: '2026-12-31', invoice_id: 'i2', invoice_number: 'RE-2026-0002' },
  ]
  it('erlaubt nur den letzten Zeitraum bei stornierter Rechnung', () => {
    expect(pruefeZuruecknehmen(liste, 'a2', 'storniert')).toEqual({ ok: true })
    expect(pruefeZuruecknehmen(liste, 'a1', 'storniert').ok).toBe(false)
  })
  it('lehnt ab, solange die Rechnung nicht storniert ist, und nennt die Nummer', () => {
    const r = pruefeZuruecknehmen(liste, 'a2', 'offen')
    expect(r.ok).toBe(false)
    expect(!r.ok && r.fehler).toContain('RE-2026-0002')
    expect(pruefeZuruecknehmen(liste, 'a2', 'bezahlt').ok).toBe(false)
  })
  it('gibt frei, wenn die Rechnung nicht mehr existiert; unbekannte Zeiträume werden abgelehnt', () => {
    expect(pruefeZuruecknehmen(liste, 'a2', '')).toEqual({ ok: true })
    expect(pruefeZuruecknehmen(liste, 'x', 'storniert').ok).toBe(false)
    expect(pruefeZuruecknehmen([], 'a2', 'storniert').ok).toBe(false)
  })
})
