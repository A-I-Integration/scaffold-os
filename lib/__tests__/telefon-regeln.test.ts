import { describe, it, expect } from 'vitest'
import { STANDARD_REGELN, FESTE_REGELN, baueAnweisung, begruessungFuer, istBuerozeit, leseRegeln, pruefeRegeln } from '@/lib/telefon-regeln'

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
    expect(begruessungFuer(STANDARD_REGELN, 'Gerüstbau Muster')).toContain('bei Gerüstbau Muster.')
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
})
