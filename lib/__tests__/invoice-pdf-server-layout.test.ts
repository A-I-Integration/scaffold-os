import { describe, expect, it } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateInvoicePdfCompliant } from '@/lib/invoice-pdf-server'

// Die E-Rechnung (ZUGFeRD) hat dieselbe Gliederung wie das Browser-PDF: Ordnungszahl, Gruppensummen, Übertrag/Zwischensumme je Seite,
// vorangegangene Rechnungen. Geprüft wird der gedruckte Text.
const P = (oz: string, t: string, m: number, e: string, ep: number) => ({ bezeichnung: `${oz} ${t}`, menge: m, einheit: e, einzelpreis: ep })
const abzug = (n: string, d: string, nt: number) => { const u = Math.round(nt * 19) / 100; const f = (x: number) => x.toLocaleString('de-DE', { minimumFractionDigits: 2 }); return { bezeichnung: `abzüglich Abschlagsrechnung ${n} vom ${d} (netto ${f(nt)} €, USt ${f(u)} €, brutto ${f(nt + u)} €)`, menge: 1, einheit: 'Pauschale', einzelpreis: -nt } }
const basis = (positions: object[]) => {
  const net = positions.reduce((s: number, p) => s + (p as { menge: number }).menge * (p as { einzelpreis: number }).einzelpreis, 0)
  return { id: '1', invoice_number: 'RE-T1', project_id: null, customer_name: 'Muster Auftraggeber', customer_address: 'Weg 1', positions, net_amount: Math.round(net * 100) / 100, tax_rate: 19, tax_amount: Math.round(net * 19) / 100, gross_amount: Math.round(net * 119) / 100, status: 'offen', invoice_date: '2026-11-26', due_date: '2026-12-11', notes: null, created_at: '2026-11-26', invoice_type: 'abschlag' }
}
const text = async (inv: object) => {
  const f = join(mkdtempSync(join(tmpdir(), 'pdf-')), 'r.pdf')
  writeFileSync(f, await generateInvoicePdfCompliant(inv as never))
  return execFileSync('pdftotext', ['-layout', f, '-']).toString()
}
const hatPdftotext = !spawnSync('pdftotext', ['-v']).error

