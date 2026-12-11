import { describe, it, expect } from 'vitest'
import { bereinigeKundenname } from '../import-kunden'

describe('Kundenname aus der Altsoftware bereinigen', () => {
  it('z.Hd. wird Ansprechpartner', () => {
    expect(bereinigeKundenname('Feldstr. 5\nz.Hd. Frau Pia Root')).toEqual({ name: 'Feldstr. 5', ansprechpartner: 'Frau Pia Root' })
    expect(bereinigeKundenname('Günther u. Käthi Reh GmbH & Co.KG\n\nz.Hd. Herrn Hochmayr')).toEqual({ name: 'Günther u. Käthi Reh GmbH & Co.KG', ansprechpartner: 'Herrn Hochmayr' })
    expect(bereinigeKundenname('Firma X\nzu Händen Frau Y')).toEqual({ name: 'Firma X', ansprechpartner: 'Frau Y' })
  })
  it('mehrere Zeilen werden mit Komma verbunden, Leerzeilen entfallen', () => {
    expect(bereinigeKundenname('Aufsichts-und Dienstleistungsdirektion\nKurfürstliches Palais')).toEqual({ name: 'Aufsichts-und Dienstleistungsdirektion, Kurfürstliches Palais', ansprechpartner: null })
    expect(bereinigeKundenname('Wohntraum Schmiede GmbH\n\n\n\n\n').name).toBe('Wohntraum Schmiede GmbH')
    expect(bereinigeKundenname('Malerbetrieb \nBurkhard Heck').name).toBe('Malerbetrieb, Burkhard Heck')
  })
  it('einzeiliger Name bleibt unverändert; leer bleibt leer', () => {
    expect(bereinigeKundenname('Elisabeth Ambrosius')).toEqual({ name: 'Elisabeth Ambrosius', ansprechpartner: null })
    expect(bereinigeKundenname(null)).toEqual({ name: '', ansprechpartner: null })
    expect(bereinigeKundenname('Thomm\r\nz.Hd. Herrn Mario Weber')).toEqual({ name: 'Thomm', ansprechpartner: 'Herrn Mario Weber' })
  })
})
