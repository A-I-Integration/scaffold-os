import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { VORWARNUNG_TAGE, plusKalendertage, vorwarnBetreff, vorwarnHtml, vorwarnZiel } from '@/lib/faelligkeit-vorwarnung'

describe('Frühwarnung vor Fälligkeit', () => {
  it('Ziel ist heute plus drei Tage, auch über Monats- und Jahresgrenzen', () => {
    expect(VORWARNUNG_TAGE).toBe(3)
    expect(vorwarnZiel('2026-12-22')).toBe('2026-12-25')
    expect(vorwarnZiel('2026-12-30')).toBe('2027-01-02')
    expect(plusKalendertage('2028-02-27', 3)).toBe('2028-03-01')
  })
  it('Betreff in Einzahl und Mehrzahl', () => {
    expect(vorwarnBetreff(1)).toBe('Zahlungsziel in 3 Tagen: 1 offene Rechnung')
    expect(vorwarnBetreff(4)).toBe('Zahlungsziel in 3 Tagen: 4 offene Rechnungen')
  })
  it('Mail nennt Nummer, Kunde, offenen Betrag und Datum und entschärft Sonderzeichen', () => {
    const h = vorwarnHtml([{ nummer: 'R-1', kunde: 'Müller <GmbH>', faellig: '2026-12-25', offen: 1234.5 }], 'https://x.de')
    expect(h).toContain('R-1')
    expect(h).toContain('Müller &lt;GmbH&gt;')
    expect(h).toContain('25.12.2026')
    expect(h).toContain('1.234,50')
    expect(h).toContain('https://x.de/rechnungen')
  })
})

describe('Cron-Anbindung', () => {
  const route = readFileSync('app/api/cron/faelligkeit-vorwarnung/route.ts', 'utf8')
  it('prüft das Cron-Secret, nimmt keine Gutschriften und rechnet den offenen Betrag über die zentrale Forderung', () => {
    expect(route).toContain('pruefeCronAufruf(req)')
    expect(route).toContain('invoice_type=neq.gutschrift')
    expect(route).toContain('ladeBelegForderung(')
    expect(route).toContain('f.offen > 0.004')
  })
  it('schickt nur an die Firmen-Adresse, nicht an Kunden', () => {
    expect(route).toContain('company_settings?id=eq.00000000-0000-0000-0000-000000000001&select=email')
    expect(route).not.toContain('customer_email')
  })
  it('läuft täglich laut vercel.json', () => {
    const v = JSON.parse(readFileSync('vercel.json', 'utf8'))
    expect(v.crons.some((c: { path: string }) => c.path === '/api/cron/faelligkeit-vorwarnung')).toBe(true)
  })
})
