import { describe, expect, it } from 'vitest'
import { abstand, aehnlicheKunden, auftraggeberartAus, dubletteText, kundentypFuer, normalisiereName, normalisiereTelefon, type KundeKurz } from '../kunden-dubletten'

const kunden: KundeKurz[] = [
  { id: 'a', name: 'Müller Bau GmbH', email: 'info@mueller-bau.de', phone: '02564 12345', street: 'Hauptstraße 1', zip: '48691', city: 'Vreden', kundennummer: '10001' },
  { id: 'b', name: 'Schmidt & Söhne KG', email: 'buero@schmidt.de', phone: '+49 2564 99887', street: 'Bahnhofstr. 7', zip: '48683', city: 'Ahaus' },
  { id: 'c', name: 'Stadt Vreden', email: null, phone: null, street: 'Burgstraße 14', zip: '48691', city: 'Vreden' },
]

describe('Auftraggeberart', () => {
  it('leitet den Kundentyp ab: nur Privatpersonen sind privat', () => {
    expect(kundentypFuer('privatperson')).toBe('privat')
    expect(kundentypFuer('unternehmen')).toBe('gewerblich')
    expect(kundentypFuer('oeffentlich')).toBe('gewerblich')
  })
  it('ergänzt Bestandskunden ohne Art aus dem Kundentyp', () => {
    expect(auftraggeberartAus(null, 'privat')).toBe('privatperson')
    expect(auftraggeberartAus(undefined, 'gewerblich')).toBe('unternehmen')
    expect(auftraggeberartAus('oeffentlich', 'gewerblich')).toBe('oeffentlich')
    expect(auftraggeberartAus('quatsch', 'privat')).toBe('privatperson')
  })
})

describe('Normalisierung', () => {
  it('entfernt Rechtsformen, Umlaute und Satzzeichen', () => {
    expect(normalisiereName('Müller Bau GmbH')).toBe('mueller bau')
    expect(normalisiereName('Fa. Mueller-Bau GmbH & Co. KG')).toBe('mueller bau')
    expect(normalisiereName('  Schmidt & Söhne KG ')).toBe('schmidt soehne')
  })
  it('vergleicht Telefonnummern nur nach Ziffern, Vorwahl +49 wird zu 0', () => {
    expect(normalisiereTelefon('+49 2564 99887')).toBe('0256499887')
    expect(normalisiereTelefon('0049 (0)2564-99887')).toBe('0256499887')
    expect(normalisiereTelefon('02564/99887')).toBe('0256499887')
    expect(normalisiereTelefon('')).toBe('')
  })
  it('Levenshtein', () => {
    expect(abstand('mueller', 'mueler')).toBe(1)
    expect(abstand('', 'abc')).toBe(3)
    expect(abstand('bau', 'bau')).toBe(0)
  })
})

describe('aehnlicheKunden', () => {
  it('findet den gleichen Namen trotz anderer Schreibweise und Rechtsform', () => {
    const t = aehnlicheKunden({ name: 'Mueller-Bau GmbH & Co. KG' }, kunden)
    expect(t.map((d) => d.kunde.id)).toEqual(['a'])
    expect(t[0].gruende).toEqual(['gleicher Name'])
  })
  it('findet ähnliche Namen (Tippfehler, Teilname)', () => {
    expect(aehnlicheKunden({ name: 'Müler Bau' }, kunden)[0]?.gruende).toContain('ähnlicher Name')
    expect(aehnlicheKunden({ name: 'Schmidt' }, kunden)[0]?.kunde.id).toBe('b')
  })
  it('findet über E-Mail, Telefon und Anschrift, auch bei ganz anderem Namen', () => {
    const t = aehnlicheKunden({ name: 'Neuer Kunde XY', email: 'INFO@mueller-bau.de', phone: '0 25 64 / 1 23 45' }, kunden)
    expect(t[0].kunde.id).toBe('a')
    expect(t[0].gruende).toEqual(['gleiche E-Mail', 'gleiche Telefonnummer'])
    const s = aehnlicheKunden({ name: 'Rathaus', street: 'Burgstr. 14', zip: '48691' }, kunden)
    expect(s[0].kunde.id).toBe('c')
    expect(s[0].gruende).toEqual(['gleiche Anschrift'])
  })
  it('meldet nichts bei zu kurzer Eingabe oder ohne Treffer', () => {
    expect(aehnlicheKunden({ name: 'Mü' }, kunden)).toEqual([])
    expect(aehnlicheKunden({ name: 'Gerüstbau Nordwest', email: 'x@y.de' }, kunden)).toEqual([])
  })
  it('lässt den Kunden selbst beim Bearbeiten außen vor und begrenzt die Liste', () => {
    expect(aehnlicheKunden({ name: 'Müller Bau GmbH' }, kunden, 'a')).toEqual([])
    const viele = Array.from({ length: 12 }, (_, i) => ({ id: `k${i}`, name: 'Test Bau' }))
    expect(aehnlicheKunden({ name: 'Test Bau' }, viele)).toHaveLength(5)
  })
  it('Kurztext', () => {
    expect(dubletteText(aehnlicheKunden({ name: 'Müller Bau' }, kunden)[0])).toBe('Müller Bau GmbH · Nr. 10001 · 48691 Vreden · gleicher Name')
  })
})