describe('E-Rechnung: Layout wie das Browser-PDF', () => {
  const viele = [
    P('01.01.0050', 'Werk- und Montageplanung', 1, 'psch', 899.99),
    P('02.01.0020', 'Fassadengerüst, Aufbau', 9679.47, 'm²', 4.36),
    P('02.01.0030', 'Miete für Fassadengerüst, Aufbau', 871152.3, 'm²Wo', 0.19),
    ...Array.from({ length: 60 }, (_, i) => P(`02.02.${String(10 + i * 10).padStart(4, '0')}`, `Dachfanggerüst ${i + 1}`, 10 + i, 'm', 5.33)),
    abzug('2505036', '20.05.2025', 49629.12), abzug('2507028', '21.07.2025', 23457.53),
  ]
  it('druckt Ordnungszahl, Gruppensumme, Übertrag, Zwischensumme und die vorangegangenen Rechnungen', async () => {
    if (!hatPdftotext) return
    const t = await text(basis(viele))
    expect(t).toContain('01.01.0050')
    expect(t).toContain('Summe 01.01')
    expect(t).toContain('Zwischensumme:')
    expect(t).toContain('Seite 2 folgt')
    expect(t).toContain('2. Seite zur Rechnung RE-T1 vom 26.11.2026')
    expect(t).toContain('Übertrag:')
    expect(t).toContain('Vorangegangene Rechnungen')
    expect(t).toContain('abzgl. Abschlagsrechnung 2505036 vom 20.05.2025')
    expect(t).toContain('m²Wo')
  })
  it('Abzugszeilen stehen nicht mehr als Positionen in der Tabelle', async () => {
    if (!hatPdftotext) return
    const t = await text(basis(viele))
    expect(t).not.toContain('abzüglich Abschlagsrechnung')
  })
  it('kurze Rechnung ohne Abzüge bleibt auf einer Seite, ohne Übertrag', async () => {
    if (!hatPdftotext) return
    const t = await text(basis([P('01.01.0010', 'Aufbau', 1, 'psch', 100), P('01.01.0020', 'Abbau', 1, 'psch', 50)]))
    expect(t).not.toContain('Übertrag')
    expect(t).not.toContain('Vorangegangene Rechnungen')
    expect(t).toContain('Abbau')
  })
  it('Sonderzeichen in Texten bringen die Erzeugung nicht zum Absturz', async () => {
    const pdf = await generateInvoicePdfCompliant(basis([{ bezeichnung: 'Gerüst 😀 ▲ ☃ Test', menge: 1, einheit: 'St', einzelpreis: 10 }]) as never)
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe('%PDF-')
  })
  it('druckt Projekt, Bestellnummer und Aufmaß im Kopf, wenn sie vorliegen', async () => {
    if (!hatPdftotext) return
    const t = await text({ ...basis([P('01.01.0010', 'Aufbau', 1, 'psch', 100)]), projekt_name: 'Neubau Nord', bestellnummer: 'B-4711', aufmass_bezug: 'ZA-02, Stichtag 30.11.2026' })
    expect(t).toContain('Projekt: Neubau Nord')
    expect(t).toContain('Bestellnummer: B-4711')
    expect(t).toContain('Aufmaß: ZA-02, Stichtag 30.11.2026')
  })
  it('ohne Bezugsangaben und ohne Zahlung erscheinen weder Kopf-Bezug noch Zahlungsaufstellung', async () => {
    if (!hatPdftotext) return
    const t = await text(basis([P('01.01.0010', 'Aufbau', 1, 'psch', 100)]))
    expect(t).not.toContain('Projekt:')
    expect(t).not.toContain('Bestellnummer')
    expect(t).not.toContain('Offene Gesamtforderung')
  })
  it('Zahlungsaufstellung bei Teilzahlung: bereits gezahlt und offene Gesamtforderung', async () => {
    if (!hatPdftotext) return
    const inv = { ...basis([P('01.01.0010', 'Aufbau', 1, 'psch', 1000)]), paid_amount: 500 }
    const t = await text(inv)
    expect(t).toContain('Bereits gezahlt')
    expect(t).toContain('-500,00 €')
    expect(t).toContain('Offene Gesamtforderung')
    expect(t).toContain('690,00 €')
  })
  it('druckt den Leistungszeitraum statt des Leistungsdatums, wenn Beginn und Ende vorliegen', async () => {
    if (!hatPdftotext) return
    const t = await text({ ...basis([P('01.01.0010', 'Aufbau', 1, 'psch', 100)]), leistung_von: '2026-10-01', leistungsdatum: '2026-11-30' })
    expect(t).toContain('Leistungszeitraum: 01.10.2026')
    expect(t).toContain('30.11.2026')
    expect(t).not.toContain('Leistungsdatum:')
  })
})

describe('E-Rechnung: Summenblock auf eigener letzter Seite', () => {
  // 71 Positionen füllen die Seiten bis zum Rand; die Abzüge und der Summenblock rutschen auf eine weitere Seite.
  const pos = [
    ...Array.from({ length: 71 }, (_, i) => P(`${String(i + 1).padStart(2, '0')}.01`, `Gerüst Gesamtleistung ${i + 1}`, i + 1, 'm²', 4.5)),
    abzug('2505036', '20.05.2025', 306),
  ]
  it('die letzte Seite trägt Kopfzeile und Übertrag, die Vorseite Zwischensumme und „Seite n folgt“', async () => {
    if (!hatPdftotext) return
    const seiten = (await text(basis(pos))).split('\f').filter((x) => x.trim())
    const letzte = seiten[seiten.length - 1]
    const vorletzte = seiten[seiten.length - 2]
    expect(letzte).not.toMatch(/Gerüst Gesamtleistung/)
    expect(letzte).toContain(`${seiten.length}. Seite zur Rechnung RE-T1`)
    expect(letzte).toContain('Übertrag:')
    expect(letzte).toContain('Vorangegangene Rechnungen')
    expect(vorletzte).toContain('Zwischensumme:')
    expect(vorletzte).toContain(`Seite ${seiten.length} folgt`)
  })
})
