import { describe, it, expect } from 'vitest'
import { pruefeAufgabe, aufgabeStatus, bezugLink, sortiereAufgaben } from '../aufgaben'

const ID = '11111111-1111-4111-8111-111111111111'
describe('Aufgaben', () => {
  it('verlangt einen Titel und prüft Datum und Person', () => {
    expect('fehler' in pruefeAufgabe({ titel: '  ' })).toBe(true)
    expect('fehler' in pruefeAufgabe({ titel: 'x', faellig: '2026-02-30' })).toBe(true)
    expect('fehler' in pruefeAufgabe({ titel: 'x', zugewiesen_an: 'abc' })).toBe(true)
    const r = pruefeAufgabe({ titel: ' Angebot nachfassen ', faellig: '2026-12-10', zugewiesen_an: ID, bezug_art: 'angebot', bezug_label: 'A-1' })
    expect('wert' in r && r.wert.titel).toBe('Angebot nachfassen')
    expect('wert' in r && r.wert.bezug_art).toBe('angebot')
  })
  it('unbekannte Bezugsart wird allgemein', () => {
    const r = pruefeAufgabe({ titel: 'x', bezug_art: 'blabla' })
    expect('wert' in r && r.wert.bezug_art).toBe('allgemein')
  })
  it('Status', () => {
    expect(aufgabeStatus({ erledigt: true, faellig: '2020-01-01' }, '2026-12-04')).toBe('erledigt')
    expect(aufgabeStatus({ erledigt: false, faellig: '2026-12-03' }, '2026-12-04')).toBe('ueberfaellig')
    expect(aufgabeStatus({ erledigt: false, faellig: '2026-12-04' }, '2026-12-04')).toBe('heute')
    expect(aufgabeStatus({ erledigt: false, faellig: null }, '2026-12-04')).toBe('offen')
  })
  it('Links nur für bekannte Seiten', () => {
    expect(bezugLink('anfrage', ID)).toBe(`/externe-anfragen?id=${ID}`)
    expect(bezugLink('angebot', ID)).toBeNull()
    expect(bezugLink('kunde', null)).toBeNull()
  })
  it('Sortierung', () => {
    const s = sortiereAufgaben([{ erledigt: true, faellig: '2026-01-01' }, { erledigt: false, faellig: null }, { erledigt: false, faellig: '2026-12-05' }, { erledigt: false, faellig: '2026-12-01' }])
    expect(s.map((x) => x.faellig)).toEqual(['2026-12-01', '2026-12-05', null, '2026-01-01'])
  })
})
