import { describe, it, expect } from 'vitest'
import { normalisiereLayout, STANDARD_LAYOUT, agbFuer, pflichtHinweise, hexZuRgb, fussZeilen, LIMITS, dateiArt } from '../dokument-layout'

describe('Dokumenten-Layout', () => {
  it('leere/ungültige Eingabe → Standard', () => {
    expect(normalisiereLayout(null)).toEqual(STANDARD_LAYOUT)
    expect(normalisiereLayout('x')).toEqual(STANDARD_LAYOUT)
    expect(normalisiereLayout({ farbe: 'rot', logo: { position: 'oben', hoeheMm: 'x' } })).toEqual(STANDARD_LAYOUT)
  })
  it('Werte werden begrenzt und bereinigt', () => {
    const l = normalisiereLayout({ farbe: '#ABCDEF', logo: { hoeheMm: 999, position: 'rechts', pfad: 'firma/logo-1.png' }, fuss: { freitext: 'x'.repeat(999) } })
    expect(l.farbe).toBe('#abcdef'); expect(l.logo.hoeheMm).toBe(LIMITS.hoeheMax); expect(l.logo.position).toBe('rechts'); expect(l.fuss.freitext).toHaveLength(LIMITS.fussText)
  })
  it('Pfade nur unter firma/ und ohne ..', () => {
    expect(normalisiereLayout({ logo: { pfad: '../geheim.png' } }).logo.pfad).toBeNull()
    expect(normalisiereLayout({ logo: { pfad: 'projekt/x.png' } }).logo.pfad).toBeNull()
    expect(normalisiereLayout({ logo: { pfad: 'firma/a..b.png' } }).logo.pfad).toBeNull()
    expect(normalisiereLayout({ logo: { pfad: 'firma/logo.png' } }).logo.pfad).toBe('firma/logo.png')
  })
  it('AGB-Modus ohne Inhalt → aus; pro Dokumentart steuerbar', () => {
    expect(normalisiereLayout({ agb: { modus: 'pdf' } }).agb.modus).toBe('aus')
    expect(normalisiereLayout({ agb: { modus: 'text', text: '  ' } }).agb.modus).toBe('aus')
    const l = normalisiereLayout({ agb: { modus: 'text', text: '§ 1 …', fuer: { angebot: false } } })
    expect(agbFuer(l, 'rechnung')).toBe('text'); expect(agbFuer(l, 'angebot')).toBeNull(); expect(agbFuer(null, 'rechnung')).toBeNull()
    expect(agbFuer(normalisiereLayout({ agb: { modus: 'pdf', pdfPfad: 'firma/agb.pdf' } }), 'angebot')).toBe('pdf')
  })
  it('Pflichthinweise', () => {
    const l = normalisiereLayout({ fuss: { steuer: false, bank: false } })
    const h = pflichtHinweise(l, { steuer_nr: '1', iban: 'DE1' })
    expect(h.some((x) => x.includes('§ 14'))).toBe(true); expect(h.some((x) => x.includes('Bank'))).toBe(true)
    expect(pflichtHinweise(STANDARD_LAYOUT, { steuer_nr: '1' })).toEqual([])
  })
  it('Farbe und Fußzeilen', () => {
    expect(hexZuRgb('#1e3a8a')).toEqual([30, 58, 138]); expect(hexZuRgb('kaputt')).toEqual([30, 58, 138])
    const z = fussZeilen(normalisiereLayout({ fuss: { kontakt: false, freitext: 'Zeile A\n\nZeile B' } }), { company_name: 'F', street: 'S 1', zip: '1', city: 'C', iban: 'DE1' })
    expect(z[0]).toBe('F • S 1, 1 C'); expect(z).toContain('IBAN DE1'); expect(z.slice(-2)).toEqual(['Zeile A', 'Zeile B'])
  })
  it('Dateityp am Inhalt', () => {
    expect(dateiArt(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('png')
    expect(dateiArt(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg')
    expect(dateiArt(new TextEncoder().encode('%PDF-1.7 x'))).toBe('pdf')
    expect(dateiArt(new TextEncoder().encode('<script>alert(1)</script>'))).toBeNull()
  })
})
