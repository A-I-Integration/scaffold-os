import { describe, it, expect } from 'vitest'
import { steuerZeile, bank2Zeile, zusatzSpalteFehlt, ohneZusatz } from '@/lib/firma-zusatz'

describe('Weitere Steuernummer und zweite Bank in der Fußzeile', () => {
  it('ohne Zusatz bleibt die Steuerzeile wie bisher', () => {
    expect(steuerZeile({ steuer_nr: '12/345/67890', ust_id: 'DE123456789' })).toBe('Steuer-Nr. 12/345/67890 • USt-IdNr. DE123456789')
    expect(steuerZeile({ ust_id: 'DE123456789' })).toBe('USt-IdNr. DE123456789')
    expect(steuerZeile(null)).toBe('')
  })
  it('weitere Nummer mit eigener Bezeichnung steht dahinter', () => {
    expect(steuerZeile({ steuer_nr: '12/345/67890', steuer_zusatz_label: 'USt-IdNr. Luxemburg', steuer_zusatz_nr: ' LU12345678 ' })).toBe('Steuer-Nr. 12/345/67890 • USt-IdNr. Luxemburg LU12345678')
    expect(steuerZeile({ steuer_zusatz_nr: 'LU12345678' })).toBe('Weitere Steuer-Nr. LU12345678')
    expect(steuerZeile({ steuer_nr: '1', steuer_zusatz_label: 'USt-IdNr. Luxemburg' })).toBe('Steuer-Nr. 1') // Bezeichnung ohne Nummer zählt nicht
  })
  it('zweite Bank nur mit IBAN', () => {
    expect(bank2Zeile({ bank2_name: 'Musterbank Luxemburg', bank2_iban: 'LU28 0019 4006 4475 0000', bank2_bic: 'BCEELULL' })).toBe('Musterbank Luxemburg • IBAN LU28 0019 4006 4475 0000 • BIC BCEELULL')
    expect(bank2Zeile({ bank2_iban: 'LU28 0019 4006 4475 0000', bank2_bic: 'BCEELULL' }, ' • ', false)).toBe('IBAN LU28 0019 4006 4475 0000')
    expect(bank2Zeile({ bank2_name: 'Musterbank' })).toBe('')
    expect(bank2Zeile(undefined)).toBe('')
  })
  it('fehlende Spalte wird erkannt; dann wird ohne die neuen Felder gespeichert', () => {
    expect(zusatzSpalteFehlt(`{"code":"PGRST204","message":"Could not find the 'bank2_iban' column of 'company_settings' in the schema cache"}`)).toBe(true)
    expect(zusatzSpalteFehlt('duplicate key value violates unique constraint')).toBe(false)
    expect(ohneZusatz({ company_name: 'A', bank2_iban: 'x', steuer_zusatz_nr: 'y', iban: 'z' })).toEqual({ company_name: 'A', iban: 'z' })
  })
})
