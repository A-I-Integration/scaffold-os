import { describe, it, expect } from 'vitest'
import { berechneAufmass, ereignisTexte, faktor, rechnungHinweis, kwText, mietWochen, runde, vergleicheOz, zeilenMenge, type Aufmass } from '../aufmass-kern'

import { AUFMASS, z } from './aufmass-beispiel'

const ENDE = '2027-01-31'
const pos = (oz: string, stichtag: string | null = ENDE) => berechneAufmass(AUFMASS, { abrechnungsende: stichtag }).positionen.find((p) => p.position.oz === oz)!
const miete = (oz: string, kennung: string, stichtag: string | null = ENDE) => pos(oz, stichtag).mietZeilen.find((m) => m.kennung === kennung)
const zeile = (oz: string, kennung: string, stichtag: string | null = ENDE) => pos(oz, stichtag).zeilen.find((x) => x.zeile.kennung === kennung)!

describe('Faktoren und Mengen', () => {
  it('liest Zahlen mit Komma und einfache Rechnungen', () => {
    expect(faktor('9,50')).toBe(9.5)
    expect(faktor('2,65+2,5+2,65')).toBeCloseTo(7.8, 9)
    expect(faktor('2*9,0')).toBe(18)
    expect(faktor('14,0+2,0+6,0')).toBe(22)
    expect(faktor('2 x 3')).toBe(6)
    expect(faktor('10-2*3')).toBe(4)
    expect(faktor(-1)).toBe(-1)
    expect(faktor('3/2')).toBe(1.5)
    expect(faktor('(4,5+6)/2')).toBeCloseTo(5.25, 9)
    expect(faktor('2 x (3+1,5)')).toBe(9)
    expect(faktor('12:4')).toBe(3)
    expect(faktor('-(2+3)')).toBe(-5)
    expect(faktor('2*(3+(1+1))')).toBe(10)
    expect(faktor('3,2*2,77')).toBeCloseTo(8.864, 9)
    expect(rechnungHinweis('3,2*2,77')).toBe('= 8,864')
    expect(rechnungHinweis('(4+6)/2')).toBe('= 5')
    expect(rechnungHinweis('9,5')).toBe('')
    expect(rechnungHinweis('')).toBe('')
    expect(rechnungHinweis('2,5m')).toBe('Nicht lesbar')
  })
  it('leer heißt nicht beteiligt, Unlesbares wird nie stillschweigend gerechnet', () => {
    expect(faktor('')).toBeNull()
    expect(faktor(null)).toBeNull()
    for (const v of ['abc', '2,5m', '1,2,3', '=2+2', '2**3', '2--3', '(2+3', '2+3)', '1/0', '()', '2+', '*3']) expect(faktor(v), v).toBeNaN()
  })
  it('Menge = Produkt der beteiligten Faktoren auf 3 Stellen', () => {
    expect(zeilenMenge({ laenge: '9,50', hoehe: '16,20' })).toBe(153.9)
    expect(zeilenMenge({ anzahl: -1, laenge: '5,00', hoehe: '1,50' })).toBe(-7.5)
    expect(zeilenMenge({ anzahl: 6, laenge: '2*9,0' })).toBe(108)
    expect(zeilenMenge({ laenge: '32,50', hoehe: '2,65+2,5+2,65' })).toBe(253.5)
    expect(zeilenMenge({ laenge: '5,70', hoehe: '12,75' })).toBe(72.675)
    expect(zeilenMenge({ anzahl: '53,25' })).toBe(53.25)
    expect(zeilenMenge({})).toBe(0)
    expect(zeilenMenge({ laenge: 'x' })).toBeNaN()
    expect(runde(300.3945)).toBe(300.395)
  })
})

describe('Kalenderwoche', () => {
  it('ISO-Woche mit Wochentag und Jahr der Woche', () => {
    expect(kwText('2025-09-26')).toBe('39.KW-Fr-25')
    expect(kwText('2027-01-31')).toBe('04.KW-So-27')
    expect(kwText('2027-02-01')).toBe('05.KW-Mo-27')
    expect(kwText('2026-04-18')).toBe('16.KW-Sa-26')
    expect(kwText('2025-12-29')).toBe('01.KW-Mo-26') // gehört schon zur ersten Woche 2026
    expect(kwText('2027-01-03')).toBe('53.KW-So-26')
    expect(kwText('kein Datum')).toBe('')
  })
})

