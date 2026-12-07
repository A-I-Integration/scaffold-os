import { describe, it, expect } from 'vitest'
import { abschnitteVorOrt, uebernimmVorOrt, zeileAusEingabe } from '../aufmass-vorort'
import { berechneAufmass, normalisiereStand, type Aufmass } from '../aufmass-kern'

const STEP2 = { laenge: '18,40', hoehe: '6.5', abschnitte: [{ bezeichnung: 'Südseite', laenge: '12', hoehe: '6,50' }, { bezeichnung: '', laenge: '8,25', hoehe: 7 }, { bezeichnung: 'ohne Maß', laenge: '', hoehe: '3' }, null, { bezeichnung: 'Unsinn', laenge: 'abc', hoehe: '2' }] }
const LEER: Aufmass = {
  bereiche: [{ id: 'b1', nr: 1, bezeichnung: 'Haus' }],
  ereignisse: [{ id: 'e1', bereichId: 'b1', art: 'aufbau', datum: '2026-03-02' }],
  positionen: [{ id: 'p1', oz: '1.1', art: 'leistung', kurztext: 'Fassadengerüst', einheit: 'm²' }],
  zeilen: [],
}
const ZIEL = { positionId: 'p1', bereichId: 'b1', aufbauEreignisId: 'e1' }
let n = 0
const id = () => `z${++n}`

describe('Abschnitte aus dem Aufmaß vor Ort', () => {
  it('Hauptfassade und Abschnitte mit Maß; ohne Maß, leer oder unlesbar fällt weg', () => {
    expect(abschnitteVorOrt(STEP2)).toEqual([
      { herkunft: 'vorort-0', bezeichnung: 'Hauptfassade', laenge: '18,40', hoehe: '6.5' },
      { herkunft: 'vorort-1', bezeichnung: 'Südseite', laenge: '12', hoehe: '6,50' },
      { herkunft: 'vorort-2', bezeichnung: 'Abschnitt 3', laenge: '8,25', hoehe: '7' },
    ])
  })
  it('beschädigte Daten führen nie zu einem Fehler', () => {
    for (const roh of [null, undefined, 'x', 5, [], { abschnitte: 'x' }, { laenge: 0, hoehe: 5 }]) expect(abschnitteVorOrt(roh)).toEqual([])
  })
})

