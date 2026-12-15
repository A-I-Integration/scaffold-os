/* eslint-disable @typescript-eslint/no-explicit-any -- Testdaten als lose Objekte */
import { describe, it, expect } from 'vitest'
import { katalogAusTabelle, katalogAlsPosition, normalisiereKatalog, findeVorhandenen } from '@/lib/leistungskatalog'
import { bereinigePosition, aktualisierePosition } from '@/lib/rechnung-position'
import { baueLayoutZeilen } from '@/lib/rechnung-layout'
import { spaltenFuer, zeilenZellen } from '@/lib/rechnung-tabelle'
import { generateInvoicePDF } from '@/lib/invoice-pdf'

const P = (bezeichnung: string, menge: number, ep: number, extra: Record<string, unknown> = {}) => ({ bezeichnung, menge, einheit: 'Stk.', einzelpreis: ep, ...extra })

describe('Artikelnummer im Leistungskatalog', () => {
  it('Import liest die Spalte „Art.-Nr.“ (und „Artikelnummer“)', () => {
    for (const kopf of ['Art.-Nr.', 'Artikelnummer', 'ArtNr']) {
      const r = katalogAusTabelle([[kopf, 'Leistung', 'Einheit', 'Preis'], ['4917.300', 'Alu-Dreieck Gitterträger', 'Stk.', '12,50'], ['', 'Ohne Nummer', 'Stk.', '3']])
      expect(r.eintraege[0].artikelnummer).toBe('4917.300')
      expect(r.eintraege[1].artikelnummer).toBeUndefined()
    }
  })
  it('eine Spalte „LE“ wird nicht übernommen', () => {
    const r = katalogAusTabelle([['LE', 'Leistung', 'Einheit', 'Preis'], ['x', 'Blitz Stellrahmen', 'Stk.', '5']])
    expect(r.eintraege).toHaveLength(1)
    expect(JSON.stringify(r.eintraege[0])).not.toContain('"LE"')
    expect(r.eintraege[0].artikelnummer).toBeUndefined()
  })
  it('Datenbankzeilen behalten die Nummer', () => {
    expect(normalisiereKatalog([{ id: 'a', bezeichnung: 'X', einheit: 'Stk.', preis: 1, artikelnummer: ' 1773.204 ' }])[0].artikelnummer).toBe('1773.204')
    expect(normalisiereKatalog([{ id: 'a', bezeichnung: 'X', einheit: 'Stk.', preis: 1, artikelnummer: null }])[0].artikelnummer).toBeUndefined()
  })
  it('Katalogposition bringt die Nummer mit – abschaltbar', () => {
    const e = { bezeichnung: 'Blitz Stellrahmen', einheit: 'Stk.', preis: 9, kategorie: '', artikelnummer: '1773.204' }
    expect(katalogAlsPosition(e).artikelnummer).toBe('1773.204')
    expect(katalogAlsPosition(e, 2, false).artikelnummer).toBeUndefined()
  })
  it('vorhandenen Eintrag zum Nachtragen finden (Bezeichnung + Einheit)', () => {
    const v = [{ id: '1', bezeichnung: 'Blitz Stellrahmen', einheit: 'Stk.' }]
    expect(findeVorhandenen({ bezeichnung: 'blitz  stellrahmen', einheit: 'STK.' }, v)?.id).toBe('1')
    expect(findeVorhandenen({ bezeichnung: 'Anderes', einheit: 'Stk.' }, v)).toBeUndefined()
  })
})

describe('Artikelnummer an der Rechnungsposition', () => {
  it('bereinigePosition behält sie, leere fällt weg', () => {
    expect(bereinigePosition(P('A', 1, 1, { artikelnummer: ' 4917.300 ' })).artikelnummer).toBe('4917.300')
    expect('artikelnummer' in bereinigePosition(P('A', 1, 1, { artikelnummer: '   ' }))).toBe(false)
  })
  it('Feld leeren entfernt die Nummer', () => {
    const p = aktualisierePosition(P('A', 1, 1, { artikelnummer: '1' }), 'artikelnummer', '')
    expect('artikelnummer' in p).toBe(false)
  })
  it('Layout reicht die Nummer an die Zeile weiter (ohne und mit Titel)', () => {
    expect(baueLayoutZeilen([P('A', 1, 1, { artikelnummer: '1773.204' }), P('B', 1, 1)] as any)[0].artnr).toBe('1773.204')
    expect(baueLayoutZeilen([P('A', 1, 1), P('B', 1, 1)] as any)[0].artnr).toBeUndefined()
    const mitTitel = baueLayoutZeilen([P('A', 1, 1, { titel: 'T', artikelnummer: '5' })] as any)
    expect(mitTitel.find((z) => z.typ === 'position')?.artnr).toBe('5')
  })
})

describe('Spalte „Art.-Nr.“ in der Rechnungstabelle', () => {
  const zeile = baueLayoutZeilen([P('Alu-Dreieck Gitterträger', 2, 10, { artikelnummer: '4917.300' })] as any)[0]
  it('ohne Spalte: fünf Zellen wie bisher', () => {
    expect(zeilenZellen(zeile, false)).toHaveLength(5)
    expect(Object.keys(spaltenFuer(false))).toHaveLength(5)
  })
  it('mit Spalte: sechs Zellen, Nummer an Index 1', () => {
    const z = zeilenZellen(zeile, true)
    expect(z).toHaveLength(6)
    expect(z[1]).toBe('4917.300')
    expect(Object.keys(spaltenFuer(true))).toHaveLength(6)
  })
  const basis = (positions: any[]) => ({ id: '1', invoice_number: 'RE-1', project_id: null, customer_name: 'Test GmbH', customer_address: 'Weg 1', positions, net_amount: 1000, tax_rate: 19, tax_amount: 190, gross_amount: 1190, status: 'offen', invoice_date: '2026-11-26', due_date: '2026-12-11', notes: null, created_at: '2026-11-26' }) as any
  const text = (doc: any) => Array.from({ length: doc.getNumberOfPages() }, (_, i) => String(doc.internal.pages[i + 1])).join(' ')
  it('PDF zeigt Spaltenkopf und Nummer nur, wenn eine Position eine hat', () => {
    const mit = text(generateInvoicePDF(basis([P('Alu-Dreieck Gitterträger', 2, 10, { artikelnummer: '4917.300' }), P('Ohne', 1, 5)])))
    expect(mit).toContain('Art.-Nr.')
    expect(mit).toContain('4917.300')
    const ohne = text(generateInvoicePDF(basis([P('Alu-Dreieck Gitterträger', 2, 10), P('Ohne', 1, 5)])))
    expect(ohne).not.toContain('Art.-Nr.')
  })
  it('viele Positionen mit Nummer laufen auf Folgeseiten ohne Fehler', () => {
    const viele = Array.from({ length: 60 }, (_, i) => P(`Position ${i}`, 1, 5, { artikelnummer: `1773.${200 + i}` }))
    expect(generateInvoicePDF(basis(viele)).getNumberOfPages()).toBeGreaterThan(1)
  })
})
