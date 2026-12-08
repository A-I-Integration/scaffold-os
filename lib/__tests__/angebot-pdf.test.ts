import { describe, it, expect } from 'vitest'
import { erzeugeAngebotPdf } from '../angebot-pdf'
import { baueDirektAngebot } from '../ki-angebot-direkt'

const ki = {
  riskLevel: 'green', warnings: ['Hinweis A'], tips: [], totalAreaM2: 250, suggestedPrice: 42000, totalCost: 31500,
  materialList: [{ articleNumber: '1', name: 'Rahmen 2,00 m', quantity: 10, unit: 'Stk', unitPrice: 5, totalPrice: 50 }],
} as never

describe('erzeugeAngebotPdf', () => {
  it('erzeugt aus der Direkt-Berechnung ein PDF', () => {
    const d = baueDirektAngebot({ daten: {}, ergebnis: ki, kundenPreis: null, firmaFahrtSatz: null, kmGesamt: '' })
    const pdf = erzeugeAngebotPdf({ kiResult: ki, s1: { name: 'Müller GmbH', adresse: 'Ölbachstr. 48, 48691 Vreden' }, s2: {}, s3: {}, projektnummer: null, companyProfile: { company_name: 'Test', street: 'Weg 1', zip: '48691', city: 'Vreden' }, preisModus: d.preisModus, anpassungen: d.anpassungen, ang: d.ang, cadAnsicht: null })
    expect(pdf).toMatch(/^data:application\/pdf/)
    expect((pdf as string).length).toBeGreaterThan(5000)
  })
  it('ohne KI-Ergebnis: kein PDF', () => {
    expect(erzeugeAngebotPdf({ kiResult: null, s1: {}, s2: {}, s3: {}, projektnummer: null, companyProfile: null, preisModus: 'ki', anpassungen: {}, ang: {}, cadAnsicht: null })).toBeNull()
  })
})

describe('Angebots-PDF: Darstellung für den Kunden', () => {
  const vier = [{ bezeichnung: 'Hauptfassade', areaM2: 119.6, fields: 8, levels: 3 }, { bezeichnung: 'Rueckseite', areaM2: 119.6, fields: 8, levels: 3 }, { bezeichnung: 'Linke Seite', areaM2: 58.5, fields: 4, levels: 3 }, { bezeichnung: 'Rechte Seite', areaM2: 58.5, fields: 4, levels: 3 }]
  const kiVier = { riskLevel: 'green', warnings: [], tips: [], totalAreaM2: 356.2, suggestedPrice: 10000, totalCost: 8000, sectionBreakdown: vier, materialList: [{ articleNumber: 'RA-200', name: 'Rahmen 2,00 m', quantity: 10, unit: 'Stk', unitPrice: 5, totalPrice: 50 }] } as never
  const d = baueDirektAngebot({ daten: {}, ergebnis: kiVier, kundenPreis: null, firmaFahrtSatz: null, kmGesamt: '' })
  const text = (anpassungen: object) => {
    const uri = erzeugeAngebotPdf({ kiResult: kiVier, s1: { name: 'Muster GmbH', adresse: 'Musterweg 1, 12345 Musterstadt' }, s2: {}, s3: {}, projektnummer: null, companyProfile: { company_name: 'Test' }, preisModus: 'ki', anpassungen, ang: { ...d.ang, basis: 10000 }, cadAnsicht: null }) as string
    return Buffer.from(uri.split(',')[1], 'base64').toString('latin1')
  }
  it('Vorgabe: Gerüstleistung je Fassade mit Fläche und Preis, keine Bauteile', () => {
    const t = text(d.anpassungen)
    expect(t).toContain('nach Fassaden')
    expect(t).toContain('Hauptfassade \\(119,60 m')
    expect(t).toContain('Linke Seite \\(58,50 m')
    expect(t).toContain('3.357,66')
    expect(t).toContain('1.642,34')
    expect(t).not.toContain('Materialliste')
    expect(t).not.toContain('RA-200')
  })
  it('Materialliste gewählt: Bauteile wie bisher, keine Aufstellung nach Fassaden', () => {
    const t = text({ ...d.anpassungen, angebotAnsicht: 'material' })
    expect(t).toContain('Materialliste')
    expect(t).toContain('RA-200')
    expect(t).not.toContain('nach Fassaden')
  })
})
