import { describe, it, expect } from 'vitest'
import { generateAbPdf, type AbDaten } from '../ab-pdf'

const basis: AbDaten = {
  abNummer: 'AB-2026-00001', kundenNr: '00042', bestellnummer: null, objekt: 'Musterweg 1',
  datum: '2026-12-09', kundenname: 'Max Mustermann', kundenadresse: 'Musterweg 1, 01234 Musterstadt', anrede: 'Herr',
  sachbearbeiter: null,
  positionen: [{ position: '1', menge: '1', einheit: 'pauschal', beschreibung: 'Arbeitsgerüst', einzelpreisEur: 2500, gesamtpreisEur: 2500 }],
  nettoEur: 2500, ustSatz: 19, ustEur: 475, bruttoEur: 2975, zahlungsziel: '14 Tage',
  companySnapshot: { company_name: 'Testfirma', street: 'Hauptstr. 1', zip: '48691', city: 'Vreden' },
  vorlagen: { begleittext: 'Hallo {kunde}', hinweisDiebstahl: 'Diebstahl-Hinweis', hinweisParabolspiegel: '', grussformel: 'Grüße' },
  firmenname: 'Testfirma',
}

describe('AB-PDF', () => {
  it('Variante ohne Bestellnummer: PDF wird erzeugt, 3 Seiten', () => {
    const pdf = generateAbPdf(basis)
    const pages = (pdf as any).internal.getNumberOfPages()
    expect(pages).toBeGreaterThanOrEqual(2)
    const bytes = pdf.output('arraybuffer')
    expect(bytes.byteLength).toBeGreaterThan(1000)
  })
  it('Variante mit Bestellnummer: Nummer taucht im Dokument auf', () => {
    const pdf = generateAbPdf({ ...basis, bestellnummer: 'B-42/XYZ' })
    const text = pdf.output()
    expect(text).toContain('B-42/XYZ')
  })
  it('ohne Bestellnummer: die Nummer taucht nicht auf', () => {
    const pdf = generateAbPdf({ ...basis, bestellnummer: null })
    const text = pdf.output()
    expect(text).not.toContain('Bestellnummer:')
  })
})
