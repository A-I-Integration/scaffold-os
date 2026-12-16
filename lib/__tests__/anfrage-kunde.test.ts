import { describe, it, expect } from 'vitest'
import { neuerKundeDaten } from '../anfrage-kunde'
import { LEERER_KONTAKT } from '../kunden-kontakte'

const firma = (o: Partial<{ name: string; email: string; phone: string }> = {}) => ({ name: 'Zeller Bäderbau GmbH', email: '', phone: '', ...o })

describe('neuerKundeDaten', () => {
  it('Firma ohne Ansprechpartner: kein Kontakt', () => {
    const r = neuerKundeDaten(firma({ email: 'info@zeller.de', phone: '0731' }), LEERER_KONTAKT())
    expect(r).toEqual({ kunde: { name: 'Zeller Bäderbau GmbH', contact_person: null, email: 'info@zeller.de', phone: '0731', street: null, zip: null, city: null, kundentyp: 'gewerblich' }, kontakt: null })
  })
  it('Ansprechpartner wird als eigener Kontakt zurückgegeben', () => {
    const r = neuerKundeDaten(firma({ email: 'info@zeller.de' }), { ...LEERER_KONTAKT(), name: ' Benedict Czaia ', email: 'bf@zeller.de', bezeichnung: 'Baustellenkoordinator' })
    expect('kunde' in r && r.kunde.contact_person).toBe('Benedict Czaia')
    expect('kontakt' in r && r.kontakt).toMatchObject({ name: 'Benedict Czaia', email: 'bf@zeller.de', bezeichnung: 'Baustellenkoordinator' })
    expect('kunde' in r && r.kunde.email).toBe('info@zeller.de')
  })
  it('ohne Firmen-E-Mail und -Telefon gelten die des Ansprechpartners auch beim Kunden', () => {
    const r = neuerKundeDaten(firma(), { ...LEERER_KONTAKT(), name: 'Anna', email: 'a@zeller.de', phone: '0170' })
    expect('kunde' in r && r.kunde).toMatchObject({ email: 'a@zeller.de', phone: '0170' })
  })
  it('Fehler: Firma ohne Namen, Ansprechpartner ohne Namen, ungültige E-Mail', () => {
    expect(neuerKundeDaten(firma({ name: '  ' }), LEERER_KONTAKT())).toHaveProperty('fehler')
    expect(neuerKundeDaten(firma(), { ...LEERER_KONTAKT(), phone: '0170' })).toEqual({ fehler: 'Bitte beim Ansprechpartner den Namen eintragen.' })
    expect(neuerKundeDaten(firma({ email: 'kaputt' }), LEERER_KONTAKT())).toHaveProperty('fehler')
    expect(neuerKundeDaten(firma(), { ...LEERER_KONTAKT(), name: 'Anna', email: 'kaputt' })).toHaveProperty('fehler')
  })
})

describe('Anschrift des neuen Kunden', () => {
  it('Straße, PLZ und Ort werden beim Kunden hinterlegt', () => {
    const r = neuerKundeDaten({ name: 'Trevera Immobilien GmbH', email: '', phone: '', street: ' St. Margarethenstr. 3 ', zip: '54344', city: 'Kenn' }, LEERER_KONTAKT())
    expect(r).toMatchObject({ kunde: { street: 'St. Margarethenstr. 3', zip: '54344', city: 'Kenn' } })
  })
  it('ungültige PLZ wird abgelehnt', () => {
    expect(neuerKundeDaten({ name: 'X', email: '', phone: '', zip: '54$44' }, LEERER_KONTAKT())).toEqual({ fehler: 'Die Postleitzahl der Firma ist ungültig.' })
  })
})

describe('Kundentyp des neuen Kunden', () => {
  it('ohne Häkchen gewerblich, mit Häkchen privat', () => {
    expect(neuerKundeDaten({ name: 'X', email: '', phone: '' }, LEERER_KONTAKT())).toMatchObject({ kunde: { kundentyp: 'gewerblich' } })
    expect(neuerKundeDaten({ name: 'X', email: '', phone: '', privat: true }, LEERER_KONTAKT())).toMatchObject({ kunde: { kundentyp: 'privat' } })
  })
})
