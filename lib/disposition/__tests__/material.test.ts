import { describe, it, expect } from 'vitest';
import { pruefeMaterial, ladungsgewichtKg, uebergangErlaubt, type MaterialPruefung } from '../material';

const rahmen = { id: 'a1', name: 'Rahmen', quantity: 100, weight_kg: 20 };
const basis = (o: Partial<MaterialPruefung> = {}): MaterialPruefung => ({
  zeilen: [], artikel: [rahmen], reserviert: {}, baustellenbestand: {}, nutzlastKg: 3000, hatFahrzeug: true, ...o,
});

describe('pruefeMaterial', () => {
  it('passt: genug Lager, Ladung unter Nutzlast', () => {
    expect(pruefeMaterial(basis({ zeilen: [{ inventory_id: 'a1', menge: 56, richtung: 'zur_baustelle' }] }))).toEqual([]);
  });
  it('Lager knapp berücksichtigt Reservierungen anderer Einsätze', () => {
    const b = pruefeMaterial(basis({ zeilen: [{ inventory_id: 'a1', menge: 60, richtung: 'zur_baustelle' }], reserviert: { a1: 50 } }));
    expect(b.map((x) => x.regel)).toEqual(['lager_knapp']);
    expect(b[0].schwere).toBe('warnung');
  });
  it('Rückführung größer als Baustellenbestand warnt', () => {
    const b = pruefeMaterial(basis({ zeilen: [{ inventory_id: 'a1', menge: 10, richtung: 'von_baustelle' }], baustellenbestand: { a1: 4 } }));
    expect(b.map((x) => x.regel)).toEqual(['rueckfuehrung']);
  });
  it('Überladung mit bekannten Gewichten ist ein Konflikt', () => {
    const b = pruefeMaterial(basis({ zeilen: [{ inventory_id: 'a1', menge: 100, richtung: 'zur_baustelle' }], nutzlastKg: 1500 }));
    expect(b.find((x) => x.regel === 'nutzlast')?.schwere).toBe('konflikt');
  });
  it('fehlendes Gewicht macht die Nutzlast-Prüfung zur Warnung', () => {
    const b = pruefeMaterial(basis({ artikel: [{ id: 'a1', name: 'Rahmen', quantity: 100, weight_kg: 0 }, { id: 'a2', name: 'Boden', quantity: 100, weight_kg: 30 }],
      zeilen: [{ inventory_id: 'a1', menge: 10, richtung: 'zur_baustelle' }, { inventory_id: 'a2', menge: 100, richtung: 'zur_baustelle' }], nutzlastKg: 1000 }));
    expect(b.map((x) => x.regel).sort()).toEqual(['gewicht_fehlt', 'nutzlast']);
    expect(b.every((x) => x.schwere === 'warnung')).toBe(true);
  });
  it('Material ohne Fahrzeug warnt', () => {
    expect(pruefeMaterial(basis({ hatFahrzeug: false, nutzlastKg: null, zeilen: [{ inventory_id: 'a1', menge: 1, richtung: 'zur_baustelle' }] })).map((x) => x.regel)).toEqual(['kein_fahrzeug']);
  });
  it('Gewicht summiert über alle Zeilen', () => {
    expect(ladungsgewichtKg([{ inventory_id: 'a1', menge: 3, richtung: 'zur_baustelle' }, { inventory_id: 'a1', menge: 2, richtung: 'von_baustelle' }], [rahmen]).kg).toBe(100);
  });
});

describe('Statusübergänge', () => {
  it('Rückbuchung nur für Rückführungen und erst nach unterwegs', () => {
    expect(uebergangErlaubt('von_baustelle', 'unterwegs', 'zurueck_bestaetigt')).toBe(true);
    expect(uebergangErlaubt('von_baustelle', 'geplant', 'zurueck_bestaetigt')).toBe(false);
    expect(uebergangErlaubt('zur_baustelle', 'unterwegs', 'zurueck_bestaetigt')).toBe(false);
  });
  it('Lieferung: geplant → verladen → unterwegs → geliefert, nichts überspringen', () => {
    expect(uebergangErlaubt('zur_baustelle', 'geplant', 'verladen')).toBe(true);
    expect(uebergangErlaubt('zur_baustelle', 'geplant', 'geliefert')).toBe(false);
    expect(uebergangErlaubt('zur_baustelle', 'unterwegs', 'geliefert')).toBe(true);
  });
});
