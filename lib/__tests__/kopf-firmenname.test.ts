import { describe, it, expect } from 'vitest'
import { generateInvoicePDF, generateZahlungserinnerungPDF } from '../invoice-pdf'

// Auf Kundendokumenten steht im Kopf der Name des Betriebs, nicht der Name der Software, und kein Werbesatz.
const basis = { id: '1', invoice_number: 'RE-2026-0001', project_id: null, customer_name: 'Kunde GmbH', customer_address: 'Weg 1', positions: [{ bezeichnung: 'Leistung', menge: 1, einheit: 'St', einzelpreis: 10 }], net_amount: 10, tax_rate: 19, tax_amount: 1.9, gross_amount: 11.9, status: 'offen', invoice_date: '2026-12-07', due_date: '2026-12-21', notes: null, created_at: '2026-12-07' }
const inhalt = (doc: unknown) => Buffer.from((doc as { output: (t: string) => ArrayBuffer }).output('arraybuffer')).toString('latin1')

describe('Dokumentkopf ohne eigenes Briefpapier', () => {
  it('Rechnung zeigt den Firmennamen und keinen Werbesatz', () => {
    const t = inhalt(generateInvoicePDF({ ...basis, company_snapshot: { company_name: 'Muster Bau GmbH' } } as never))
    expect(t).toContain('(Muster Bau GmbH) Tj')
    expect(t).not.toContain('(SCAFFOLD OS) Tj')
    expect(t).not.toMatch(/KI-gest/)
  })
  it('ohne hinterlegten Firmennamen bleibt der bisherige Platzhalter', () => {
    expect(inhalt(generateInvoicePDF({ ...basis, company_snapshot: {} } as never))).toContain('(SCAFFOLD OS) Tj')
  })
  it('sehr langer Firmenname läuft nicht in den Titel: er wird kleiner gesetzt und nötigenfalls gekürzt', () => {
    const lang = 'Musterbau Mustermann und Partner Fassadentechnik Gesellschaft mit beschraenkter Haftung und Compagnie'
    const t = inhalt(generateInvoicePDF({ ...basis, invoice_type: 'abschlag', company_snapshot: { company_name: lang } } as never))
    expect(t).toContain('(ABSCHLAGSRECHNUNG) Tj')
    expect(t).toContain('(Musterbau Mustermann und Partner')
  })
  it('Zahlungserinnerung ebenso', () => {
    expect(inhalt(generateZahlungserinnerungPDF({ ...basis, offen_zentral: 11.9, company_snapshot: { company_name: 'Muster Bau GmbH' } } as never))).toContain('(Muster Bau GmbH) Tj')
  })
})
