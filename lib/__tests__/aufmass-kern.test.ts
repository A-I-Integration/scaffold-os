import { describe, it, expect } from 'vitest'
import { berechneAufmass, ereignisTexte, faktor, kwText, mietWochen, runde, vergleicheOz, zeilenMenge, type Aufmass, type AmEreignis, type AmZeile } from '../aufmass-kern'

// Zahlen und Daten aus einer durchgerechneten Abrechnung (Mengen, Wochen, Summen); Bezeichnungen frei gewählt.
const auf = (id: string, bereichId: string, datum: string): AmEreignis => ({ id, bereichId, art: 'aufbau', datum })
const ab = (id: string, bereichId: string, datum: string, schluss = false): AmEreignis => ({ id, bereichId, art: 'abbau', datum, schluss })
const z = (kennung: string, positionId: string, bereichId: string, m: Partial<AmZeile>): AmZeile => ({ id: kennung, kennung, positionId, bereichId, bezeichnung: `Achse ${kennung}`, ...m })

const AUFMASS: Aufmass = {
  bereiche: [{ id: 'b1', nr: 1, bezeichnung: 'Bereich West' }, { id: 'b2', nr: 2, bezeichnung: 'Mittelteil' }, { id: 'b5', nr: 5, bezeichnung: 'Tunnel' }],
  ereignisse: [
    // erfasst in gemischter Reihenfolge: nummeriert wird nach Datum
    auf('a1-3', 'b1', '2025-11-12'), auf('a1-E', 'b1', '2025-09-26'), auf('a1-2', 'b1', '2025-10-20'), auf('a1-4', 'b1', '2026-05-21'), auf('a1-5', 'b1', '2026-06-24'),
    ab('d1-1', 'b1', '2025-12-04'), ab('d1-2', 'b1', '2025-12-16'), ab('d1-3', 'b1', '2026-04-28'), ab('d1-4', 'b1', '2026-05-21'), ab('d1-5', 'b1', '2026-07-01'),
    auf('a2-E', 'b2', '2026-03-23'), ab('d2-1', 'b2', '2026-05-18'),
    auf('a5-E', 'b5', '2025-10-09'), ab('d5-1', 'b5', '2025-11-24'), ab('d5-S', 'b5', '2026-07-28', true),
  ],
  positionen: [
    { id: 't1', oz: '1', art: 'titel', kurztext: 'Allgemeines' },
    { id: 'p111', oz: '1.1.1', art: 'leistung', kurztext: 'Fassadengerüst', langtext: 'Langtext', einheit: 'm²', mietPositionId: 'p112', grundvorhaltungWochen: 8 },
    { id: 'p112', oz: '1.1.2', art: 'miete', kurztext: 'Fassadengerüst vorhalten' },
    { id: 'p1519', oz: '1.5.19', art: 'leistung', kurztext: 'Schutztunnel', einheit: 'm²', mietPositionId: 'p1520', grundvorhaltungWochen: 8 },
    { id: 'p1520', oz: '1.5.20', art: 'miete', kurztext: 'Schutztunnel vorhalten' },
    { id: 'p12210', oz: '12.2.10', art: 'leistung', kurztext: 'Innengeländer', einheit: 'm', mietPositionId: 'p12211' },
    { id: 'p12211', oz: '12.2.11', art: 'miete', kurztext: 'Innengeländer vorhalten' },
    { id: 'p211', oz: '2.1.1', art: 'leistung', kurztext: 'Tagespauschale', einheit: 'Stk.' },
  ],
  zeilen: [
    z('G0010', 'p111', 'b1', { laenge: '9,50', hoehe: '16,20', aufbauEreignisId: 'a1-E', abbauEreignisId: 'd1-3' }),
    z('G0830', 'p111', 'b1', { laenge: '2,00', hoehe: '16,20', teilabbauVon: 'G0010', abbauEreignisId: 'd1-2' }),
    z('G0020', 'p111', 'b1', { laenge: 62, hoehe: 16.2, aufbauEreignisId: 'a1-E' }),
    z('G1900', 'p111', 'b1', { laenge: '2,50', hoehe: '16,20', teilabbauVon: 'G0020', abbauEreignisId: 'd1-4' }),
    z('G0030', 'p111', 'b1', { laenge: '12,30', hoehe: '16,20', aufbauEreignisId: 'a1-2' }),
    z('G0050', 'p111', 'b1', { anzahl: -1, laenge: '5,00', hoehe: '1,50', aufbauEreignisId: 'a1-2' }),
    z('G0450', 'p111', 'b1', { laenge: '24,70', hoehe: '18,70', aufbauEreignisId: 'a1-3', abbauEreignisId: 'd1-1' }),
    z('G1960', 'p111', 'b1', { laenge: '12,50', hoehe: '5,00', aufbauEreignisId: 'a1-4' }),
    z('G2350', 'p111', 'b1', { laenge: '7,50', hoehe: '5,00', teilabbauVon: 'G1960', abbauEreignisId: 'd1-5' }),
    z('G2180', 'p111', 'b1', { laenge: '12,50', hoehe: '2,00', aufbauEreignisId: 'a1-5' }),
    z('G2360', 'p111', 'b1', { laenge: '7,50', hoehe: '2,00', teilabbauVon: 'G2180', abbauEreignisId: 'd1-5' }),
    z('G1000', 'p111', 'b2', { laenge: '2,50', hoehe: '5,30', aufbauEreignisId: 'a2-E', abbauEreignisId: 'd2-1' }),
    z('G0430', 'p1519', 'b5', { laenge: '32,50', hoehe: '2,65+2,5+2,65', aufbauEreignisId: 'a5-E', abbauEreignisId: 'd5-S' }),
    z('G0510', 'p1519', 'b5', { laenge: '12,50', hoehe: '2,65+2,5+2,65', teilabbauVon: 'G0430', abbauEreignisId: 'd5-1' }),
    z('G2390', 'p12210', 'b1', { anzahl: 2, laenge: '14,5', aufbauEreignisId: 'a1-5' }),
    z('G2400', 'p12210', 'b1', { anzahl: 2, laenge: '7,5', teilabbauVon: 'G2390', abbauEreignisId: 'd1-5' }),
    z('G0990', 'p211', 'b2', { anzahl: 1, aufbauEreignisId: 'a2-E' }),
  ],
}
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
  })
  it('leer heißt nicht beteiligt, Unlesbares wird nie stillschweigend gerechnet', () => {
    expect(faktor('')).toBeNull()
    expect(faktor(null)).toBeNull()
    for (const v of ['abc', '2,5m', '3/2', '1,2,3', '=2+2', '2**3']) expect(faktor(v), v).toBeNaN()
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