describe('Ereignisse je Bereich', () => {
  it('nummeriert nach Datum: Erstaufbau, 2. Teilaufbau …, 1. Teilabbau …, Schlussabbau', () => {
    const t = ereignisTexte(AUFMASS)
    expect(t.get('a1-E')).toMatchObject({ kuerzel: 'E', titel: 'Erstaufbau', kw: '39.KW-Fr-25' })
    expect(t.get('a1-2')).toMatchObject({ kuerzel: '2', titel: '2. Teilaufbau' })
    expect(t.get('a1-3')).toMatchObject({ kuerzel: '3', titel: '3. Teilaufbau' })
    expect(t.get('d1-1')).toMatchObject({ kuerzel: '1', titel: '1. Teilabbau' })
    expect(t.get('d1-5')).toMatchObject({ kuerzel: '5', titel: '5. Teilabbau' })
    expect(t.get('d5-1')).toMatchObject({ kuerzel: '1', titel: '1. Teilabbau' })
    expect(t.get('d5-S')).toMatchObject({ kuerzel: 'S', titel: 'Schlussabbau' })
    expect(t.get('a2-E')).toMatchObject({ kuerzel: 'E' }) // jeder Bereich zählt für sich
  })
  it('die Übersicht listet je Bereich Aufbauten und Abbauten in Datumsfolge', () => {
    const b = berechneAufmass(AUFMASS, { abrechnungsende: ENDE }).bereiche
    expect(b.map((x) => x.bereich.nr)).toEqual([1, 2, 5])
    expect(b[0].aufbauten.map((e) => e.kuerzel)).toEqual(['E', '2', '3', '4', '5'])
    expect(b[0].abbauten.map((e) => e.kuerzel)).toEqual(['1', '2', '3', '4', '5'])
    expect(b[2].abbauten.map((e) => e.titel)).toEqual(['1. Teilabbau', 'Schlussabbau'])
  })
})

describe('Mietwochen', () => {
  it('abgebaut: jede angefangene Woche zählt', () => {
    expect(mietWochen('2025-11-21', '2026-04-28', false)).toBe(23) // 159 Tage
    expect(mietWochen('2025-11-21', '2025-12-16', false)).toBe(4) // 26 Tage
    expect(mietWochen('2026-05-18', '2026-05-18', false)).toBe(1) // ein Tag
    expect(mietWochen('2025-11-21', '2026-05-21', false)).toBe(26) // genau 182 Tage
  })
  it('steht noch: nur volle Wochen bis zum Abrechnungsende', () => {
    expect(mietWochen('2025-11-21', '2027-01-31', true)).toBe(62) // 437 Tage = 62,4
    expect(mietWochen('2025-12-15', '2027-01-31', true)).toBe(59) // 413 Tage = genau 59
    expect(mietWochen('2026-08-19', '2027-01-31', true)).toBe(23) // 166 Tage = 23,7
    expect(mietWochen('2025-09-17', '2027-01-31', true)).toBe(71) // 502 Tage = 71,7
  })
  it('Ende vor Beginn ergibt keine Woche', () => {
    expect(mietWochen('2026-07-16', '2026-07-01', false)).toBe(0)
    expect(mietWochen('2026-07-16', '2026-07-01', true)).toBe(0)
  })
})

describe('Maßzeilen, Teilabbau und Summen', () => {
  it('Teilabbau steht direkt hinter seiner Maßzeile und teilt die Menge', () => {
    const p = pos('1.1.1')
    expect(p.zeilen.slice(0, 4).map((x) => x.zeile.kennung)).toEqual(['G0010', 'G0830', 'G0020', 'G1900'])
    expect(zeile('1.1.1', 'G0010')).toMatchObject({ menge: 153.9, abgebaut: 121.5, stehend: 0 })
    expect(zeile('1.1.1', 'G0830')).toMatchObject({ teilabbau: true, menge: 32.4, abgebaut: 32.4 })
    expect(zeile('1.1.1', 'G0020')).toMatchObject({ menge: 1004.4, abgebaut: 0, stehend: 963.9 })
    expect(zeile('1.1.1', 'G0020').beginn?.kuerzel).toBe('E')
    expect(zeile('1.1.1', 'G0010').ende?.kuerzel).toBe('3')
  })
  it('Summe Menge ohne Teilabbau-Zeilen, Summe abgebaut mit ihnen; Bereiche in Reihenfolge', () => {
    const p = pos('1.1.1')
    expect(p.summeMenge).toBe(runde(153.9 + 1004.4 + 199.26 - 7.5 + 461.89 + 62.5 + 25 + 13.25))
    expect(p.summeAbgebaut).toBe(runde(121.5 + 32.4 + 40.5 + 461.89 + 37.5 + 15 + 13.25))
    expect(p.zeilen[p.zeilen.length - 1].zeile.kennung).toBe('G1000') // Bereich 2 nach Bereich 1
    expect(p.einheit).toBe('m²')
  })
  it('Rechnung im Maß: Schutztunnel mit Teilabbau', () => {
    expect(zeile('1.5.19', 'G0430')).toMatchObject({ menge: 253.5, abgebaut: 156 })
    expect(zeile('1.5.19', 'G0510')).toMatchObject({ menge: 97.5, abgebaut: 97.5 })
    expect(pos('1.5.19')).toMatchObject({ summeMenge: 253.5, summeAbgebaut: 253.5 })
  })
  it('Zeilen ohne Miete (Stück, Stunden, Kilometer) rechnen nur die Menge', () => {
    expect(pos('2.1.1')).toMatchObject({ summeMenge: 1, mietZeilen: [] })
  })
  it('Positionen stehen in LV-Reihenfolge', () => {
    expect(berechneAufmass(AUFMASS, { abrechnungsende: ENDE }).positionen.map((p) => p.position.oz)).toEqual(['1', '1.1.1', '1.1.2', '1.5.19', '1.5.20', '2.1.1', '12.2.10', '12.2.11'])
    expect(['1.2.10', '1.2.9', '1.10', '1.2'].sort(vergleicheOz)).toEqual(['1.2', '1.2.9', '1.2.10', '1.10'])
  })
})

