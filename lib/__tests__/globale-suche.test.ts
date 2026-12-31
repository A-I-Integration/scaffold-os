import { describe, it, expect } from 'vitest'
import { bereicheFuerRolle, bereinigeSuchbegriff, oderFilter, trefferAus, SUCH_SPALTEN } from '../globale-suche'

describe('globale Suche', () => {
  it('Rechte je Rolle', () => {
    expect(bereicheFuerRolle('admin')).toEqual(['kunden', 'baustellen', 'rechnungen'])
    expect(bereicheFuerRolle('disponent')).toEqual(['kunden', 'baustellen', 'rechnungen'])
    expect(bereicheFuerRolle('bauleiter')).toEqual(['baustellen'])
    expect(bereicheFuerRolle('mitarbeiter')).toEqual(['baustellen'])
    expect(bereicheFuerRolle('lager')).toEqual([])
    expect(bereicheFuerRolle('statiker')).toEqual([])
    expect(bereicheFuerRolle(null)).toEqual([])
  })
  it('Suchbegriff bereinigen', () => {
    expect(bereinigeSuchbegriff('  Müller   GmbH ')).toBe('Müller GmbH')
    expect(bereinigeSuchbegriff('a')).toBe('')
    expect(bereinigeSuchbegriff(undefined)).toBe('')
    expect(bereinigeSuchbegriff('x),id.not.is.null,(y')).toBe('x id.not.is.null y')
    expect(bereinigeSuchbegriff('100%_*')).toBe('100')
    expect(bereinigeSuchbegriff('a'.repeat(200)).length).toBe(60)
  })
  it('Filter kodiert den Begriff', () => {
    const f = oderFilter(['name', 'city'], 'Bad Oeynhausen')
    expect(f).toBe('(name.ilike.*Bad%20Oeynhausen*,city.ilike.*Bad%20Oeynhausen*)')
    expect(oderFilter(SUCH_SPALTEN.rechnungen, 'RE-2026')).toContain('invoice_number.ilike.')
  })
  it('Treffer mit Link, ungültige Id fällt weg', () => {
    const id = '7c44dead-83c3-4c2e-becb-dfcc4266a8ec'
    expect(trefferAus('kunden', { id, name: 'Zzz', kundennummer: 'K-1', city: 'Vreden' })).toEqual({ bereich: 'kunden', id, titel: 'Zzz', zusatz: 'K-1 · Vreden', href: `/kunden/${id}` })
    expect(trefferAus('baustellen', { id, name: 'Haus', adresse: '(Adresse nachtragen)' })?.zusatz).toBe('')
    expect(trefferAus('baustellen', { id, name: 'Haus', adresse: 'Weg 1' })?.href).toBe(`/aufmass/cockpit/${id}`)
    expect(trefferAus('rechnungen', { id, invoice_number: 'RE-2026-0001', customer_name: 'Zzz' })?.href).toBe(`/rechnungen/${id}`)
    expect(trefferAus('kunden', { id: 'x', name: 'A' })).toBeNull()
  })
})
