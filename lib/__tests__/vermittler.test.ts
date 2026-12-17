import { describe, it, expect } from 'vitest'
import { pruefeVermittler, vermittlerLabel, UUID } from '../vermittler'
import { LEERE_VERMITTLER_WAHL, pruefeVermittlerWahl } from '../vermittler-client'

const ok = { art: 'architekt', name: ' Büro Muster ', ansprechpartner: 'A. Beispiel', email: 'info@muster.de', phone: '0681 1', zip: '66119' }

describe('pruefeVermittler', () => {
  it('nimmt gültige Eingabe an und trimmt', () => {
    const r = pruefeVermittler(ok)
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.zeile.name).toBe('Büro Muster'); expect(r.zeile.street).toBeNull(); expect(r.zeile.art).toBe('architekt') }
  })
  it('lehnt unbekannte Art, leeren Namen und kaputte E-Mail ab', () => {
    expect(pruefeVermittler({ ...ok, art: 'maler' }).ok).toBe(false)
    expect(pruefeVermittler({ ...ok, name: '  ' }).ok).toBe(false)
    expect(pruefeVermittler({ ...ok, email: 'kein-mail' }).ok).toBe(false)
  })
  it('erlaubt leere E-Mail und kürzt zu lange Texte', () => {
    const r = pruefeVermittler({ ...ok, email: '', notiz: 'x'.repeat(5000) })
    expect(r.ok && r.zeile.email).toBeNull()
    expect(r.ok && r.zeile.notiz?.length).toBe(1000)
  })
  it('Label und UUID', () => {
    expect(vermittlerLabel({ name: 'Büro Muster', art: 'behoerde' })).toBe('Büro Muster (Behörde)')
    expect(UUID.test('11111111-1111-4111-8111-111111111111')).toBe(true)
    expect(UUID.test('x')).toBe(false)
  })
})

describe('pruefeVermittlerWahl', () => {
  it('Kunde selbst braucht nichts', () => { expect(pruefeVermittlerWahl(LEERE_VERMITTLER_WAHL())).toBeNull() })
  it('vorhanden ohne Auswahl und neu ohne Namen sind Fehler', () => {
    expect(pruefeVermittlerWahl({ ...LEERE_VERMITTLER_WAHL(), modus: 'vorhanden' })).toMatch(/auswählen/)
    expect(pruefeVermittlerWahl({ ...LEERE_VERMITTLER_WAHL(), modus: 'neu' })).toMatch(/Namen/)
    expect(pruefeVermittlerWahl({ ...LEERE_VERMITTLER_WAHL(), modus: 'vorhanden', id: 'abc' })).toBeNull()
  })
})
