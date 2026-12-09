import { describe, it, expect } from 'vitest'
import { generateInvoicePDF } from '@/lib/invoice-pdf'

const basis = {
  id: '1', invoice_number: 'RE-2026-0009', project_id: null, customer_name: 'Test GmbH', customer_address: 'Weg 1',
  positions: [{ bezeichnung: 'Geruest', menge: 100, einheit: 'm2', einzelpreis: 10 }],
  net_amount: 1000, tax_rate: 19, tax_amount: 190, gross_amount: 1190, status: 'offen',
  invoice_date: '2026-12-09', due_date: '2027-01-08', notes: null, created_at: '2026-12-09',
}
const text = (cs: Record<string, unknown>, extra: Record<string, unknown> = {}) => generateInvoicePDF({ ...basis, ...extra, company_snapshot: { company_name: 'Firma', ...cs } } as any).output()

describe('Rechnungs-PDF: Zahlungsbedingung und Skonto', () => {
  it('eigener Zahlungstext und ausgerechnetes Skonto stehen auf der Rechnung', () => {
    const s = text({ default_zahlungstext: 'Zahlbar bis {faelligkeit} zu {rechnungsnummer}', default_skonto_prozent: 2, default_skonto_tage: 10 })
    expect(s).toContain('Zahlbar bis 8.1.2027 zu RE-2026-0009')
    expect(s).toContain('Bei Zahlung bis 19.12.2026: 2 % Skonto = 23,80')
    expect(s).toContain('1.166,20')
  })
  it('ohne Skonto und bei Gutschrift keine Skonto-Zeile', () => {
    expect(text({})).not.toContain('Skonto')
    expect(text({ default_skonto_prozent: 2, default_skonto_tage: 10 }, { invoice_type: 'gutschrift' })).not.toContain('% Skonto =')
  })
})
