import { describe, it, expect } from 'vitest';
import { LEERE_BAUSTELLE, baustelleAusgefuellt, projektAusManuellerAnfrage } from '../anfrage-neu';

describe('anfrage-neu', () => {
  it('leere Baustelle gilt nicht als ausgefüllt, Land allein zählt nicht', () => {
    expect(baustelleAusgefuellt(LEERE_BAUSTELLE())).toBe(false);
    expect(baustelleAusgefuellt({ ...LEERE_BAUSTELLE(), adresse: 'Weg 1' })).toBe(true);
  });
  it('baut das Projekt wie bei übernommenen Anfragen', () => {
    const p = projektAusManuellerAnfrage({ name: ' Neubau ', adresse: ' Weg 1 ', land: 'Deutschland', beschreibung: ' Fassade ' }, { id: 'k1', name: 'Bau GmbH' });
    expect(p).toMatchObject({ name: 'Neubau', adresse: 'Weg 1', customer_id: 'k1', status: 'active' });
    expect(p.data.step1).toMatchObject({ name: 'Bau GmbH', adresse: 'Weg 1', gewerke: ['allgemein'], dauer: '30', bemerkung: 'Fassade' });
    expect(p.data.angebotsStatus).toBe('erstellt');
  });
  it('Name fällt auf Adresse zurück, Adresse auf Platzhalter', () => {
    expect(projektAusManuellerAnfrage({ ...LEERE_BAUSTELLE(), adresse: 'Weg 1' }, { id: 'k', name: 'X' }).name).toBe('Weg 1');
    expect(projektAusManuellerAnfrage({ ...LEERE_BAUSTELLE(), name: 'Halle' }, { id: 'k', name: 'X' }).adresse).toBe('(Adresse nachtragen)');
  });
});
