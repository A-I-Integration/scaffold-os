import { describe, it, expect } from 'vitest'
import { istAusgeblendet, KONTAKT_FELDER, ohneKontaktfelder, pruefeSichtbarkeit, normalisiereSichtbarkeit, ausgeblendeteBereiche, einstellbareRollen, sichtbarkeitSpalteFehlt } from '../sichtbarkeit'
import { projektFuerRolle, schreibdatenFuerRolle, siehtPreise } from '../projekt-sicht'

describe('Sichtbarkeit je Betrieb', () => {
  it('ohne Eintrag ist nichts ausgeblendet', () => {
    expect(istAusgeblendet(null, 'preise_margen', 'bauleiter')).toBe(false)
    expect(istAusgeblendet({}, 'preise_margen', 'bauleiter')).toBe(false)
    expect(istAusgeblendet(undefined, 'kundendaten', 'disponent')).toBe(false)
  })
  it('blendet nur die genannte Rolle im genannten Bereich aus', () => {
    const w = { preise_margen: ['bauleiter'] }
    expect(istAusgeblendet(w, 'preise_margen', 'bauleiter')).toBe(true)
    expect(istAusgeblendet(w, 'preise_margen', 'lager')).toBe(false)
    expect(istAusgeblendet(w, 'kundendaten', 'bauleiter')).toBe(false)
  })
  it('der Administrator ist nie ausgeblendet', () => {
    expect(istAusgeblendet({ preise_margen: ['admin'] }, 'preise_margen', 'admin')).toBe(false)
    expect(normalisiereSichtbarkeit({ preise_margen: ['admin', 'bauleiter'] }).preise_margen).toEqual(['bauleiter'])
  })
  it('nicht einstellbare Rollen werden beim Speichern entfernt und beim Lesen ignoriert', () => {
    expect(einstellbareRollen('preise_margen')).toEqual(['bauleiter', 'lager'])
    expect(normalisiereSichtbarkeit({ preise_margen: ['disponent', 'bauleiter', 'bauleiter'] }).preise_margen).toEqual(['bauleiter'])
    expect(istAusgeblendet({ preise_margen: ['disponent'] }, 'preise_margen', 'disponent')).toBe(false)
  })
  it('prüft die Eingabe', () => {
    expect(pruefeSichtbarkeit({ preise_margen: ['bauleiter'] })).toBeNull()
    expect(pruefeSichtbarkeit([])).not.toBeNull()
    expect(pruefeSichtbarkeit({ gehaelter: [] })).not.toBeNull()
    expect(pruefeSichtbarkeit({ preise_margen: 'bauleiter' })).not.toBeNull()
    expect(pruefeSichtbarkeit({ preise_margen: [1] })).not.toBeNull()
  })
  it('listet alle ausgeblendeten Bereiche einer Rolle', () => {
    const w = { preise_margen: ['lager'], kundendaten: ['disponent'], loehne_kosten: ['disponent'] }
    expect(ausgeblendeteBereiche(w, 'disponent')).toEqual(['loehne_kosten', 'kundendaten'])
    expect(ausgeblendeteBereiche(w, 'admin')).toEqual([])
  })
  it('erkennt die fehlende Spalte', () => {
    expect(sichtbarkeitSpalteFehlt('column company_settings.sichtbarkeit does not exist')).toBe(true)
    expect(sichtbarkeitSpalteFehlt('some other error')).toBe(false)
  })
})

describe('Projekt-Sicht mit Betriebs-Einstellung', () => {
  const projekt = { id: 'p1', name: 'X', data: { step1: { a: 1 }, kiResult: { preis: 5, menge: 2 }, angebot: { netto: 100 } }, vorkalkulation: { sollStunden: 10 } }
  it('Bauleitung sieht ohne Einstellung wie bisher alles', () => {
    expect(siehtPreise('bauleiter')).toBe(true)
    expect(projektFuerRolle(projekt, 'bauleiter')).toBe(projekt)
  })
  it('Bauleitung mit Einstellung: keine Preise, keine Vorkalkulation', () => {
    const p = projektFuerRolle(projekt, 'bauleiter', true) as Record<string, unknown>
    expect(p.vorkalkulation).toBeUndefined()
    expect(p.data).toEqual({ step1: { a: 1 }, kiResult: { menge: 2 } })
    expect(p.name).toBe('X')
  })
  it('Mitarbeiter bekommt die Vorkalkulation nie', () => {
    expect((projektFuerRolle(projekt, 'mitarbeiter') as Record<string, unknown>).vorkalkulation).toBeUndefined()
  })
  it('Schreiben: nur mit Preissicht dürfen Angebotsdaten gespeichert werden', () => {
    const d = { step1: { a: 1 }, angebot: { netto: 100 } }
    expect(schreibdatenFuerRolle(d, 'bauleiter')).toBe(d)
    expect(schreibdatenFuerRolle(d, 'bauleiter', true)).not.toHaveProperty('angebot')
  })
  it('Admin ist von der Einstellung nie betroffen', () => {
    expect(projektFuerRolle(projekt, 'admin')).toBe(projekt)
  })
})

describe('Kontaktfelder', () => {
  it('entfernt Telefon, Mobil und E-Mail und lässt den Rest unverändert', () => {
    const z = { id: 'k1', name: 'Muster GmbH', contact_person: 'Frau X', email: 'a@b.de', phone: '1', mobil: '2', street: 'Weg 1' }
    expect(ohneKontaktfelder(z)).toEqual({ id: 'k1', name: 'Muster GmbH', contact_person: 'Frau X', street: 'Weg 1' })
    expect(z.email).toBe('a@b.de') // Original bleibt unverändert
    expect([...KONTAKT_FELDER]).toEqual(['email', 'phone', 'mobil'])
  })
  it('Kundendaten sind nur für die Disposition einstellbar', () => {
    expect(einstellbareRollen('kundendaten')).toEqual(['disponent'])
    expect(istAusgeblendet({ kundendaten: ['disponent'] }, 'kundendaten', 'disponent')).toBe(true)
    expect(istAusgeblendet({ kundendaten: ['bauleiter'] }, 'kundendaten', 'bauleiter')).toBe(false)
  })
})
