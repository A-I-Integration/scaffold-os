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
  it('die Schnittstelle liefert die Rechnungs-ID mit (Antwort und Zeitraum-Liste)', () => {
    const api = readFileSync(join(process.cwd(), 'app/api/materialvermietung/route.ts'), 'utf8')
    expect(api).toContain('invoice?: { id: string')
    expect(api).toContain('invoice_id,invoice_number')
  })
})
