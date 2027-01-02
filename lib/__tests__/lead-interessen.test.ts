import { describe, it, expect } from 'vitest';
import { interessenBereinigen, interessenLabels, LEAD_INTERESSEN } from '@/lib/lead-interessen';

describe('lead-interessen', () => {
  it('filtert unbekannte Werte, Duplikate und Nicht-Strings', () => {
    expect(interessenBereinigen(['lager', 'lager', 'xyz', 5, null, 'aufmass'])).toEqual(['aufmass', 'lager']);
  });
  it('liefert bei Nicht-Array eine leere Liste', () => {
    expect(interessenBereinigen(undefined)).toEqual([]);
    expect(interessenBereinigen('lager')).toEqual([]);
    expect(interessenBereinigen({ 0: 'lager' })).toEqual([]);
  });
  it('behält die Reihenfolge der Liste', () => {
    const alle = LEAD_INTERESSEN.map((i) => i.id);
    expect(interessenBereinigen([...alle].reverse())).toEqual(alle);
  });
  it('Labels passen zu den IDs', () => {
    expect(interessenLabels(['cad', 'zeit'])).toEqual(['CAD & Punktwolke', 'Zeiterfassung']);
    expect(interessenLabels([])).toEqual([]);
  });
});
