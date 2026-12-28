import { describe, it, expect } from 'vitest'
import { findeBaustelle, ordneNummerZu, pruefeAnruf } from '@/lib/telefon-anruf'

const jetzt = '2026-12-22T08:00:00.000Z'

describe('pruefeAnruf', () => {
  it('verlangt eine Kennung', () => {
    expect(pruefeAnruf({}, jetzt)).toHaveProperty('fehler')
  })
  it('setzt unbekannte Werte auf sichere Vorgaben', () => {
    const p = pruefeAnruf({ extern_id: 'a', anliegen: 'x', dringlichkeit: 'y', dauer_sek: -1 }, jetzt)
    expect(p).toMatchObject({ wert: { anliegen: 'sonstiges', dringlichkeit: 'normal', dauer_sek: null, begonnen_am: jetzt } })
  })
  it('speichert bei Mitarbeiter-Anrufen keinen Inhalt', () => {
    const p = pruefeAnruf({ extern_id: 'a', anliegen: 'mitarbeiter', zusammenfassung: 'geheim', adresse: 'x' }, jetzt)
    expect(p).toMatchObject({ wert: { zusammenfassung: 'Rückruf erbeten.', baustelle_adresse: null } })
  })
})

describe('ordneNummerZu', () => {
  const kunden = [{ id: 'k1', phone: '+49 2564 12345' }, { id: 'k2', mobil: '0171 999999' }]
  it('findet genau einen Kunden trotz anderer Schreibweise', () => {
    expect(ordneNummerZu('02564/12345', kunden, [])).toEqual({ art: 'kunde', customer_id: 'k1', kontakt_id: null })
  })
  it('findet den Ansprechpartner', () => {
    expect(ordneNummerZu('0160 5555555', kunden, [{ id: 'a1', customer_id: 'k2', phone: '01605555555' }])).toEqual({ art: 'kunde', customer_id: 'k2', kontakt_id: 'a1' })
  })
  it('entscheidet bei mehreren Kunden nicht selbst', () => {
    expect(ordneNummerZu('02564 12345', kunden, [{ id: 'a', customer_id: 'k2', phone: '02564 12345' }])).toEqual({ art: 'mehrere' })
  })
  it('unterscheidet unbekannt und ohne Nummer', () => {
    expect(ordneNummerZu('030 1234567', kunden, [])).toEqual({ art: 'unbekannt' })
    expect(ordneNummerZu(null, kunden, [])).toEqual({ art: 'ohne_nummer' })
  })
})

describe('findeBaustelle', () => {
  const p = [{ id: 'p1', adresse: 'Musterstraße 1, Ort' }, { id: 'p12', adresse: 'Musterstr. 12, Ort' }]
  it('verwechselt Hausnummer 1 nicht mit 12', () => {
    expect(findeBaustelle('Musterstr. 1', p)).toBe('p1')
  })
  it('ohne Hausnummer keine Zuordnung', () => {
    expect(findeBaustelle('Musterstraße', p)).toBeNull()
  })
})
