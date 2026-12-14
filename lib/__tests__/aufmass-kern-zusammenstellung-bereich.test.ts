import { describe, it, expect } from 'vitest'
import { berechneAufmass, type Aufmass } from '@/lib/aufmass-kern'

// Nachrechnung einer vollständigen Abrechnungs-Zusammenstellung (ein Bereich, 21 Maßzeilen mit Teilabbauten und Abzügen,
// Abrechnungsende 31.01.2027). Die Sollwerte stammen aus einer real gedruckten Abrechnung; die Regeln im Kern sind allgemein
// und wurden nicht an diese Zahlen angepasst. Jede Mietzeile wird einzeln geprüft (Wochen, Basismenge, Menge).
const B = 'hw'
const ev = (id: string, art: 'aufbau'|'abbau', datum: string, schluss = false) => ({ id, bereichId: B, art, datum, schluss })
const ereignisse = [
  ev('E','aufbau','2025-09-26'), ev('A2','aufbau','2025-10-20'), ev('A3','aufbau','2025-11-12'), ev('A4','aufbau','2025-12-05'),
  ev('A5','aufbau','2025-12-16'), ev('A6','aufbau','2026-01-21'), ev('A7','aufbau','2026-05-21'), ev('A8','aufbau','2026-06-24'),
  ev('A9','aufbau','2026-07-17'), ev('A10','aufbau','2026-08-28'),
  ev('D1','abbau','2025-12-04'), ev('D2','abbau','2025-12-16'), ev('D3','abbau','2026-01-05'), ev('D4','abbau','2026-04-28'),
  ev('D5','abbau','2026-05-21'), ev('D6','abbau','2026-07-01'),
]
const positionen = [
  { id: 'p111', oz: '1.1.1', art: 'leistung' as const, kurztext: 'Fassadengerüst', einheit: 'm²', mietPositionId: 'p112', grundvorhaltungWochen: 8 },
  { id: 'p112', oz: '1.1.2', art: 'miete' as const, kurztext: 'Vorhaltung' },
]
const z = (kennung: string, bezeichnung: string, anzahl: string|number|null, laenge: string|number|null, hoehe: string|number|null, auf: string|null, ab: string|null, teilabbauVon: string|null = null) =>
  ({ id: kennung, kennung, positionId: 'p111', bereichId: B, bezeichnung, anzahl, laenge, hoehe, aufbauEreignisId: auf, abbauEreignisId: ab, teilabbauVon })
const zeilen = [
  z('1-G0010','Achse 14 / A-B', null, '9,50', '16,20', 'E', 'D4'),
  z('1-G0830','Ecke Achse 14 zu Achse B', null, '2,00', '16,20', null, 'D2', '1-G0010'),
  z('1-G0020','Achse A / 1-14', null, '62,00', '16,20', 'E', null),
  z('1-G1900','Teildemo Eckfeld', null, '2,50', '16,20', null, 'D5', '1-G0020'),
  z('1-G0030','Achse 1 / A-B', null, '12,30', '16,20', 'A2', null),
  z('1-G0040','Achse B / 1-7', null, '26,40', '15,85', 'A2', null),
  z('1-G0050','Achse B / 1-3 abzügl. Treppe', -1, '5,00', '1,50', 'A2', null),
  z('1-G0060','Achse B / 6-7 abzügl. Podest', -1, '2,50', '1,20', 'A2', null),
  z('1-G0450','Achse B / 9-14', null, '24,70', '18,70', 'A3', 'D1'),
  z('1-G0460','Achse B / 9-14 abzügl. Hang', -1, '5,00', '2,00', 'A3', 'D1'),
  z('1-G0750','Achse B / 7-9 auf Verbinder', null, '7,00', '4,45', 'A4', 'D3'),
  z('1-G1960','Achse D / 10-14', null, '12,50', '5,00', 'A7', null),
  z('1-G2350','Teilabbau', null, '7,50', '5,00', null, 'D6', '1-G1960'),
  z('1-G2180','Achse D / 10-14', null, '12,50', '2,00', 'A8', null),
  z('1-G2360','Teilabbau', null, '7,50', '2,00', null, 'D6', '1-G2180'),
  z('1-G2240','Achse 14 / A-C', null, '5,00', '6,80', 'A8', null),
  z('1-G2430','Achse 14 / A-C', null, '5,00', '2,00', 'A9', null),
  z('1-G2470','Achse 14 / A-C Eckverbindung', null, '1,80', '8,80', 'A10', null),
  z('1-G2480','Achse 14 / A-C', null, '6,50', '2,00', 'A10', null),
  z('1-G2450','Achse C / 11-14', null, '15,00', '7,00', 'A10', null),
  z('1-G2460','Achse C / 13-14', null, '1,50', '4,00', 'A10', null),
]
const aufmass: Aufmass = { bereiche: [{ id: B, nr: 1, bezeichnung: 'Bereich 1' }], ereignisse, positionen, zeilen }

const SOLL_MIETE: Record<string, [number, number, number]> = {
  '1-G0010M': [23, 121.5, 2794.5], '1-G0830M': [4, 32.4, 129.6], '1-G0020M': [62, 963.9, 59761.8], '1-G1900M': [26, 40.5, 1053],
  '1-G0030M': [59, 199.26, 11756.34], '1-G0040M': [59, 418.44, 24687.96], '1-G0050M': [59, -7.5, -442.5], '1-G0060M': [59, -3, -177],
  '1-G1960M': [28, 25, 700], '1-G2180M': [23, 10, 230], '1-G2240M': [23, 34, 782], '1-G2430M': [20, 10, 200],
  '1-G2470M': [14, 15.84, 221.76], '1-G2480M': [14, 13, 182], '1-G2450M': [14, 105, 1470], '1-G2460M': [14, 6, 84],
}

describe('Vollständige Zusammenstellung eines Bereichs', () => {
  const e = berechneAufmass(aufmass, { abrechnungsende: '2027-01-31' })
  const p111 = e.positionen.find(p => p.position.id === 'p111')!
  const p112 = e.positionen.find(p => p.position.id === 'p112')!
  it('Leistungsposition: Menge und abgebaut', () => {
    expect(p111.summeMenge).toBeCloseTo(2519.88, 3)
    expect(p111.summeAbgebaut).toBeCloseTo(729.94, 3)
    expect(e.hinweise).toEqual([])
  })
  it('Vorhalteposition: Summe und jede Mietzeile', () => {
    expect(p112.summeMenge).toBeCloseTo(103433.46, 3)
    const miet = p112.mietZeilen ?? []
    expect(miet).toHaveLength(16)
    for (const m of miet) {
      const soll = SOLL_MIETE[m.kennung]
      expect(soll, m.kennung).toBeDefined()
      expect([m.wochen, m.basismenge, m.menge], m.kennung).toEqual(soll)
    }
    // Zeilen mit Abbau vor dem Mietbeginn (Abbau innerhalb der 8 Wochen) erzeugen keine Miete
    for (const k of ['1-G0450M', '1-G0460M', '1-G0750M', '1-G2350M', '1-G2360M']) expect(miet.find(m => m.kennung === k)).toBeUndefined()
  })
  it('vorläufige Zeilen enden am Abrechnungsende, abgebaute am Abbautag', () => {
    const miet = p112.mietZeilen ?? []
    expect(miet.find(m => m.kennung === '1-G0020M')).toMatchObject({ vorlaeufig: true, ende: '2027-01-31', beginn: '2025-11-21' })
    expect(miet.find(m => m.kennung === '1-G0010M')).toMatchObject({ vorlaeufig: false, ende: '2026-04-28' })
  })
})
