import { describe, it, expect } from 'vitest';
import { schlageMaterialVor, type VorschlagEingabe } from '../material-vorschlag';

const lager = [
  { id: 'a1', name: 'Rahmen 2,0 m', sku: 'R-200', quantity: 500, unit: 'Stk' },
  { id: 'a2', name: 'Bodenbelag', sku: 'B-300', quantity: 400, unit: 'Stk' },
];
const basis = (o: Partial<VorschlagEingabe> = {}): VorschlagEingabe => ({
  art: 'aufbau', materialList: [{ name: 'Rahmen 2,0 m', quantity: 56, articleNumber: 'R-200' }, { name: 'Bodenbelag', quantity: 80 }],
  lager, baustellenbestand: {}, geplantZur: {}, geplantVon: {}, ...o,
});

describe('Aufbau/Lieferung', () => {
  it('nimmt den Bedarf aus dem Aufmaß, Zuordnung über Artikelnummer, sonst Name', () => {
    const v = schlageMaterialVor(basis());
    expect(v.zeilen.map((z) => [z.inventory_id, z.menge, z.richtung])).toEqual([['a1', 56, 'zur_baustelle'], ['a2', 80, 'zur_baustelle']]);
  });
  it('zieht Baustellenbestand und bereits Geplantes ab', () => {
    const v = schlageMaterialVor(basis({ baustellenbestand: { a1: 20 }, geplantZur: { a1: 30, a2: 80 } }));
    expect(v.zeilen).toEqual([{ inventory_id: 'a1', name: 'Rahmen 2,0 m', menge: 6, richtung: 'zur_baustelle' }]);
  });
  it('meldet unbekannte Artikel und abweichende Einheiten, rät nicht', () => {
    const v = schlageMaterialVor(basis({ materialList: [{ name: 'Mystery', quantity: 3 }, { name: 'Bodenbelag', quantity: 5, unit: 'm2' }] }));
    expect(v.zeilen).toEqual([]);
    expect(v.nichtGefunden).toEqual(['Mystery']);
    expect(v.einheitAbweichend).toEqual(['Bodenbelag']);
  });
  it('fasst doppelte Zeilen desselben Artikels zusammen und rundet auf', () => {
    const v = schlageMaterialVor(basis({ materialList: [{ name: 'Rahmen 2,0 m', quantity: 10.2 }, { name: 'Rahmen 2,0 m', quantity: 5 }] }));
    expect(v.zeilen[0].menge).toBe(16);
  });
});

describe('Abbau/Abholung', () => {
  it('schlägt zurück, was laut Bestand auf der Baustelle liegt, abzüglich geplanter Rückführung', () => {
    const v = schlageMaterialVor(basis({ art: 'abbau', baustellenbestand: { a1: 56, a2: 80 }, geplantVon: { a2: 80, a1: 6 } }));
    expect(v.zeilen).toEqual([{ inventory_id: 'a1', name: 'Rahmen 2,0 m', menge: 50, richtung: 'von_baustelle' }]);
  });
  it('für andere Arten kein Vorschlag', () => {
    expect(schlageMaterialVor(basis({ art: 'service' })).zeilen).toEqual([]);
  });
});