describe('Vorhaltung (Miete)', () => {
  it('abgebaute Zeile: Mietbeginn nach der Grundvorhaltezeit, angefangene Wochen, Basismenge = abgebauter Rest', () => {
    expect(miete('1.1.2', 'G0010M')).toMatchObject({ beginn: '2025-11-21', beginnKuerzel: 'E', ende: '2026-04-28', endeKuerzel: '3', vorlaeufig: false, wochen: 23, basismenge: 121.5, menge: 2794.5 })
  })
  it('Teilabbau bekommt seine eigene Mietzeile bis zum Teilabbau', () => {
    expect(miete('1.1.2', 'G0830M')).toMatchObject({ wochen: 4, basismenge: 32.4, menge: 129.6, endeKuerzel: '2' })
    expect(miete('1.1.2', 'G1900M')).toMatchObject({ wochen: 26, basismenge: 40.5, menge: 1053 })
  })
  it('steht noch: vorläufig bis zum Abrechnungsende, nur volle Wochen, Basismenge ohne Teilabbau', () => {
    expect(miete('1.1.2', 'G0020M')).toMatchObject({ vorlaeufig: true, endeKuerzel: 'A', ende: ENDE, wochen: 62, basismenge: 963.9, menge: 59761.8 })
    expect(miete('1.1.2', 'G0030M')).toMatchObject({ beginn: '2025-12-15', wochen: 59, basismenge: 199.26, menge: 11756.34 })
    expect(miete('1.1.2', 'G1960M')).toMatchObject({ wochen: 28, basismenge: 25, menge: 700 })
    expect(miete('1.1.2', 'G2180M')).toMatchObject({ wochen: 23, basismenge: 10, menge: 230 })
  })
  it('Abzüge mieten negativ mit', () => {
    expect(miete('1.1.2', 'G0050M')).toMatchObject({ wochen: 59, basismenge: -7.5, menge: -442.5 })
  })
  it('Abbau vor Mietbeginn: keine Mietzeile', () => {
    expect(miete('1.1.2', 'G0450M')).toBeUndefined()
    expect(miete('1.1.2', 'G2350M')).toBeUndefined()
    expect(miete('1.1.2', 'G2360M')).toBeUndefined()
    expect(miete('1.5.20', 'G0510M')).toBeUndefined()
  })
  it('Abbau am ersten Miettag zählt eine Woche', () => {
    expect(miete('1.1.2', 'G1000M')).toMatchObject({ beginn: '2026-05-18', ende: '2026-05-18', wochen: 1, basismenge: 13.25, menge: 13.25 })
  })
  it('Schlussabbau: 34 Wochen auf den Rest nach Teilabbau', () => {
    expect(miete('1.5.20', 'G0430M')).toMatchObject({ beginn: '2025-12-04', endeKuerzel: 'S', wochen: 34, basismenge: 156, menge: 5304 })
  })
  it('ohne Grundvorhaltezeit läuft die Miete ab dem Aufbautag; Einheit der Miete = Einheit der Leistung + Wo', () => {
    expect(miete('12.2.11', 'G2400M')).toMatchObject({ beginn: '2026-06-24', wochen: 2, basismenge: 15, menge: 30 })
    expect(miete('12.2.11', 'G2390M')).toMatchObject({ vorlaeufig: true, wochen: 31, basismenge: 14, menge: 434 })
    expect(pos('12.2.11').einheit).toBe('mWo')
    expect(pos('1.1.2').einheit).toBe('m²Wo')
  })
  it('Summe der Vorhalteposition', () => {
    expect(pos('1.1.2').summeMenge).toBe(runde(129.6 + 2794.5 + 1053 + 59761.8 + 11756.34 - 442.5 + 700 + 230 + 13.25))
    expect(pos('12.2.11').summeMenge).toBe(464)
  })
})

