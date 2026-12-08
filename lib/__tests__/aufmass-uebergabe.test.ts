import { describe, it, expect } from 'vitest'
import { uebergabeStand, uebernimmUebergabe } from '../aufmass-uebergabe'
import { leseAbschnitt } from '../aufmass-bauabschnitte'

const s2 = { laenge: '10', hoehe: '6', bauabschnittHaupt: 'BA 1', standHaupt: 'gelb', abschnitte: [{ bezeichnung: 'Hof', laenge: '8', hoehe: '5' }] }
const alles = { datumEintragen: true, beginnSetzen: true, fassadenGruen: true }

describe('Übergabe mit Vorhaltung und Ampel verbinden', () => {
  it('ohne Vereinbarung: Stand leer, Beginn frei', () => {
    expect(uebergabeStand({})).toEqual({ uebergabeDatum: '', beginn: '', abbauAbmeldung: '', abbauFreigabe: '', abbauDatum: '', beginnFrei: true })
  })
  it('übernimmt Datum, Beginn und setzt alle Fassaden grün; Maße und Bauabschnitt bleiben', () => {
    const r = uebernimmUebergabe({ step2: s2 }, '2026-12-10', alles, 2)
    if ('fehler' in r) throw new Error(r.fehler)
    expect(r.vorhaltung).toMatchObject({ aktiv: false, beginn: '2026-12-10', uebergabeDatum: '2026-12-10', preis: 0 })
    expect(leseAbschnitt(r.step2, 0)).toEqual({ bauabschnitt: 'BA 1', stand: 'gruen' })
    expect(leseAbschnitt(r.step2, 1).stand).toBe('gruen')
    expect(r.step2?.laenge).toBe('10')
  })
  it('bestehende Vereinbarung bleibt erhalten, nur das Übergabedatum kommt dazu', () => {
    const v = { aktiv: true, beginn: '2026-12-01', freiTage: 28, intervall: 'woche', preis: 120, abrechnung: 'im_voraus', teilabbauten: [] }
    const r = uebernimmUebergabe({ vorhaltung: v, step2: s2 }, '2026-12-10', { datumEintragen: true, beginnSetzen: false, fassadenGruen: false }, 2)
    if ('fehler' in r) throw new Error(r.fehler)
    expect(r.vorhaltung).toMatchObject({ aktiv: true, beginn: '2026-12-01', freiTage: 28, preis: 120, uebergabeDatum: '2026-12-10' })
    expect(r.step2).toBeUndefined()
  })
  it('Beginn wird nicht überschrieben: schon vereinbart oder schon abgerechnet', () => {
    const v = { aktiv: true, beginn: '2026-12-01', freiTage: 0, intervall: 'woche', preis: 120, abrechnung: 'im_voraus', teilabbauten: [] }
    expect('fehler' in uebernimmUebergabe({ vorhaltung: v }, '2026-12-10', alles, 1)).toBe(true)
    expect(uebergabeStand({ vorhaltePerioden: [{ id: 'p', von: '2026-12-01', bis: '2026-12-07', intervalle: 1, netto: 120 }] }).beginnFrei).toBe(false)
  })
  it('ohne Datum oder ohne Auswahl: Fehler bzw. keine Änderung', () => {
    expect(uebernimmUebergabe({}, '', alles, 1)).toEqual({ fehler: 'Das Datum der Übergabe fehlt.' })
    expect(uebernimmUebergabe({ step2: s2 }, '2026-12-10', { datumEintragen: false, beginnSetzen: false, fassadenGruen: false }, 2)).toEqual({})
  })
})
