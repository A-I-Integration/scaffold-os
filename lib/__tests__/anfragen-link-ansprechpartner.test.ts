import { describe, it, expect } from 'vitest'
import { pruefeLinkAnsprechpartner, kundeFuerPortal } from '../anfragen'

describe('Portal-Link mit eigenem Ansprechpartner', () => {
  it('leer = kein eigener Ansprechpartner', () => {
    expect(pruefeLinkAnsprechpartner({})).toEqual({ wert: { ansprechpartner: null, ansprechpartner_email: null, ansprechpartner_telefon: null }, gesetzt: false })
    expect(pruefeLinkAnsprechpartner({ ansprechpartner: '  ', ansprechpartner_email: '', ansprechpartner_telefon: ' ' })).toMatchObject({ gesetzt: false })
  })
  it('nimmt Name, E-Mail und Telefon, trimmt und kürzt', () => {
    const r = pruefeLinkAnsprechpartner({ ansprechpartner: '  Dominik Beispiel ', ansprechpartner_email: ' dominik@kunde.de ', ansprechpartner_telefon: '0171 123' })
    expect(r).toEqual({ wert: { ansprechpartner: 'Dominik Beispiel', ansprechpartner_email: 'dominik@kunde.de', ansprechpartner_telefon: '0171 123' }, gesetzt: true })
    const lang = pruefeLinkAnsprechpartner({ ansprechpartner: 'x'.repeat(300) })
    expect('wert' in lang && lang.wert.ansprechpartner).toHaveLength(100)
  })
  it('lehnt ungültige E-Mail ab und verlangt den Namen, wenn E-Mail oder Telefon da sind', () => {
    expect('fehler' in pruefeLinkAnsprechpartner({ ansprechpartner: 'D', ansprechpartner_email: 'keine-mail' })).toBe(true)
    expect('fehler' in pruefeLinkAnsprechpartner({ ansprechpartner_email: 'd@kunde.de' })).toBe(true)
    expect('fehler' in pruefeLinkAnsprechpartner({ ansprechpartner_telefon: '0171' })).toBe(true)
  })
  const kunde = { name: 'Bau AG', contact_person: 'Zentrale', email: 'info@bau.de', phone: '0211 1' }
  it('Vorbelegung: ohne eigenen Ansprechpartner wie bisher aus den Kundendaten', () => {
    expect(kundeFuerPortal(kunde, null)).toEqual({ name: 'Bau AG', ansprechpartner: 'Zentrale', email: 'info@bau.de', telefon: '0211 1' })
    expect(kundeFuerPortal(kunde, { ansprechpartner: null, ansprechpartner_email: null, ansprechpartner_telefon: null })).toMatchObject({ email: 'info@bau.de' })
    expect(kundeFuerPortal(null, null)).toBeNull()
  })
  it('Vorbelegung: der Ansprechpartner des Links ersetzt Name, E-Mail und Telefon, die Firma bleibt; keine Firmen-Mail als Rückfall', () => {
    expect(kundeFuerPortal(kunde, { ansprechpartner: 'Dominik', ansprechpartner_email: 'dominik@bau.de', ansprechpartner_telefon: '0171' })).toEqual({ name: 'Bau AG', ansprechpartner: 'Dominik', email: 'dominik@bau.de', telefon: '0171' })
    expect(kundeFuerPortal(kunde, { ansprechpartner: 'Dominik', ansprechpartner_email: null, ansprechpartner_telefon: null })).toMatchObject({ ansprechpartner: 'Dominik', email: null, telefon: null })
  })
  it('allgemeiner Link (ohne Kunde) mit Ansprechpartner wird vorbelegt', () => {
    expect(kundeFuerPortal(null, { ansprechpartner: 'Dominik', ansprechpartner_email: 'dominik@bau.de', ansprechpartner_telefon: null })).toEqual({ name: null, ansprechpartner: 'Dominik', email: 'dominik@bau.de', telefon: null })
  })
})
