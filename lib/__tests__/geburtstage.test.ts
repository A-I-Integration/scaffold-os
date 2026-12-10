import { describe, it, expect } from 'vitest';
import { anstehendeGeburtstage, geburtstagImJahr, geschenkSichtbar, naechsterGeburtstag } from '../geburtstage';

describe('Geburtstage', () => {
  it('nächster Geburtstag: heute zählt mit, danach nächstes Jahr', () => {
    expect(naechsterGeburtstag('1990-12-12', '2026-12-09')).toBe('2026-12-12');
    expect(naechsterGeburtstag('1990-12-09', '2026-12-09')).toBe('2026-12-09');
    expect(naechsterGeburtstag('1990-12-08', '2026-12-09')).toBe('2027-12-08');
    expect(naechsterGeburtstag(null, '2026-12-09')).toBeNull();
    expect(naechsterGeburtstag('kaputt', '2026-12-09')).toBeNull();
  });
  it('29. Februar: in Nicht-Schaltjahren am 28. Februar', () => {
    expect(geburtstagImJahr('1992-02-29', 2027)).toBe('2027-02-28');
    expect(geburtstagImJahr('1992-02-29', 2028)).toBe('2028-02-29');
    expect(naechsterGeburtstag('1992-02-29', '2027-02-01')).toBe('2027-02-28');
  });
  it('Jahreswechsel: 30.12. blickt auf den 01.01.', () => {
    expect(naechsterGeburtstag('1985-01-01', '2026-12-30')).toBe('2027-01-01');
    const e = anstehendeGeburtstage([{ id: 'a', first_name: 'Anna', last_name: 'Alt' }], [{ employee_id: 'a', geburtsdatum: '1985-01-01' }], new Set(), '2026-12-30');
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ datum: '2027-01-01', inTagen: 2 });
  });
  it('meldet nur 0 bis 3 Tage vorher, nur aktive und nur einmal', () => {
    const ma = [
      { id: 'a', first_name: 'Anna', last_name: 'Alt', status: 'active' },
      { id: 'b', first_name: 'Ben', last_name: 'Bau', status: 'active' },
      { id: 'c', first_name: 'Cem', last_name: 'Cut', status: 'inactive' },
      { id: 'd', first_name: 'Dora', last_name: 'Dach' },
    ];
    const p = [
      { employee_id: 'a', geburtsdatum: '1990-12-12' }, // in 3 Tagen
      { employee_id: 'b', geburtsdatum: '1990-12-13' }, // in 4 Tagen: noch nicht
      { employee_id: 'c', geburtsdatum: '1990-12-10' }, // nicht aktiv
      { employee_id: 'd', geburtsdatum: '1990-12-09' }, // heute
    ];
    const e = anstehendeGeburtstage(ma, p, new Set(), '2026-12-09');
    expect(e.map((x) => [x.mitarbeiter, x.inTagen])).toEqual([['Dora Dach', 0], ['Anna Alt', 3]]);
    // schon gemeldet: nicht noch einmal
    expect(anstehendeGeburtstage(ma, p, new Set(['geburtstag:a|2026-12-12']), '2026-12-09').map((x) => x.mitarbeiter)).toEqual(['Dora Dach']);
    // nächstes Jahr wieder (anderes Datum)
    expect(anstehendeGeburtstage(ma, p, new Set(['geburtstag:a|2026-12-12']), '2027-12-09').map((x) => x.mitarbeiter)).toEqual(['Dora Dach', 'Anna Alt']);
  });
  it('Geschenk ist ab dem Datum sichtbar, ohne Datum sofort', () => {
    expect(geschenkSichtbar(null, '2026-12-09')).toBe(true);
    expect(geschenkSichtbar('2026-12-12', '2026-12-11')).toBe(false);
    expect(geschenkSichtbar('2026-12-12', '2026-12-12')).toBe(true);
  });
});
