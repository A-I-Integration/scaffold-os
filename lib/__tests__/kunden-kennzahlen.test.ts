import { describe, it, expect } from 'vitest'
import { berechneKundenKennzahlen, type KennzahlRechnung } from '../kunden-kennzahlen'

const r = (p: Partial<KennzahlRechnung> & { id: string }): KennzahlRechnung => ({ invoice_number: p.id, invoice_type: 'standard', status: 'offen', gross_amount: 119, paid_amount: 0, net_amount: 100, invoice_date: '2026-03-01', due_date: '2026-03-15', reminder_level: 0, ...p })

describe('Kunden-Kennzahlen', () => {
  const liste: KennzahlRechnung[] = [
    r({ id: 'a', status: 'bezahlt', paid_amount: 119, invoice_date: '2026-03-01' }),
    r({ id: 'b', status: 'bezahlt', paid_amount: 238, invoice_date: '2025-12-20', net_amount: 200, gross_amount: 238 }),
    r({ id: 'c', status: 'ueberfaellig', due_date: '2026-04-01', reminder_level: 1 }),
    r({ id: 'd', status: 'storniert', net_amount: 999 }),
  ]
  const zahlungen = [{ invoice_id: 'a', payment_date: '2026-03-11' }, { invoice_id: 'b', payment_date: '2026-01-03' }, { invoice_id: 'b', payment_date: '2025-12-30' }]
  const k = berechneKundenKennzahlen(liste, zahlungen, { heute: '2026-06-01' })
  it('Umsatz netto ohne stornierte, je Jahr, neuestes Jahr zuerst', () => {
    expect(k.umsatzNetto).toBe(400)
    expect(k.jahre).toEqual([{ jahr: '2026', netto: 200 }, { jahr: '2025', netto: 200 }])
    expect(k.rechnungen).toBe(3)
  })
  it('offen, überfällig und Mahnungen', () => {
    expect(k.offen).toBe(119)
    expect(k.ueberfaellig).toBe(119)
    expect(k.mahnungen).toBe(1)
  })
  it('Zahlungsdauer: Tage bis zur LETZTEN Zahlung, Durchschnitt über bezahlte Rechnungen', () => {
    // a: 10 Tage; b: 20.12.2025 bis 03.01.2026 = 14 Tage → Ø 12
    expect(k.zahlungsdauerTage).toBe(12)
    expect(k.zahlungsdauerBasis).toBe(2)
  })
  it('ohne Zahlungsdaten keine Zahlungsdauer', () => {
    expect(berechneKundenKennzahlen(liste, null).zahlungsdauerTage).toBeNull()
    expect(berechneKundenKennzahlen(liste, []).zahlungsdauerBasis).toBe(0)
  })
  it('Gutschrift mindert den Umsatz und zählt nicht als Rechnung', () => {
    const m = berechneKundenKennzahlen([...liste, r({ id: 'g', invoice_type: 'gutschrift', net_amount: -50, gross_amount: -59.5, reference_invoice_number: 'c' })], zahlungen, { heute: '2026-06-01' })
    expect(m.umsatzNetto).toBe(350)
    expect(m.rechnungen).toBe(3)
  })
  it('leere Liste', () => {
    const l = berechneKundenKennzahlen([], null)
    expect(l.umsatzNetto).toBe(0); expect(l.jahre).toEqual([]); expect(l.offen).toBe(0)
  })
})
