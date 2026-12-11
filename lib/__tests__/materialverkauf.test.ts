import { describe, it, expect } from 'vitest'
import { verkaufSummen, faelligAm, pruefeVerkauf, bereinigeVerkaufPositionen, euroZuCent } from '../materialverkauf'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const L = '33333333-3333-4333-8333-333333333333'
const pos = (inv: string, menge: number, preis: number) => ({ inventory_id: inv, sku: 'X', bezeichnung: 'Teil', einheit: 'Stk.', menge, einzelpreis: preis })

describe('Materialverkauf', () => {
  it('Beispiel aus dem Konzept: 925,00 € netto, 175,75 € USt, 1.100,75 € brutto', () => {
    const s = verkaufSummen([pos(A, 20, 18), pos(B, 10, 42), pos(A, 5, 29)].map((p, i) => ({ ...p, inventory_id: i === 2 ? '33333333-3333-4333-8333-333333333334' : p.inventory_id })), 19)
    expect(s).toEqual({ nettoCent: 92500, ustCent: 17575, bruttoCent: 110075 })
  })
  it('rechnet in Cent ohne Fließkomma-Abweichung', () => {
    expect(euroZuCent(0.29)).toBe(29)
    expect(verkaufSummen([pos(A, 3, 0.1)], 19).nettoCent).toBe(30)
    expect(verkaufSummen([pos(A, 7, 19.99)], 19).nettoCent).toBe(13993)
  })
  it('Fälligkeit über Monatsgrenze und Jahreswechsel', () => {
    expect(faelligAm('2026-12-03', 14)).toBe('2026-12-17')
    expect(faelligAm('2026-12-25', 14)).toBe('2027-01-08')
    expect(faelligAm('2026-12-03', 0)).toBe('2026-12-03')
  })
  it('Prüfung: Kunde, Lagerort, Menge, Preis, doppelter Artikel', () => {
    const ok = { customer_name: 'Müller Bau GmbH', lagerort_id: L, tax_rate: 19, positions: [pos(A, 20, 18)] }
    expect(pruefeVerkauf(ok, true)).toEqual([])
    expect(pruefeVerkauf({ ...ok, customer_name: ' ' }, true)[0]).toContain('Kunden')
    expect(pruefeVerkauf({ ...ok, lagerort_id: null }, true)[0]).toContain('Lagerort')
    expect(pruefeVerkauf({ ...ok, lagerort_id: null }, false)).toEqual([]) // Entwurf braucht noch keinen Lagerort
    expect(pruefeVerkauf({ ...ok, positions: [pos(A, 0, 18)] }, true)[0]).toContain('Menge')
    expect(pruefeVerkauf({ ...ok, positions: [pos(A, 1.5, 18)] }, true)[0]).toContain('ganze Zahl')
    expect(pruefeVerkauf({ ...ok, positions: [pos(A, 1, -1)] }, true)[0]).toContain('Preis')
    expect(pruefeVerkauf({ ...ok, positions: [pos(A, 1, 5), pos(A, 2, 5)] }, true)[0]).toContain('zusammenfassen')
    expect(pruefeVerkauf({ ...ok, positions: [] }, true)[0]).toContain('Material')
    expect(pruefeVerkauf({ ...ok, tax_rate: 16 }, false)[0]).toContain('Umsatzsteuer')
  })
  it('Bereinigung: Komma-Preis, unbekannte Felder fallen weg, fehlender Preis ist ungültig', () => {
    const r = bereinigeVerkaufPositionen([{ inventory_id: A, menge: 2, einzelpreis: '12,50', foo: 1 }, { inventory_id: B, menge: 1 }])
    expect(r[0].einzelpreis).toBe(12.5)
    expect((r[0] as unknown as Record<string, unknown>).foo).toBeUndefined()
    expect(r[1].einzelpreis).toBe(-1)
    expect(bereinigeVerkaufPositionen('x')).toEqual([])
  })
})

describe('Alternativpositionen im Materialverkauf', () => {
  const basis = { inventory_id: null, sku: 'A', bezeichnung: 'Variante', einheit: 'ST', menge: 1, einzelpreis: 100 }
  it('Alternativen zählen nicht in die Endsumme', () => {
    const s = verkaufSummen([{ menge: 1, einzelpreis: 100 }, { menge: 2, einzelpreis: 500, alternativ: true }], 19)
    expect(s.nettoCent).toBe(10000)
    expect(s.bruttoCent).toBe(11900)
  })
  it('Alternative und Beschreibung bleiben beim Bereinigen erhalten', () => {
    const r = bereinigeVerkaufPositionen([{ ...basis, alternativ: true, beschreibung: 'Rahmen\r\nBelag' }, { ...basis, sku: 'B' }])
    expect(r[0].alternativ).toBe(true)
    expect(r[0].beschreibung).toBe('Rahmen\nBelag')
    expect(r[1].alternativ).toBeUndefined()
  })
})
