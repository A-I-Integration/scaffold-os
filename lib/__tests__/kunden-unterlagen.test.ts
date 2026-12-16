import { describe, it, expect } from 'vitest'
import { bereinigeDateiname, bezeichnungAusDatei, contentTypeFuer, endungVon, pruefeUnterlage, UNTERLAGEN_MAX_BYTES } from '../kunden-unterlagen'

describe('Unterlagen je Kunde', () => {
  it('prüft Format und Größe', () => {
    expect(pruefeUnterlage('ANV Schulung.pdf', 9_000_000)).toBeNull()
    expect(pruefeUnterlage('x.exe', 100)).toMatch(/Format/)
    expect(pruefeUnterlage('x.pdf', 0)).toMatch(/leer/)
    expect(pruefeUnterlage('x.pdf', UNTERLAGEN_MAX_BYTES + 1)).toMatch(/50 MB/)
  })
  it('bereinigt Dateinamen und erkennt Endungen', () => {
    expect(bereinigeDateiname('C:\\temp\\../a/Regeln.PDF')).toBe('Regeln.PDF')
    expect(endungVon('Regeln.PDF')).toBe('pdf')
    expect(contentTypeFuer('a.docx')).toContain('wordprocessingml')
  })
  it('macht aus dem Dateinamen eine Bezeichnung', () => {
    expect(bezeichnungAusDatei('HSE_Mindestanforderungen.pdf')).toBe('HSE Mindestanforderungen')
  })
})
