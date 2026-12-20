import { describe, expect, it } from 'vitest'
import { emailGueltig, formatiereTelefon, plzGueltig, telefonGueltig, trenneStrasse, verbindeStrasse, vorschlagsliste } from '../kunden-stammdaten'

describe('Straße und Hausnummer', () => {
  it('trennt übliche Schreibweisen', () => {
    expect(trenneStrasse('Hauptstraße 12')).toEqual({ strasse: 'Hauptstraße', hausnummer: '12' })
    expect(trenneStrasse('Hauptstraße 12a')).toEqual({ strasse: 'Hauptstraße', hausnummer: '12a' })
    expect(trenneStrasse('Hauptstraße 12 a')).toEqual({ strasse: 'Hauptstraße', hausnummer: '12 a' })
    expect(trenneStrasse('Bahnhofstr. 7-9')).toEqual({ strasse: 'Bahnhofstr.', hausnummer: '7-9' })
    expect(trenneStrasse('Am Markt 3/1')).toEqual({ strasse: 'Am Markt', hausnummer: '3/1' })
  })
  it('lässt Straßen ohne Nummer und Straßen mit Zahl im Namen in Ruhe', () => {
    expect(trenneStrasse('Ölbachstraße')).toEqual({ strasse: 'Ölbachstraße', hausnummer: '' })
    expect(trenneStrasse('Straße des 17. Juni')).toEqual({ strasse: 'Straße des 17. Juni', hausnummer: '' })
    expect(trenneStrasse('')).toEqual({ strasse: '', hausnummer: '' })
    expect(trenneStrasse(null)).toEqual({ strasse: '', hausnummer: '' })
  })
  it('verbindet wieder', () => {
    expect(verbindeStrasse(' Hauptstraße ', '12 a')).toBe('Hauptstraße 12 a')
    expect(verbindeStrasse('Hauptstraße', '')).toBe('Hauptstraße')
    const r = trenneStrasse('Hauptstraße 12 a')
    expect(verbindeStrasse(r.strasse, r.hausnummer)).toBe('Hauptstraße 12 a')
  })
})

describe('Telefon', () => {
  it('bringt deutsche Nummern in die Form +49 …', () => {
    expect(formatiereTelefon('02564/12345')).toBe('+49 2564 12345')
    expect(formatiereTelefon('02564 - 12345')).toBe('+49 2564 12345')
    expect(formatiereTelefon('+49 (0) 2564 12345')).toBe('+49 2564 12345')
    expect(formatiereTelefon('0049 2564 12345')).toBe('+49 2564 12345')
    expect(formatiereTelefon('+492564 12345')).toBe('+49 2564 12345')
    expect(formatiereTelefon('0170 1234567')).toBe('+49 170 1234567')
    expect(formatiereTelefon('02564 12345-0')).toBe('+49 2564 12345 0')
  })
  it('nimmt das Land des Kunden als Vorwahl', () => {
    expect(formatiereTelefon('0664 1234567', 'Österreich')).toBe('+43 664 1234567')
    expect(formatiereTelefon('26 12 34 56', 'Luxemburg')).toBe('+352 26 12 34 56')
  })
  it('lässt Unbrauchbares und Leeres unverändert', () => {
    expect(formatiereTelefon('')).toBe('')
    expect(formatiereTelefon('nach Absprache')).toBe('nach Absprache')
  })
  it('prüft die Ziffernanzahl', () => {
    expect(telefonGueltig('+49 2564 12345')).toBe(true)
    expect(telefonGueltig('123')).toBe(false)
    expect(telefonGueltig('')).toBe(true)
  })
})

describe('E-Mail und PLZ', () => {
  it('E-Mail formal', () => {
    expect(emailGueltig('info@mueller-bau.de')).toBe(true)
    expect(emailGueltig('info@mueller')).toBe(false)
    expect(emailGueltig('kein mail')).toBe(false)
    expect(emailGueltig('')).toBe(true)
  })
  it('PLZ je Land', () => {
    expect(plzGueltig('48691')).toBe(true)
    expect(plzGueltig('4869')).toBe(false)
    expect(plzGueltig('L-1234', 'Luxemburg')).toBe(true)
    expect(plzGueltig('1234', 'Luxemburg')).toBe(true)
    expect(plzGueltig('1234 AB', 'Niederlande')).toBe(true)
    expect(plzGueltig('12-345', 'Polen')).toBe(true)
    expect(plzGueltig('irgendwas', 'Mongolei')).toBe(true)
    expect(plzGueltig('')).toBe(true)
  })
})

describe('Vorschlagsliste', () => {
  it('vereinigt Vorgabe und Bestand ohne Doppelte, sortiert', () => {
    expect(vorschlagsliste(['Kunde', 'Interessent'], ['kunde', ' Partner ', null, '', 'Partner'])).toEqual(['Interessent', 'Kunde', 'Partner'])
  })
})
