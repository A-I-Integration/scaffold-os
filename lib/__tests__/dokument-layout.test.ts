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

import { fussSpalten as _fussSpalten, STANDARD_LAYOUT as _STD } from '@/lib/dokument-layout'
describe('Briefbogen', () => {
  const cs = { company_name: 'Muster GmbH', street: 'Weg 1', zip: '48691', city: 'Vreden', iban: 'DE00 1', bank_name: 'Bank', bic: 'XX', phone: '123', email: 'a@b.de', steuer_nr: '12/345' }
  it('ist der Standard', () => { expect(_STD.kopf.variante).toBe('briefbogen') })
  it('baut drei Spalten Bank, Anschrift, Kontakt', () => {
    const f = _fussSpalten(_STD, cs)
    expect(f.spalten).toHaveLength(3)
    expect(f.spalten[0]).toContain('IBAN: DE00 1')
    expect(f.spalten[1]).toContain('Steuer-Nr.: 12/345')
    expect(f.spalten[2]).toContain('Telefon: 123')
  })
  it('lässt leere Spalten weg', () => { expect(_fussSpalten(_STD, { company_name: 'X' }).spalten).toHaveLength(1) })
})

describe('Fußzeile mit Registerzeile', () => {
  const firma = { company_name: 'Spanier & Bichler GmbH', street: 'Gewerbegebiet Im Paesch 17 - 18', zip: '54340', city: 'Longuich', bank_name: 'Volksbank Trier', iban: 'DE98 5866', bic: 'GENODED1TVB', bank2_name: 'Sparkasse Trier', bank2_iban: 'DE65 5855', bank2_bic: 'TRISDE55XXX', phone: '06502/994220', fax: '06502/994221', email: 'info@spanier-bichler.de', handelsregister: 'Amtsgericht Wittlich HRB 45152', steuer_nr: '42/658/02498', ust_id: 'DE333017410', steuer_zusatz_label: 'USt-IdNr. Luxemburg', steuer_zusatz_nr: 'LU32370310', geschaeftsfuehrer: 'Jeanette Spanier-Stark u. Sebastian Bichler' }
  const reg = normalisiereLayout({ fuss: { anordnung: 'register' } })
  it('Standard bleibt unverändert und kennt keine Registerzeile', () => {
    expect(STANDARD_LAYOUT.fuss.anordnung).toBe('standard')
    const f = _fussSpalten(_STD, firma)
    expect(f.zeile).toBe('')
    expect(f.spalten[1][0]).toBe('Spanier & Bichler GmbH')
    expect(f.spalten[1]).toContain('USt-IdNr.: DE333017410')
  })
  it('ungültige Anordnung fällt auf Standard zurück', () => { expect(normalisiereLayout({ fuss: { anordnung: 'quatsch' } }).fuss.anordnung).toBe('standard') })
  it('Registerzeile: drei Spalten, Handelsregister, Fax, weitere Steuernummer und Geschäftsführerzeile', () => {
    const f = _fussSpalten(reg, firma)
    expect(f.spalten[0]).toEqual(['Volksbank Trier', 'IBAN: DE98 5866', 'BIC: GENODED1TVB', '', 'Sparkasse Trier', 'IBAN: DE65 5855', 'BIC: TRISDE55XXX'])
    expect(f.spalten[1]).toEqual(['Gewerbegebiet Im Paesch 17 - 18', '54340 Longuich', '', 'Amtsgericht Wittlich HRB 45152', 'Steuer-Nr.: 42/658/02498'])
    expect(f.spalten[2]).toEqual(['Telefon: 06502/994220', 'Fax: 06502/994221', 'E-Mail: info@spanier-bichler.de', '', 'USt-IdNr. Luxemburg: LU32370310'])
    expect(f.zeile).toBe('Geschäftsführer: Jeanette Spanier-Stark u. Sebastian Bichler     USt.ID-Nr.: DE333017410')
    expect(f.frei).toEqual([])
  })
  it('Registerzeile ohne Angaben: keine leeren Zeilen, keine Zeile', () => {
    const f = _fussSpalten(reg, { company_name: 'X', street: 'S 1', zip: '1', city: 'C' })
    expect(f.zeile).toBe('')
    expect(f.spalten).toEqual([['S 1', '1 C']])
  })
  it('abgeschaltete Bausteine fallen auch in der Registerzeile weg', () => {
    const l = normalisiereLayout({ fuss: { anordnung: 'register', steuer: false, bank: false } })
    const f = _fussSpalten(l, firma)
    expect(f.zeile).toBe('Geschäftsführer: Jeanette Spanier-Stark u. Sebastian Bichler')
    expect(f.spalten[0].join(' ')).not.toContain('Steuer-Nr.')
    expect(f.spalten.flat().join(' ')).not.toContain('LU32370310')
  })
})