describe('Maße vor Ort als Maßzeilen übernehmen', () => {
  const r = uebernimmVorOrt(LEER, STEP2, ZIEL, id)
  it('legt je Abschnitt eine Maßzeile mit Kennung, Maßen, Beginn und Herkunft an', () => {
    expect(r).toMatchObject({ neu: 3, unveraendert: 0, abweichend: [] })
    expect(r.aufmass.zeilen.map((z) => [z.kennung, z.bezeichnung, z.laenge, z.hoehe, z.aufbauEreignisId, z.herkunft])).toEqual([
      ['1-G0010', 'Hauptfassade', '18,40', '6.5', 'e1', 'vorort-0'],
      ['1-G0020', 'Südseite', '12', '6,50', 'e1', 'vorort-1'],
      ['1-G0030', 'Abschnitt 3', '8,25', '7', 'e1', 'vorort-2'],
    ])
    const e = berechneAufmass(r.aufmass)
    expect(e.positionen[0].summeMenge).toBe(119.6 + 78 + 57.75)
    expect(e.hinweise).toEqual([])
  })
  it('zweite Übernahme legt nichts doppelt an', () => {
    const z = uebernimmVorOrt(r.aufmass, STEP2, ZIEL, id)
    expect(z).toMatchObject({ neu: 0, unveraendert: 3, abweichend: [] })
    expect(z.aufmass).toBe(r.aufmass)
  })
  it('neuer Abschnitt vor Ort kommt dazu; geändertes Maß wird gemeldet, nicht überschrieben', () => {
    const spaeter = { ...STEP2, abschnitte: [{ bezeichnung: 'Südseite', laenge: '12,50', hoehe: '6,50' }, STEP2.abschnitte[1], { bezeichnung: 'Anbau', laenge: '4', hoehe: '3' }] }
    const z = uebernimmVorOrt(r.aufmass, spaeter, ZIEL, id)
    expect(z.neu).toBe(1)
    expect(z.unveraendert).toBe(2)
    expect(z.abweichend).toEqual(['1-G0020 Südseite: vor Ort 12,50 × 6,50, im Aufmaß 12 × 6,50'])
    expect(z.aufmass.zeilen.find((x) => x.herkunft === 'vorort-1')?.laenge).toBe('12')
    expect(z.aufmass.zeilen.at(-1)).toMatchObject({ kennung: '1-G0040', bezeichnung: 'Anbau', herkunft: 'vorort-3' })
  })
  it('gleiches Maß in anderer Schreibweise gilt als unverändert (6.5 = 6,50)', () => {
    const z = uebernimmVorOrt(r.aufmass, { ...STEP2, hoehe: '6,50', laenge: '18.4' }, ZIEL, id)
    expect(z.abweichend).toEqual([])
  })
  it('die Herkunft übersteht das Speichern; von Hand erfasste Zeilen haben keine', () => {
    const stand = normalisiereStand({ aufmass: { ...r.aufmass, zeilen: [...r.aufmass.zeilen, { id: 'hand', kennung: '1-G0100', positionId: 'p1', bereichId: 'b1', bezeichnung: 'von Hand', laenge: '2', hoehe: '2' }] } })
    expect(stand.aufmass.zeilen.map((z) => z.herkunft)).toEqual(['vorort-0', 'vorort-1', 'vorort-2', undefined])
    expect(uebernimmVorOrt(stand.aufmass, STEP2, ZIEL, id).neu).toBe(0)
  })
})

describe('Schnellerfassung', () => {
  const E = { positionId: 'p1', bereichId: 'b1', bezeichnung: ' Giebel ', anzahl: '', laenge: '2,65+2,5', hoehe: '8' }
  it('hängt eine Maßzeile mit Kennung und erstem Aufbau an', () => {
    const r = zeileAusEingabe(LEER, E, id)
    if ('fehler' in r) throw new Error(r.fehler)
    expect(r.aufmass.zeilen).toHaveLength(1)
    expect(r.aufmass.zeilen[0]).toMatchObject({ kennung: '1-G0010', bezeichnung: 'Giebel', laenge: '2,65+2,5', hoehe: '8', aufbauEreignisId: 'e1' })
    expect(r.aufmass.zeilen[0].anzahl).toBeUndefined()
    expect(berechneAufmass(r.aufmass).positionen[0].summeMenge).toBe(41.2)
  })
  it('Höhe darf fehlen (laufende Meter), Abzug mit Anzahl −1', () => {
    const r = zeileAusEingabe(LEER, { ...E, hoehe: '', anzahl: '-1' }, id)
    expect('aufmass' in r && r.aufmass.zeilen[0]).toMatchObject({ anzahl: '-1', laenge: '2,65+2,5' })
  })
  it('nennt, was fehlt, und ändert dann nichts', () => {
    expect(zeileAusEingabe(LEER, { ...E, laenge: '' }, id)).toEqual({ fehler: 'Bitte eine Länge eintragen, z. B. 12,50.' })
    expect(zeileAusEingabe(LEER, { ...E, hoehe: 'hoch' }, id)).toEqual({ fehler: 'Die Höhe ist nicht lesbar.' })
    expect(zeileAusEingabe(LEER, { ...E, anzahl: 'x' }, id)).toEqual({ fehler: 'Die Anzahl ist nicht lesbar.' })
    expect(zeileAusEingabe(LEER, { ...E, positionId: 'fehlt' }, id)).toEqual({ fehler: 'Bitte eine Leistungsposition wählen.' })
    expect(zeileAusEingabe(LEER, { ...E, bereichId: 'fehlt' }, id)).toEqual({ fehler: 'Bitte einen Bereich wählen.' })
  })
})
