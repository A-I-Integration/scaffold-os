import { describe, it, expect } from 'vitest'
import { kundenAlsCsv, KUNDEN_CSV_KOPF } from '../kunden-csv'

describe('Kunden-CSV', () => {
  it('enthält Kopf, Mobil, Webseite, Branche und Anrede', () => {
    const csv = kundenAlsCsv([{ kundennummer: '10002', name: 'Muster GmbH', anrede: 'Firma', mobil: '0170 1', webseite: 'www.m.de', branche: 'Bau', city: 'Vreden', is_active: true }])
    const [kopf, zeile] = csv.split('\r\n')
    expect(kopf.split(';')).toEqual(KUNDEN_CSV_KOPF)
    const f = zeile.split(';')
    expect(f[0]).toBe('10002'); expect(f[2]).toBe('Firma'); expect(f[9]).toBe('0170 1'); expect(f[11]).toBe('www.m.de'); expect(f[12]).toBe('Bau')
    expect(f[13]).toBe('Gewerblich'); expect(f[14]).toBe('aktiv')
  })
  it('maskiert Semikolon, Anführungszeichen, Zeilenumbrüche und Formeln; Telefonnummern mit + bleiben', () => {
    const csv = kundenAlsCsv([{ name: 'A; "B"\nC', phone: '+49 2564 123', branche: '=SUMME(A1)', kundentyp: 'privat', is_active: false }])
    const z = csv.split('\r\n')[1]
    expect(z).toContain('"A; ""B"" C"')
    expect(z).toContain('+49 2564 123')
    expect(z).toContain("'=SUMME(A1)")
    expect(z).toContain('Privat;inaktiv')
  })
})
