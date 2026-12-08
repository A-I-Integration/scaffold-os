import { describe, it, expect } from 'vitest';
import { pruefePersonalnummer, pnrVon, leseMitPersonalnummer } from '../personalnummer';
import { stundenCsv } from '../steuerberater-paket';

describe('Personalnummer', () => {
  it('leer ist erlaubt', () => expect(pruefePersonalnummer('  ')).toEqual({ ok: true, wert: null }));
  it('trimmt und akzeptiert Ziffern', () => expect(pruefePersonalnummer(' 1001 ')).toEqual({ ok: true, wert: '1001' }));
  it('lehnt Sonderzeichen und zu lange Werte ab', () => {
    expect(pruefePersonalnummer('10 01').ok).toBe(false);
    expect(pruefePersonalnummer('1'.repeat(16)).ok).toBe(false);
  });
  it('Export nimmt die Nummer, sonst das Kürzel aus der ID', () => {
    expect(pnrVon('aaaaaaaa-1111', '1001')).toBe('1001');
    expect(pnrVon('aaaaaaaa-1111', null)).toBe('AAAAAAAA');
    expect(pnrVon('aaaaaaaa-1111', '  ')).toBe('AAAAAAAA');
  });
  it('Stunden-CSV verwendet die Personalnummer', () => {
    const r = stundenCsv([{ id: 'aaaaaaaa-1111', first_name: 'Anna', last_name: 'Beispiel', personalnummer: '1001' }, { id: 'bbbbbbbb-2222', first_name: 'Ben', last_name: 'Test' }],
      { 'aaaaaaaa-1111': [{ employee_id: 'aaaaaaaa-1111', work_date: '2026-11-03', hours: 8 }], 'bbbbbbbb-2222': [{ employee_id: 'bbbbbbbb-2222', work_date: '2026-11-03', hours: 7 }] });
    const z = r.csv.split('\r\n');
    expect(z[1].startsWith('"1001";')).toBe(true);
    expect(z[2].startsWith('"BBBBBBBB";')).toBe(true);
  });
  it('liest ohne Spalte weiter, wenn die Abfrage mit Personalnummer scheitert', async () => {
    const aufrufe: string[] = [];
    const r = await leseMitPersonalnummer<{ id: string }>('x?select=id,first_name', async (e) => { aufrufe.push(e); if (e.includes('personalnummer')) throw new Error('column'); return [{ id: '1' }]; });
    expect(r).toEqual([{ id: '1' }]);
    expect(aufrufe).toEqual(['x?select=id,personalnummer,first_name', 'x?select=id,first_name']);
  });
});
