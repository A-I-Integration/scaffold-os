import { describe, it, expect } from 'vitest'
import { erzeugeMaterialAngebotPdf, standardGueltigBis } from '@/lib/materialangebot-pdf'
import { verkaufSummen } from '@/lib/materialverkauf'

const pos = [
  { inventory_id: 'a', sku: 'R-1', bezeichnung: 'Rahmen 2,0 m', einheit: 'Stk.', menge: 10, einzelpreis: 12.5 },
  { inventory_id: 'b', sku: 'B-1', bezeichnung: 'Belag 3,0 m', einheit: 'Stk.', menge: 3, einzelpreis: 20 },
]

describe('Materialangebot-PDF', () => {
  it('gültig bis: 14 Tage nach dem Datum', () => {
    expect(standardGueltigBis('2026-12-03')).toBe('2026-12-17')
  })
  it('Summen im Angebot: 185 € netto + 19 % = 220,15 € brutto', () => {
    expect(verkaufSummen(pos, 19).bruttoCent).toBe(22015)
  })
  it('erzeugt ein einseitiges PDF mit der Angebotsnummer', () => {
    const doc = erzeugeMaterialAngebotPdf({ nummer: 'MV-2026-00001', datum: '2026-12-03', gueltigBis: '2026-12-17', kundeName: 'Muster Bau', kundeAdresse: 'Weg 1, 48691 Vreden', ansprechpartner: null, taxRate: 19, positions: pos, bemerkung: null, firma: { company_name: 'Gerüstbau Test' } })
    expect(doc.getNumberOfPages()).toBe(1)
    const roh = doc.output()
    expect(roh.length).toBeGreaterThan(1000)
    expect(roh).toContain('MV-2026-00001')
  })
  it('mit Listenpreis und Nachlass: Spalten erscheinen, Einkaufsbetrag nie im PDF, Lagerhinweis entfällt', () => {
    const herst = [{ inventory_id: '', ohne_lager: true, sku: '1043005', bezeichnung: 'Stehleiter', einheit: 'Stk.', menge: 1, einzelpreis: 218.86, listenpreis: 273.58, nachlass: 20, ek_betrag: 150.47 }]
    const doc = erzeugeMaterialAngebotPdf({ nummer: 'MV-2026-00002', datum: '2026-12-10', gueltigBis: '2026-12-24', kundeName: 'Muster Bau', kundeAdresse: null, ansprechpartner: null, taxRate: 19, positions: herst, bemerkung: null, firma: null })
    const roh = doc.output()
    expect(roh).toContain('Listenpreis')
    expect(roh).toContain('Nachlass')
    expect(roh).not.toContain('150,47')
    expect(roh).not.toContain('aus dem Lager ausgebucht')
  })
})