describe('Stichtag', () => {
  it('Ereignisse nach dem Abrechnungsende gelten als noch nicht eingetreten', () => {
    const s = '2025-12-31'
    // Teilabbau vom 16.12. zählt schon, der Abbau vom April noch nicht: 121,5 m² stehen, 41 Tage Miete = 5 volle Wochen
    expect(zeile('1.1.1', 'G0010', s)).toMatchObject({ menge: 153.9, abgebaut: 0, stehend: 121.5 })
    expect(miete('1.1.2', 'G0010M', s)).toMatchObject({ vorlaeufig: true, wochen: 5, basismenge: 121.5, menge: 607.5 })
    expect(miete('1.1.2', 'G0830M', s)).toMatchObject({ wochen: 4 })
    // der spätere Teilabbau ist noch nicht passiert: volle Menge steht
    expect(zeile('1.1.1', 'G0020', s)).toMatchObject({ stehend: 1004.4 })
    expect(pos('1.1.1', s).zeilen.some((x) => x.zeile.kennung === 'G1900')).toBe(false)
    // erst 2026 aufgebaut: nicht in dieser Zusammenstellung
    expect(pos('1.1.1', s).zeilen.some((x) => x.zeile.kennung === 'G1960')).toBe(false)
    expect(berechneAufmass(AUFMASS, { abrechnungsende: s }).bereiche[0].aufbauten.map((e) => e.kuerzel)).toEqual(['E', '2', '3'])
  })
  it('ohne Abrechnungsende: abgebaute Zeilen mieten, stehende nicht – mit Hinweis', () => {
    expect(miete('1.1.2', 'G0010M', null)).toMatchObject({ wochen: 23 })
    expect(miete('1.1.2', 'G0020M', null)).toBeUndefined()
    expect(berechneAufmass(AUFMASS).hinweise.some((h) => /ohne Abrechnungsende keine Miete/.test(h.text))).toBe(true)
  })
})

describe('Hinweise statt stiller Fehler', () => {
  const mit = (extra: Partial<Aufmass>): Aufmass => ({ ...AUFMASS, ...extra })
  const texte = (a: Aufmass) => berechneAufmass(a, { abrechnungsende: ENDE }).hinweise.map((h) => h.text)
  it('sauberes Aufmaß hat keine Hinweise', () => {
    expect(texte(AUFMASS)).toEqual([])
  })
  it('unlesbares Maß, zu großer Teilabbau, Abbau vor Aufbau, fehlendes Ereignis, Miete ohne Leistung', () => {
    expect(texte(mit({ zeilen: [...AUFMASS.zeilen, z('X1', 'p111', 'b1', { laenge: '12 m', aufbauEreignisId: 'a1-E' })] })).join(' ')).toMatch(/X1: Ein Maß ist nicht lesbar/)
    expect(texte(mit({ zeilen: [...AUFMASS.zeilen, z('X2', 'p111', 'b1', { laenge: 200, hoehe: 16.2, teilabbauVon: 'G0010', abbauEreignisId: 'd1-1' })] })).join(' ')).toMatch(/G0010: Die Teilabbauten sind zusammen größer/)
    expect(texte(mit({ zeilen: [...AUFMASS.zeilen, z('X3', 'p111', 'b1', { laenge: 1, aufbauEreignisId: 'a1-5', abbauEreignisId: 'd1-1' })] })).join(' ')).toMatch(/X3: Der Abbau liegt vor dem Aufbau/)
    expect(texte(mit({ zeilen: [...AUFMASS.zeilen, z('X4', 'p111', 'b1', { laenge: 1, aufbauEreignisId: 'gibt-es-nicht' })] })).join(' ')).toMatch(/X4: Das Aufbau-Ereignis fehlt/)
    expect(texte(mit({ zeilen: [...AUFMASS.zeilen, z('X5', 'p111', 'b1', { laenge: 1, teilabbauVon: 'weg', abbauEreignisId: 'd1-1' })] })).join(' ')).toMatch(/X5: Der Teilabbau gehört zu keiner Maßzeile/)
    expect(texte(mit({ positionen: [...AUFMASS.positionen, { id: 'pX', oz: '9.9', art: 'miete', kurztext: 'verwaist' }] })).join(' ')).toMatch(/Position 9\.9: Zur Vorhalteposition gehört keine Leistungsposition/)
  })
  it('leeres Aufmaß rechnet ohne Fehler', () => {
    expect(berechneAufmass({ bereiche: [], ereignisse: [], positionen: [], zeilen: [] })).toMatchObject({ bereiche: [], positionen: [], hinweise: [] })
  })
})

