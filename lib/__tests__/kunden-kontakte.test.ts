import { describe, it, expect } from 'vitest';
import { bereinigeKontakte, LEERER_KONTAKT } from '../kunden-kontakte';

describe('bereinigeKontakte', () => {
  it('ignoriert leere Zeilen', () => {
    expect(bereinigeKontakte([LEERER_KONTAKT(), { ...LEERER_KONTAKT(), name: '  ' }])).toEqual({ kontakte: [], fehler: null });
  });
  it('trimmt und übernimmt Angaben', () => {
    const r = bereinigeKontakte([{ anrede: ' Frau ', name: ' Eva Test ', bezeichnung: 'Buchhaltung', email: ' e@t.de ', phone: '', mobil: ' 0171 1 ', notiz: ' vormittags ' }]);
    expect(r.kontakte).toEqual([{ anrede: 'Frau', name: 'Eva Test', bezeichnung: 'Buchhaltung', email: 'e@t.de', phone: '', mobil: '0171 1', notiz: 'vormittags' }]);
  });
  it('meldet fehlenden Namen', () => {
    expect(bereinigeKontakte([{ ...LEERER_KONTAKT(), email: 'a@b.de' }]).fehler).toMatch(/Name/);
  });
  it('meldet ungültige E-Mail', () => {
    expect(bereinigeKontakte([{ ...LEERER_KONTAKT(), name: 'X', email: 'kaputt' }]).fehler).toMatch(/ungültig/);
  });
});
