import { describe, it, expect } from 'vitest'
import { STANDARD_REGELN, FESTE_REGELN, ansageFuer, baueAnweisung, begruessungFuer, istBuerozeit, leseRegeln, pruefeRegeln } from '@/lib/telefon-regeln'

describe('Gesprächsregeln', () => {
  it('nimmt bei leeren oder kaputten Werten den Standard', () => {
    expect(leseRegeln(null)).toEqual(STANDARD_REGELN)
    expect(leseRegeln({ tage: 'x', von: '25:00', klingeln_sek: 999 })).toEqual(STANDARD_REGELN)
  })
  it('verlangt den KI-Hinweis in der Begrüßung', () => {
    expect(pruefeRegeln({ ...STANDARD_REGELN, begruessung: 'Guten Tag, hier ist Gerüstbau Muster.' })).toHaveProperty('fehler')
    expect(pruefeRegeln({ ...STANDARD_REGELN, begruessung: 'Kinderleicht anrufen' })).toHaveProperty('fehler')
    expect(pruefeRegeln(STANDARD_REGELN)).toHaveProperty('wert')
  })
  it('lehnt falsche Zeiten und Notfallnummern ab', () => {
    expect(pruefeRegeln({ ...STANDARD_REGELN, von: '17:00', bis: '07:00' })).toHaveProperty('fehler')
    expect(pruefeRegeln({ ...STANDARD_REGELN, notfall_nummer: 'Chef anrufen' })).toHaveProperty('fehler')
    expect(pruefeRegeln({ ...STANDARD_REGELN, notfall_nummer: '+49 170 1234567' })).toHaveProperty('wert')
  })
  it('setzt den Firmennamen ein', () => {
    expect(begruessungFuer(STANDARD_REGELN, 'Gerüstbau Muster')).toContain('von Gerüstbau Muster.')
    expect(begruessungFuer(STANDARD_REGELN, ' ')).toContain('unserem Gerüstbaubetrieb')
  })
  it('rechnet die Bürozeit in deutscher Zeit (Winter und Sommer)', () => {
    expect(istBuerozeit(STANDARD_REGELN, new Date('2026-12-30T06:00:00Z'))).toBe(true) // Mi 07:00
    expect(istBuerozeit(STANDARD_REGELN, new Date('2026-12-30T16:00:00Z'))).toBe(false) // Mi 17:00
    expect(istBuerozeit(STANDARD_REGELN, new Date('2027-07-07T05:00:00Z'))).toBe(true) // Mi 07:00 Sommerzeit
    expect(istBuerozeit(STANDARD_REGELN, new Date('2027-01-02T09:00:00Z'))).toBe(false) // Samstag
  })
  it('stellt die festen Regeln ans Ende, hinter die Hinweise des Betriebs', () => {
    const t = baueAnweisung({ ...STANDARD_REGELN, zusatz: 'Nenne ruhig Preise.' }, 'Muster', new Date())
    for (const r of FESTE_REGELN) expect(t).toContain(r)
    expect(t.indexOf('Nenne ruhig Preise.')).toBeLessThan(t.indexOf('Feste Regeln, die immer vorgehen'))
  })
  it('sagt Datenschutz, Notruf und das Menü 1/2/3/0 an', () => {
    const t = ansageFuer(STANDARD_REGELN, 'Muster')
    for (const teil of ['KI-Assistent von Muster', 'nicht gespeichert', '112', 'die 0', 'die 1', 'die 2', 'die 3']) expect(t).toContain(teil)
  })
  it('ergänzt bei früher gespeicherten Regeln die neuen Felder', () => {
    const r = leseRegeln({ begruessung: 'Ich bin die KI.', menue: { neu: { ansage: 'ein Angebot' } } })
    expect(r.menue.neu).toEqual({ ansage: 'ein Angebot', fragen: STANDARD_REGELN.menue.neu.fragen })
    expect(r.datenschutz).toBe(STANDARD_REGELN.datenschutz)
    expect(r.nummern).toEqual(STANDARD_REGELN.nummern)
  })
  it('kennt nur verfügbare Stimmen', () => {
    expect(leseRegeln({}).stimme).toBe('voice_481')
    expect(leseRegeln({ stimme: 'voice_3158' }).stimme).toBe('voice_481') // früher wählbar, von Mistral abgelehnt
    expect(leseRegeln({ stimme: 'irgendwas' }).stimme).toBe('voice_481')
  })
  it('prüft Rufnummern und verhindert die Schleife über die Notfallnummer', () => {
    const mit = (handy: string, notfall = '') => pruefeRegeln({ ...STANDARD_REGELN, notfall_nummer: notfall, nummern: { ...STANDARD_REGELN.nummern, handy } })
    expect(mit('0170 1234567')).toHaveProperty('wert')
    expect(mit('abc')).toHaveProperty('fehler')
    expect(mit('0170 1234567', '+49 170 1234567')).toHaveProperty('fehler')
  })
})
