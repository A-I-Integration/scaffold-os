import { describe, it, expect } from 'vitest'
import { erzeugeMietangebotPdf, mietzeileText } from '../mietangebot-pdf'
import type { VermietungPosition } from '../materialvermietung'

const pos = (sku: string, bez: string, menge: number, lp: number): VermietungPosition => ({ kategorie: 'fremd', inventory_id: '', sku, bezeichnung: bez, einheit: 'Stk.', menge, preismodell: 'listenanteil', einzelpreis: lp, satz: 0.625 })

describe('Mietangebot-PDF', () => {
  it('Zeilentext: Listenpreis, Satz und Miete je Woche', () => {
    const m = mietzeileText(pos('1', 'Stahlboden', 11, 64.6))
    expect(m.satz).toBe('0,625 %'); expect(m.proWoche.replace(/\s/g, ' ')).toContain('4,44')
  })
  it('erzeugt eine PDF mit Kopf und Positionen', () => {
    const doc = erzeugeMietangebotPdf({
      nummer: 'MR-2026-00001', datum: '2026-12-17', kundeName: 'Max Muster', kundeAdresse: 'Musterstr. 1\n12345 Musterstadt', ansprechpartner: null, objekt: null,
      mietbeginn: '2026-03-12', mietende: '2026-12-21', taxRate: 19, bemerkung: null, firma: { company_name: 'Test GmbH', city: 'Teststadt' },
      positions: [pos('4711', 'Stahlboden 0,32 x 2,57 m', 11, 64.6), pos('4712', 'Konsole 0,36 m', 12, 28.3)],
    })
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1)
    expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(1000)

  })
})
