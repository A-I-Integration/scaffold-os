import { describe, it, expect } from 'vitest'
import { ozAus, titelVon, baueLayoutZeilen, trenneAbzuege, leistungswert, teileInSeiten } from '../rechnung-layout'
import { baueAbzugsPositionen, abschlagAbzug } from '../schlussrechnung'
import { generateInvoicePDF } from '../invoice-pdf'

const P = (bezeichnung: string, menge: number, ep: number, einheit = 'm²') => ({ bezeichnung, menge, einheit, einzelpreis: ep })

describe('Rechnungsaufbau', () => {
  it('erkennt Ordnungszahlen, aber keine Maße wie „2.5 m“', () => {
    expect(ozAus('02.01.0020 Fassadengerüst')).toEqual({ oz: '02.01.0020', rest: 'Fassadengerüst' })
    expect(ozAus('NA05-001.02 Miete Tunnel')).toEqual({ oz: 'NA05-001.02', rest: 'Miete Tunnel' })
    expect(ozAus('2.5 m Rohr')).toBeNull()
    expect(ozAus('Fassadengerüst Nord')).toBeNull()
    expect(titelVon('02.01.0020')).toBe('02.01')
    expect(titelVon('03.01.0040.01')).toBe('03.01')
    expect(titelVon('NA05-001.02')).toBe('NA05-001')
  })
  it('Summenzeile je Titel nur bei mindestens zwei Titeln; Summenzeilen zählen nicht additiv', () => {
    const z = baueLayoutZeilen([P('01.01.0050 Planung', 1, 900, 'psch'), P('01.01.0060 Ablauf', 1, 250, 'psch'), P('02.01.0020 Gerüst', 100, 4.36)])
    expect(z.map((x) => x.typ)).toEqual(['position', 'position', 'summe', 'position', 'summe'])
    expect(z[2]).toMatchObject({ text: 'Summe 01.01', gp: 1150, additiv: 0 })
    expect(z[4].gp).toBe(436)
    expect(z.reduce((s, x) => s + x.additiv, 0)).toBe(1586)
    expect(baueLayoutZeilen([P('01.01.0050 Planung', 1, 900), P('01.01.0060 Ablauf', 1, 250)]).some((x) => x.typ === 'summe')).toBe(false)
  })
  it('Abzüge: strukturiert und aus dem Text älterer Rechnungen', () => {
    const ab = abschlagAbzug({ id: '1', invoice_number: '2505036', invoice_date: '2025-05-20', net_amount: 49629.12, tax_rate: 19, tax_amount: 9429.53, gross_amount: 59058.65, status: 'bezahlt' })
    const pos = baueAbzugsPositionen([ab])
    const alt = pos.map(({ abzug, ...rest }) => rest)
    for (const liste of [pos, alt]) {
      const t = trenneAbzuege([P('02.01.0020 Gerüst', 1, 1000), ...liste])
      expect(t.leistung).toHaveLength(1)
      expect(t.abzuege).toEqual([expect.objectContaining({ nummer: '2505036', netto: 49629.12, ust: 9429.53, brutto: 59058.65 })])
    }
  })
  it('Leistungswert netto, USt, brutto', () => {
    expect(leistungswert([P('a', 2, 100)], 19)).toEqual({ netto: 200, ust: 38, brutto: 238 })
  })
  it('Seitenaufteilung nach Höhen', () => {
    expect(teileInSeiten([10, 10, 10, 10, 10], 25, 25)).toEqual([[0, 1], [2, 3], [4]])
    expect(teileInSeiten([50], 10, 10)).toEqual([[0]])
  })
})

describe('Rechnungs-PDF mit Übertrag', () => {
  const basis = (positions: any[]) => ({ id: '1', invoice_number: 'RE-1', project_id: null, customer_name: 'Test GmbH', customer_address: 'Weg 1', positions, net_amount: 1000, tax_rate: 19, tax_amount: 190, gross_amount: 1190, status: 'offen', invoice_date: '2026-11-26', due_date: '2026-12-11', notes: null, created_at: '2026-11-26' }) as any
  it('wenige Positionen bleiben auf einer Seite, viele laufen auf Folgeseiten', () => {
    const wenig = generateInvoicePDF(basis([P('Fassadengerüst', 10, 8)]))
    expect(wenig.getNumberOfPages()).toBe(1)
    const viele = generateInvoicePDF(basis(Array.from({ length: 70 }, (_, i) => P(`0${1 + (i % 3)}.01.${String(i + 10).padStart(4, '0')} Position ${i}`, 3, 12.5))))
    expect(viele.getNumberOfPages()).toBeGreaterThan(2)
  })
})