import { entfernbar, naechsteKennung, normalisiereStand, ohneBereich, ohneEreignis, ohnePosition, ohneZeile } from '../aufmass-kern'

describe('Stand je Auftrag: lesen und bearbeiten', () => {
  const stand = { aufmass: AUFMASS, abrechnungsende: '2027-01-31', rechnungNr: 'RE-1' }
  it('ein gespeicherter Stand kommt unverändert zurück und rechnet dasselbe', () => {
    const n = normalisiereStand(JSON.parse(JSON.stringify(stand)))
    expect(n.abrechnungsende).toBe('2027-01-31')
    expect(n.rechnungNr).toBe('RE-1')
    expect(n.aufmass.zeilen.length).toBe(AUFMASS.zeilen.length)
    const a = berechneAufmass(AUFMASS, { abrechnungsende: '2027-01-31' }), b = berechneAufmass(n.aufmass, { abrechnungsende: n.abrechnungsende })
    expect(b.positionen.map((p) => [p.position.oz, p.summeMenge, p.summeAbgebaut])).toEqual(a.positionen.map((p) => [p.position.oz, p.summeMenge, p.summeAbgebaut]))
    expect(b.hinweise).toEqual([])
  })
  it('Unbrauchbares wird nie zum Fehler: leer, falscher Typ, doppelte Ids, tote Verweise', () => {
    for (const roh of [null, undefined, 'x', 42, [], { aufmass: 'x' }, { aufmass: { bereiche: 'x', zeilen: [null, 3] } }]) {
      expect(normalisiereStand(roh)).toEqual({ aufmass: { bereiche: [], ereignisse: [], positionen: [], zeilen: [] }, abrechnungsende: '', rechnungNr: '', angebotNr: '', abrechnungen: [] })
    }
    const n = normalisiereStand({
      abrechnungsende: '31.01.2027',
      aufmass: {
        bereiche: [{ id: 'b', nr: 'x', bezeichnung: 'A' }, { id: 'b', nr: 2, bezeichnung: 'doppelt' }],
        ereignisse: [{ id: 'e1', bereichId: 'b', art: 'aufbau', datum: '2026-01-10' }, { id: 'e2', bereichId: 'weg', art: 'abbau', datum: '2026-02-01' }, { id: 'e3', bereichId: 'b', art: 'quatsch', datum: 'kein Datum', schluss: true }],
        positionen: [{ id: 'p', oz: '1.1', art: 'leistung', kurztext: 'L', einheit: 'm²', mietPositionId: 'gibt-es-nicht', grundvorhaltungWochen: -4 }, { id: 't', oz: '1', art: 'titel', kurztext: 'T', einheit: 'm' }],
        zeilen: [
          { id: 'z1', kennung: '1-G0010', positionId: 'p', bereichId: 'b', bezeichnung: 'ok', laenge: 5, hoehe: '2,5', aufbauEreignisId: 'e1', abbauEreignisId: 'e2' },
          { id: 'z2', kennung: 'x', positionId: 't', bereichId: 'b', bezeichnung: 'an Titel' },
          { id: 'z3', kennung: 'y', positionId: 'p', bereichId: 'b', bezeichnung: 'Teilabbau ohne Mutter', teilabbauVon: 'weg' },
        ],
      },
    })
    expect(n.abrechnungsende).toBe('')
    expect(n.aufmass.bereiche).toEqual([{ id: 'b', nr: 1, bezeichnung: 'A' }])
    expect(n.aufmass.ereignisse.map((e) => [e.id, e.art, e.datum, e.schluss])).toEqual([['e1', 'aufbau', '2026-01-10', undefined], ['e3', 'aufbau', '', undefined]])
    expect(n.aufmass.positionen[0]).toMatchObject({ mietPositionId: undefined, grundvorhaltungWochen: 0, einheit: 'm²' })
    expect(n.aufmass.positionen[1].einheit).toBeUndefined() // Titel hat keine Einheit
    expect(n.aufmass.zeilen).toHaveLength(1)
    expect(n.aufmass.zeilen[0]).toMatchObject({ id: 'z1', laenge: '5', hoehe: '2,5', aufbauEreignisId: 'e1', abbauEreignisId: null })
  })
  it('nächste Kennung je Bereich in Zehnerschritten', () => {
    expect(naechsteKennung({ ...AUFMASS, zeilen: [] }, 'b1')).toBe('1-G0010')
    const a = { ...AUFMASS, zeilen: [{ ...AUFMASS.zeilen[0], kennung: '1-G0010' }, { ...AUFMASS.zeilen[1], kennung: '1-G0835' }, { ...AUFMASS.zeilen[2], kennung: '5-G9000' }, { ...AUFMASS.zeilen[3], kennung: 'frei' }] }
    expect(naechsteKennung(a, 'b1')).toBe('1-G0840')
    expect(naechsteKennung(a, 'b2')).toBe('2-G0010')
    expect(naechsteKennung(a, 'b5')).toBe('5-G9010')
  })
  it('Maßzeile entfernen nimmt ihre Teilabbauten mit', () => {
    const a = ohneZeile(AUFMASS, 'G0010')
    expect(a.zeilen.some((x) => x.id === 'G0010' || x.id === 'G0830')).toBe(false)
    expect(a.zeilen.length).toBe(AUFMASS.zeilen.length - 2)
    expect(ohneZeile(AUFMASS, 'G0830').zeilen.length).toBe(AUFMASS.zeilen.length - 1)
  })
  it('Ereignis entfernen löst nur die Verweise, die Maße bleiben', () => {
    const a = ohneEreignis(AUFMASS, 'd1-3')
    expect(a.ereignisse.some((e) => e.id === 'd1-3')).toBe(false)
    expect(a.zeilen.find((x) => x.id === 'G0010')).toMatchObject({ abbauEreignisId: null, laenge: '9,50', aufbauEreignisId: 'a1-E' })
    expect(a.zeilen.length).toBe(AUFMASS.zeilen.length)
  })
  it('Bereich und Position mit Maßzeilen bleiben stehen und nennen den Grund', () => {
    expect(entfernbar(AUFMASS, 'bereich', 'b1')).toMatch(/gehören noch \d+ Maßzeilen/)
    expect(ohneBereich(AUFMASS, 'b1')).toBe(AUFMASS)
    expect(entfernbar(AUFMASS, 'position', 'p211')).toMatch(/gehört noch 1 Maßzeile/)
    expect(ohnePosition(AUFMASS, 'p111')).toBe(AUFMASS)
    expect(entfernbar(AUFMASS, 'position', 'p112')).toMatch(/einer Leistung zugeordnet/)
    expect(entfernbar(AUFMASS, 'position', 't1')).toBeNull()
    expect(ohnePosition(AUFMASS, 't1').positionen.some((p) => p.id === 't1')).toBe(false)
    const leer: Aufmass = { ...AUFMASS, zeilen: [] }
    const ohne = ohneBereich(leer, 'b5')
    expect(ohne.bereiche.map((b) => b.id)).toEqual(['b1', 'b2'])
    expect(ohne.ereignisse.some((e) => e.bereichId === 'b5')).toBe(false)
  })
})

