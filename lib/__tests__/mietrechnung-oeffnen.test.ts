import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

describe('Materialvermietung: Mietrechnung gleich öffnen', () => {
  const src = readFileSync(join(process.cwd(), 'components/kunden/MaterialvermietungTab.tsx'), 'utf8')
  it('nach dem Erstellen und in der Zeitraum-Liste führt ein Link zur Rechnung (PDF, Versand)', () => {
    expect(src).toContain('rechnungId: String(r.rechnung.id)')
    expect(src).toContain('href={`/rechnungen/${meldung.rechnungId}`}')
    expect(src).toContain('data-testid="vermietung-rechnung-oeffnen"')
    expect(src).toContain('href={`/rechnungen/${a.invoice_id}`}')
    expect(src).toContain('data-testid="vermietung-rechnung-link"')
  })
  it('speichert das PDF gleich nach dem Erstellen und per Knopf je Zeitraum', () => {
    expect(src).toContain('async function rechnungAlsPdf(')
    expect(src).toContain("speichereDokument(generateInvoicePDF(inv), 'rechnung'")
    expect(src).toContain('const pdfOk = await rechnungAlsPdf(')
    expect(src).toContain('data-testid="vermietung-rechnung-pdf"')
  })
  it('die Schnittstelle liefert die Rechnungs-ID mit (Antwort und Zeitraum-Liste)', () => {
    const api = readFileSync(join(process.cwd(), 'app/api/materialvermietung/route.ts'), 'utf8')
    expect(api).toContain('invoice?: { id: string')
    expect(api).toContain('invoice_id,invoice_number')
  })
  it('die Projekt- und Anfragenliste springt direkt in die Materialvermietung des Kunden', () => {
    const l = readFileSync(join(process.cwd(), 'components/auftragsliste/AuftragslisteSeite.tsx'), 'utf8')
    expect(l).toContain('`/kunden/${z.kundeId}?tab=mvermietung`')
    expect(l).toContain('data-testid="zeile-vermietung"')
  })
  it('die Rechnung lässt sich direkt im Reiter per E-Mail senden (zentraler Dialog)', () => {
    expect(src).toContain("useRechnungVersenden(")
    expect(src).toContain('async function rechnungVersenden(')
    expect(src).toContain('versand.starten(j.invoice as Invoice, vorschlag)')
    expect(src).toContain('data-testid="vermietung-rechnung-senden"')
    expect(src).toContain('data-testid="vermietung-rechnung-senden-zeile"')
    expect(src).toContain('{versand.dialog}')
  })
})
