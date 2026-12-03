import { describe, it, expect } from 'vitest';
import { offeneEinsaetze } from '../vorschlaege';

const heute = '2026-12-03';
describe('offeneEinsaetze', () => {
  it('schlägt Aufbau zum Beginn und Abbau zum Ende vor', () => {
    expect(offeneEinsaetze({ beginn: '2026-12-07', ende: '2026-12-20' }, heute)).toEqual([
      { art: 'aufbau', datum: '2026-12-07', ueberfaellig: false }, { art: 'abbau', datum: '2026-12-20', ueberfaellig: false },
    ]);
  });
  it('geplante Einsätze der Art verschwinden, abgesagte zählen nicht', () => {
    const r = offeneEinsaetze({ beginn: '2026-12-07', ende: '2026-12-20', dispo_einsaetze: [{ art: 'aufbau', datum: '2026-12-07', status: 'geplant' }, { art: 'abbau', datum: '2026-12-20', status: 'abgesagt' }] }, heute);
    expect(r.map((x) => x.art)).toEqual(['abbau']);
  });
  it('überfällig, wenn der Tag vorbei und nichts geplant ist', () => {
    expect(offeneEinsaetze({ beginn: '2026-11-20', ende: '2026-11-30' }, heute).every((x) => x.ueberfaellig)).toBe(true);
  });
  it('Verlängerung verschiebt den Abbau', () => {
    expect(offeneEinsaetze({ ende: '2026-12-20', verlaengert: '2027-01-10' }, heute)[0]).toMatchObject({ art: 'abbau', datum: '2027-01-10' });
  });
  it('kein Aufbau mehr, wenn die Baustelle schon steht; abgeschlossene bleiben still; ohne Termin nichts', () => {
    expect(offeneEinsaetze({ beginn: '2026-12-01', ende: '2026-12-20', dispo_phase: 'standzeit' }, heute).map((x) => x.art)).toEqual(['abbau']);
    expect(offeneEinsaetze({ beginn: '2026-12-01', ende: '2026-12-20', dispo_phase: 'abgeschlossen' }, heute)).toEqual([]);
    expect(offeneEinsaetze({}, heute)).toEqual([]);
  });
});
