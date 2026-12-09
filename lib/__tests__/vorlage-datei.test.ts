import { describe, it, expect } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { textAusDocx, textAusDocxXml, textAusPdfSeiten } from '../vorlage-datei'

const xml = (inner: string) => `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${inner}</w:body></w:document>`
describe('Text aus Dateien für Vorlagen', () => {
  it('Absätze, Tabs, Umbrüche und Entities aus Word', () => {
    const t = textAusDocxXml(xml('<w:p><w:r><w:t>Arbeitsvertrag</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">zwischen A &amp; B</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>x</w:t></w:r><w:r><w:br/></w:r><w:r><w:t>Zeile</w:t></w:r></w:p>'))
    expect(t).toBe('Arbeitsvertrag\nzwischen A & B\tx\nZeile')
  })
  it('leere Absätze werden zu höchstens einer Leerzeile', () => {
    expect(textAusDocxXml(xml('<w:p><w:r><w:t>a</w:t></w:r></w:p><w:p/><w:p/><w:p/><w:p><w:r><w:t>b</w:t></w:r></w:p>'))).toBe('a\n\nb')
  })
  it('liest eine echte docx-Zip-Struktur', () => {
    const z = zipSync({ 'word/document.xml': strToU8(xml('<w:p><w:r><w:t>Hallo</w:t></w:r></w:p>')) })
    expect(textAusDocx(z)).toBe('Hallo')
  })
  it('meldet verständlich, wenn es keine docx ist', () => {
    expect(() => textAusDocx(strToU8('kein zip'))).toThrow(/Word-Datei/)
  })
  it('PDF: Zellen einer Zeile nach x sortiert, Seiten durch Leerzeile getrennt', () => {
    const s = textAusPdfSeiten([[{ y: 2, zellen: [{ x: 50, s: 'Welt' }, { x: 10, s: 'Hallo' }] }], [{ y: 1, zellen: [{ x: 1, s: 'Seite 2' }] }]])
    expect(s).toBe('Hallo Welt\n\nSeite 2')
  })
})