import { leistungsstand, rechnungsPositionen } from '../aufmass-kern'

describe('Leistungsstand in Euro und Übergabe an die Rechnung', () => {
  const preise: Record<string, number> = { p111: 6.5, p112: 0.12, p1519: 18, p12210: 4.2 } // p1520, p12211 und p211 ohne Preis
  const mitPreis: Aufmass = { ...AUFMASS, positionen: AUFMASS.positionen.map((p) => (p.id in preise ? { ...p, einheitspreis: preise[p.id] } : p)) }
  const e = berechneAufmass(mitPreis, { abrechnungsende: '2027-01-31' })
  it('Betrag = aufgelaufene Menge × Einheitspreis, auf Cent gerundet', () => {
    const l = leistungsstand(e)
    const z = (oz: string) => l.zeilen.find((x) => x.oz === oz)!
    expect(z('1.1.1')).toMatchObject({ menge: 1912.7, einheit: 'm²', einheitspreis: 6.5, betrag: 12432.55 })
    expect(z('1.1.2')).toMatchObject({ menge: 75995.99, einheit: 'm²Wo', betrag: 9119.52 })
    expect(z('1.5.19')).toMatchObject({ menge: 253.5, betrag: 4563 })
    expect(l.netto).toBe(runde(12432.55 + 9119.52 + 4563 + runde(29 * 4.2, 2), 2))
  })
  it('Positionen ohne Preis werden genannt und nie mit 0 Euro gerechnet', () => {
    const l = leistungsstand(e)
    expect(l.ohnePreis).toEqual(['1.5.20', '2.1.1', '12.2.11'])
    expect(l.zeilen.find((x) => x.oz === '1.5.20')).toMatchObject({ einheitspreis: null, betrag: null, menge: 5304 })
    expect(leistungsstand(berechneAufmass(AUFMASS, { abrechnungsende: '2027-01-31' }))).toMatchObject({ netto: 0 })
  })
  it('Rechnungspositionen: eine Zeile je LV-Position, Art nach Position, Übersprungenes mit Grund', () => {
    const r = rechnungsPositionen(e)
    expect(r.positionen).toEqual([
      { bezeichnung: '1.1.1 Fassadengerüst', menge: 1912.7, einheit: 'm²', einzelpreis: 6.5, art: 'geruest' },
      { bezeichnung: '1.1.2 Fassadengerüst vorhalten', menge: 75995.99, einheit: 'm²Wo', einzelpreis: 0.12, art: 'miete' },
      { bezeichnung: '1.5.19 Schutztunnel', menge: 253.5, einheit: 'm²', einzelpreis: 18, art: 'geruest' },
      { bezeichnung: '12.2.10 Innengeländer', menge: 29, einheit: 'm', einzelpreis: 4.2, art: 'sonstiges' },
    ])
    expect(r.uebersprungen).toEqual(['1.5.20 Schutztunnel vorhalten: kein Einheitspreis', '2.1.1 Tagespauschale: kein Einheitspreis', '12.2.11 Innengeländer vorhalten: kein Einheitspreis'])
    expect(r.netto).toBe(leistungsstand(e).netto)
  })
  it('zum früheren Stichtag wird nur abgerechnet, was bis dahin aufgelaufen ist', () => {
    const frueh = rechnungsPositionen(berechneAufmass(mitPreis, { abrechnungsende: '2025-10-01' }))
    expect(frueh.positionen.map((p) => p.bezeichnung)).toEqual(['1.1.1 Fassadengerüst']) // nur der Erstaufbau, noch keine Miete
    expect(frueh.positionen[0].menge).toBe(runde(153.9 + 1004.4))
  })
  it('der Einheitspreis übersteht das Speichern; Unsinn und Titelpreise fallen weg', () => {
    const n = normalisiereStand({ aufmass: { ...mitPreis, positionen: [...mitPreis.positionen.map((p) => ({ ...p })), { id: 'x1', oz: '9.1', art: 'leistung', kurztext: 'Komma', einheitspreis: '12,345' }, { id: 'x2', oz: '9.2', art: 'leistung', kurztext: 'negativ', einheitspreis: -3 }, { id: 'x3', oz: '9', art: 'titel', kurztext: 'Titel', einheitspreis: 5 }, { id: 'x4', oz: '9.3', art: 'miete', kurztext: 'leer', einheitspreis: '' }] } })
    const ep = (id: string) => n.aufmass.positionen.find((p) => p.id === id)?.einheitspreis
    expect(ep('p111')).toBe(6.5)
    expect(ep('p112')).toBe(0.12)
    expect(ep('x1')).toBe(12.345)
    expect(ep('x2')).toBeUndefined()
    expect(ep('x3')).toBeUndefined()
    expect(ep('x4')).toBeUndefined()
    expect(ep('p211')).toBeUndefined()
  })
})

