import { describe, it, expect } from 'vitest'
import { pruefeFreimeldung, statusWechsel, mitAbmeldung, abbauAufgabeText } from '../freimeldung'

const v = { aktiv: true, beginn: '2026-11-01', freiTage: 28, intervall: 'woche', preis: 120, abrechnung: 'im_voraus', teilabbauten: [] }

describe('Freimeldung über den QR-Code', () => {
  it('nimmt eine gültige Eingabe an und kürzt Texte', () => {
    const r = pruefeFreimeldung({ name: '  T. Müller ', bereich: '', frei_ab: '2026-12-20', bemerkung: 'Bitte\nvormittags' }, '2026-12-08')
    expect(r).toEqual({ ok: true, wert: { name: 'T. Müller', bereich: null, frei_ab: '2026-12-20', bemerkung: 'Bitte vormittags' } })
  })
  it('lehnt fehlenden Namen, fehlendes, vergangenes und zu fernes Datum ab', () => {
    expect(pruefeFreimeldung({ name: 'A', frei_ab: '2026-12-20' }, '2026-12-08').ok).toBe(false)
    expect(pruefeFreimeldung({ name: 'Müller' }, '2026-12-08').ok).toBe(false)
    expect(pruefeFreimeldung({ name: 'Müller', frei_ab: '2026-12-07' }, '2026-12-08').ok).toBe(false)
    expect(pruefeFreimeldung({ name: 'Müller', frei_ab: '2029-01-01' }, '2026-12-08').ok).toBe(false)
    expect(pruefeFreimeldung({ name: 'Müller', frei_ab: '2026-12-08' }, '2026-12-08').ok).toBe(true)
    expect(pruefeFreimeldung(null, '2026-12-08').ok).toBe(false)
  })
  it('nur neue Freimeldungen werden bestätigt oder abgelehnt', () => {
    expect(statusWechsel('neu', 'bestaetigt')).toEqual({ ok: true })
    expect(statusWechsel('neu', 'abgelehnt')).toEqual({ ok: true })
    expect(statusWechsel('bestaetigt', 'abgelehnt').ok).toBe(false)
    expect(statusWechsel('neu', 'neu').ok).toBe(false)
  })
  it('Abmeldung in die Vorhaltung: nur gesamtes Gerüst, nur mit Vereinbarung, nie überschreiben', () => {
    const r = mitAbmeldung({ vorhaltung: v }, { bereich: null, frei_ab: '2026-12-20' })
    expect('vorhaltung' in r && r.vorhaltung).toMatchObject({ beginn: '2026-11-01', preis: 120, abbauAbmeldung: '2026-12-20' })
    expect('hinweis' in mitAbmeldung({ vorhaltung: v }, { bereich: 'Nordseite', frei_ab: '2026-12-20' })).toBe(true)
    expect('hinweis' in mitAbmeldung({}, { bereich: null, frei_ab: '2026-12-20' })).toBe(true)
    expect('hinweis' in mitAbmeldung({ vorhaltung: { ...v, abbauAbmeldung: '2026-12-15' } }, { bereich: null, frei_ab: '2026-12-20' })).toBe(true)
  })
  it('Aufgabe für die Disposition: gesamtes Gerüst oder Bereich, mit Bemerkung', () => {
    expect(abbauAufgabeText({ name: 'T. Müller', bereich: null, frei_ab: '2026-12-20', bemerkung: null })).toBe('Abbau planen: gesamtes Gerüst frei ab 20.12.2026 (Freimeldung von T. Müller).')
    expect(abbauAufgabeText({ name: 'T. Müller', bereich: 'Nordseite', frei_ab: '2026-12-20', bemerkung: 'Bitte vormittags' })).toBe('Abbau planen: Bereich „Nordseite“ frei ab 20.12.2026 (Freimeldung von T. Müller). Bemerkung: Bitte vormittags')
  })
})
