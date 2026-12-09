import { describe, it, expect } from 'vitest'
import { writeFileSync } from 'fs'
import { generateLieferscheinPDF } from '../lieferschein-pdf'
import { setzeAktivesLayout } from '../dokument-layout-pdf'
import { STANDARD_LAYOUT } from '../dokument-layout'
import { normalisiereVorlage } from '../belegvorlage-maker'

const firma = { company_name: 'Spanier & Bichler GmbH', street: 'Ölbachstr. 48', zip: '48691', city: 'Vreden', iban: 'DE12 3456', bank_name: 'Sparkasse', phone: '1', email: 'a@b.de', ansprechpartner: 'M. Merola' }
const ls = (extra = {}) => ({
  id: '1', ls_number: 'LS-2026-0007', type: 'aufbau' as const, performed_date: '2026-12-09', customer_name: 'Petra Spanier', customer_address: 'Weg 2\n48691 Vreden',
  materials: Array.from({ length: 70 }, (_, i) => ({ name: `Material ${i + 1}`, quantity: i + 1, unit: 'Stk.' })),
  notes: null, signed_by_name: 'P. Spanier', signature_data_url: null, company_snapshot: firma, created_at: '2026-12-09', ...extra,
})
const texte = (doc: ReturnType<typeof generateLieferscheinPDF>) => doc.output('arraybuffer')

describe('Lieferschein-PDF', () => {
  it('mehrseitig mit Briefbogen und Vorlage', () => {
    setzeAktivesLayout({ layout: STANDARD_LAYOUT, logo: null, agbPdf: null })
    const doc = generateLieferscheinPDF(ls() as never, { vorlage: normalisiereVorlage({ einleitung: 'Wir liefern für {kunde}.', hervorgehoben: 'Bitte unterschreiben.', hinweise: [{ titel: 'Hinweis', text: 'Material bleibt unser Eigentum.' }] }) })
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
    const roh = Buffer.from(texte(doc)).toString('latin1')
    expect(roh.length).toBeGreaterThan(1000)
    writeFileSync('/tmp/ls.pdf', Buffer.from(texte(doc)))
  })
  it('ohne Layout und ohne Vorlage: Standardtext', () => {
    setzeAktivesLayout(null)
    const doc = generateLieferscheinPDF(ls({ materials: [{ name: 'Rahmen', quantity: 2, unit: 'Stk.' }] }) as never)
    expect(doc.getNumberOfPages()).toBe(1)
  })
})