import { haltStandFest, letzterStand, rechnungsPositionenZuwachs, zuwachs } from '../aufmass-kern'

describe('Abrechnungsstände: bisher abgerechnet und Zuwachs', () => {
  const preise: Record<string, number> = { p111: 6.5, p112: 0.12 }
  const A: Aufmass = { ...AUFMASS, positionen: AUFMASS.positionen.map((p) => (p.id in preise ? { ...p, einheitspreis: preise[p.id] } : p)) }
  const zum = (tag: string) => berechneAufmass(A, { abrechnungsende: tag })
  const erster = haltStandFest(zum('2025-12-31'), [], { id: 's1', rechnungNr: ' RE-1 ', heute: '2026-01-05' })
  it('hält die aufgelaufenen Mengen je Position zum Stichtag fest', () => {
    expect(erster.ok).toBe(true)
    if (!erster.ok) return
    expect(erster.stand).toMatchObject({ id: 's1', stichtag: '2025-12-31', rechnungNr: 'RE-1', festgehaltenAm: '2026-01-05' })
    expect(erster.stand.mengen.p111).toBe(zum('2025-12-31').positionen.find((p) => p.position.id === 'p111')!.summeMenge)
    expect(erster.stand.netto).toBe(leistungsstand(zum('2025-12-31')).netto)
  })
  it('ohne Abrechnungsende, ohne Menge oder mit Stichtag vor dem letzten Stand geht es nicht – mit Grund', () => {
    expect(haltStandFest(berechneAufmass(A), [], { id: 'x', rechnungNr: '', heute: '2026-01-05' })).toEqual({ ok: false, grund: 'Bitte zuerst das Abrechnungsende eintragen.' })
    expect(haltStandFest(berechneAufmass({ ...A, zeilen: [] }, { abrechnungsende: '2026-01-31' }), [], { id: 'x', rechnungNr: '', heute: '2026-02-01' })).toMatchObject({ ok: false, grund: 'Es gibt noch keine Menge zum Festhalten.' })
    if (erster.ok) expect(haltStandFest(zum('2025-11-30'), [erster.stand], { id: 'x', rechnungNr: '', heute: '2026-01-06' })).toMatchObject({ ok: false, grund: 'Das Abrechnungsende liegt vor dem letzten festgehaltenen Stand (31.12.25).' })
  })
  it('ohne Stand ist alles Zuwachs; mit Stand nur die Differenz', () => {
    const spaeter = zum('2027-01-31')
    const ohne = zuwachs(spaeter, null)
    expect(ohne.netto).toBe(leistungsstand(spaeter).netto)
    expect(ohne.zeilen.every((z) => z.bisher === 0 && z.zuwachs === z.menge)).toBe(true)
    if (!erster.ok) return
    const mit = zuwachs(spaeter, erster.stand)
    const z = (oz: string) => mit.zeilen.find((x) => x.oz === oz)!
    expect(z('1.1.1').bisher).toBe(erster.stand.mengen.p111)
    expect(z('1.1.1').zuwachs).toBe(runde(z('1.1.1').menge - erster.stand.mengen.p111))
    expect(z('1.1.1').zuwachsBetrag).toBe(runde(z('1.1.1').zuwachs * 6.5, 2))
    // was am ersten Stichtag noch nicht da war, ist voll Zuwachs
    expect(z('1.5.19').bisher).toBe(253.5) // Tunnel stand schon 2025
    expect(z('12.2.10')).toMatchObject({ bisher: 0, zuwachs: 29 })
    // bisher + Zuwachs = aufgelaufen, für jede Position
    for (const x of mit.zeilen) expect(runde(x.bisher + x.zuwachs)).toBe(x.menge)
    expect(runde(leistungsstand(zum('2025-12-31')).netto + mit.netto, 2)).toBe(leistungsstand(spaeter).netto)
  })
  it('zum selben Stichtag gibt es keinen Zuwachs und nichts abzurechnen', () => {
    if (!erster.ok) return
    const gleich = zum('2025-12-31')
    expect(zuwachs(gleich, erster.stand).netto).toBe(0)
    expect(rechnungsPositionenZuwachs(gleich, erster.stand).positionen).toEqual([])
  })
  it('Rechnungspositionen nur für den Zuwachs; Minderung wird negativ übergeben und genannt', () => {
    if (!erster.ok) return
    const r = rechnungsPositionenZuwachs(zum('2027-01-31'), erster.stand)
    expect(r.positionen.map((p) => p.bezeichnung)).toEqual(['1.1.1 Fassadengerüst', '1.1.2 Fassadengerüst vorhalten'])
    expect(r.positionen.every((p) => p.menge > 0)).toBe(true)
    expect(r.minderungen).toEqual([])
    expect(r.uebersprungen.some((u) => /12\.2\.10 Innengeländer: kein Einheitspreis/.test(u))).toBe(true)
    expect(r.netto).toBe(runde(r.positionen.reduce((s, p) => s + runde(p.menge * p.einzelpreis, 2), 0), 2))
    // Korrektur nach unten: Maßzeile gelöscht → negative Menge, namentlich genannt
    const weniger = berechneAufmass({ ...A, zeilen: A.zeilen.filter((x) => x.id !== 'G0030') }, { abrechnungsende: '2025-12-31' })
    const m = rechnungsPositionenZuwachs(weniger, erster.stand)
    expect(m.positionen.find((p) => p.bezeichnung === '1.1.1 Fassadengerüst')?.menge).toBe(-199.26)
    expect(m.minderungen).toContain('1.1.1 Fassadengerüst')
  })
  it('letzter Stand = spätester Stichtag; Stände überstehen das Speichern, Mengen fremder Positionen fallen weg', () => {
    if (!erster.ok) return
    const zweiter = haltStandFest(zum('2026-06-30'), [erster.stand], { id: 's2', rechnungNr: 'RE-2', heute: '2026-07-02' })
    expect(zweiter.ok).toBe(true)
    if (!zweiter.ok) return
    expect(letzterStand([zweiter.stand, erster.stand])?.id).toBe('s2')
    expect(letzterStand([])).toBeNull()
    const n = normalisiereStand({ aufmass: A, abrechnungen: [zweiter.stand, { ...erster.stand, mengen: { ...erster.stand.mengen, fremd: 5, p111: 'viel' } }, { id: 'kaputt', stichtag: 'nie' }] })
    expect(n.abrechnungen.map((x) => x.id)).toEqual(['s1', 's2'])
    expect(n.abrechnungen[0].mengen.fremd).toBeUndefined()
    expect(n.abrechnungen[0].mengen.p111).toBeUndefined()
    expect(n.abrechnungen[1].mengen).toEqual(zweiter.stand.mengen)
  })
})
