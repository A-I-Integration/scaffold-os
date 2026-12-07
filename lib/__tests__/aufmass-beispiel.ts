import type { Aufmass, AmEreignis, AmZeile } from '../aufmass-kern'

// Zahlen und Daten aus einer durchgerechneten Abrechnung (Mengen, Wochen, Summen); Bezeichnungen frei gewählt.
const auf = (id: string, bereichId: string, datum: string): AmEreignis => ({ id, bereichId, art: 'aufbau', datum })
const ab = (id: string, bereichId: string, datum: string, schluss = false): AmEreignis => ({ id, bereichId, art: 'abbau', datum, schluss })
export const z = (kennung: string, positionId: string, bereichId: string, m: Partial<AmZeile>): AmZeile => ({ id: kennung, kennung, positionId, bereichId, bezeichnung: `Achse ${kennung}`, ...m })

export const AUFMASS: Aufmass = {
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
    { id: 'p111', oz: '1.1.1', art: 'leistung', kurztext: 'Fassadengerüst', langtext: 'Stahlrohr-Fassadengerüst als Arbeits- und Schutzgerüst aufbauen und wieder abbauen, einschließlich der inneren Absturzsicherung.\nGerüstgruppe 3, Belastbarkeit bis 2 kN/m², Breite der Belagflächen 0,9 m, Höhenabstand der Arbeitslagen 2,00 m.\nArbeitslagen einseitig mit dreiteiligem Seitenschutz, Verankerung entsprechend den bauseitigen Erfordernissen.\nGrundvorhaltezeit 8 Wochen', einheit: 'm²', mietPositionId: 'p112', grundvorhaltungWochen: 8 },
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
