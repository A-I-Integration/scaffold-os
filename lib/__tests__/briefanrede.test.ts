import { describe, it, expect } from 'vitest'
import { briefanrede, ersetzeStandardAnrede, nachnameVon, STANDARD_BRIEFANREDE } from '../briefanrede'

describe('Briefanrede', () => {
  it('ohne oder mit Anrede „Firma“ bleibt es bei der Standardformel', () => {
    expect(briefanrede({})).toBe(STANDARD_BRIEFANREDE)
    expect(briefanrede({ anrede: 'Firma', ansprechpartner: 'Max Müller' })).toBe(STANDARD_BRIEFANREDE)
    expect(briefanrede({ anrede: 'unbekannt', name: 'Max Müller', kundentyp: 'privat' })).toBe(STANDARD_BRIEFANREDE)
  })
  it('Herr/Frau mit Ansprechpartner: Nachname daraus', () => {
    expect(briefanrede({ anrede: 'Herr', ansprechpartner: 'Max Müller', name: 'Müller Bau GmbH' })).toBe('Sehr geehrter Herr Müller')
    expect(briefanrede({ anrede: 'Frau', ansprechpartner: 'Anna Schulz' })).toBe('Sehr geehrte Frau Schulz')
    expect(briefanrede({ anrede: 'Frau', ansprechpartner: 'Schulz, Anna' })).toBe('Sehr geehrte Frau Schulz')
    expect(briefanrede({ anrede: 'Herr', ansprechpartner: 'Meier' })).toBe('Sehr geehrter Herr Meier')
  })
  it('Privatkunde ohne Ansprechpartner: Nachname aus dem Kundennamen; bei Firmen wird nie geraten', () => {
    expect(briefanrede({ anrede: 'Herr', name: 'Karl Weber', kundentyp: 'privat' })).toBe('Sehr geehrter Herr Weber')
    expect(briefanrede({ anrede: 'Herr', name: 'Weber Gerüstbau GmbH', kundentyp: 'gewerblich' })).toBe(STANDARD_BRIEFANREDE)
  })
  it('Familie, Schreibweisen und fehlender Nachname', () => {
    expect(briefanrede({ anrede: 'Familie', name: 'Hans Becker', kundentyp: 'privat' })).toBe('Sehr geehrte Familie Becker')
    expect(briefanrede({ anrede: ' herr. ', ansprechpartner: 'Max Müller' })).toBe('Sehr geehrter Herr Müller')
    expect(briefanrede({ anrede: 'Herr', name: 'Weber', kundentyp: 'privat' })).toBe(STANDARD_BRIEFANREDE)
  })
  it('nachnameVon und Ersetzen der Standardformel', () => {
    expect(nachnameVon('Dr. Max Mustermann')).toBe('Mustermann')
    expect(nachnameVon('')).toBe('')
    expect(ersetzeStandardAnrede('Sehr geehrte Damen und Herren,\n\nText', 'Sehr geehrte Frau Schulz')).toBe('Sehr geehrte Frau Schulz,\n\nText')
    expect(ersetzeStandardAnrede('Sehr geehrte Damen und Herren,\n\nText', STANDARD_BRIEFANREDE)).toBe('Sehr geehrte Damen und Herren,\n\nText')
  })
})
