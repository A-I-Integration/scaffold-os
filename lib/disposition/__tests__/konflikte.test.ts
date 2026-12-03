import { describe, it, expect } from 'vitest';
import { pruefeEinsatz, ueberschneiden, hatKonflikt, imBaustellenZeitraum, istBeendet, wirksamesEnde, type PruefEingabe } from '../konflikte';

const basis = (o: Partial<PruefEingabe> = {}): PruefEingabe => ({
  einsatz: { id: 'e1', datum: '2026-12-07', start_zeit: '07:00', ende_zeit: '12:00' },
  ressourcen: [], mitarbeiter: [], fahrzeuge: [], abwesenheiten: [], sperren: [], andere: [], ...o,
});
const lkw = { id: 'f1', name: 'LKW 1', zulaessiges_gesamtgewicht_kg: 18000, hoehe_m: 3.6, breite_m: 2.5, laenge_m: 9 };

describe('Überschneidung', () => {
  it('gleiche Zeit überschneidet, direkt anschließend nicht', () => {
    const a = { id: 'a', datum: '2026-12-07', start_zeit: '07:00', ende_zeit: '12:00' };
    expect(ueberschneiden(a, { ...a, id: 'b', start_zeit: '11:00', ende_zeit: '15:00' })).toBe(true);
    expect(ueberschneiden(a, { ...a, id: 'b', start_zeit: '12:00', ende_zeit: '15:00' })).toBe(false);
  });
  it('ohne Zeiten gilt der ganze Tag; anderer Tag nie', () => {
    const a = { id: 'a', datum: '2026-12-07' };
    expect(ueberschneiden(a, { id: 'b', datum: '2026-12-07', start_zeit: '14:00', ende_zeit: '15:00' })).toBe(true);
    expect(ueberschneiden(a, { id: 'b', datum: '2026-12-08' })).toBe(false);
  });
});

describe('pruefeEinsatz', () => {
  it('Mitarbeiter in zwei Einsätzen zu verschiedenen Zeiten ist erlaubt', () => {
    const b = pruefeEinsatz(basis({
      ressourcen: [{ typ: 'mitarbeiter', id: 'm1' }], mitarbeiter: [{ id: 'm1', name: 'Max' }],
      andere: [{ id: 'e2', datum: '2026-12-07', start_zeit: '13:00', ende_zeit: '17:00', ressourcen: [{ typ: 'mitarbeiter', id: 'm1' }] }],
    }));
    expect(b).toEqual([]);
  });
  it('zeitgleiche Doppelbelegung ist Konflikt', () => {
    const b = pruefeEinsatz(basis({
      ressourcen: [{ typ: 'mitarbeiter', id: 'm1' }], mitarbeiter: [{ id: 'm1', name: 'Max' }],
      andere: [{ id: 'e2', datum: '2026-12-07', start_zeit: '08:00', ende_zeit: '10:00', ressourcen: [{ typ: 'mitarbeiter', id: 'm1' }] }],
    }));
    expect(hatKonflikt(b)).toBe(true);
    expect(b[0].regel).toBe('doppelbelegung');
  });
  it('Abwesenheit und Fahrzeugsperre sind Konflikte', () => {
    const b = pruefeEinsatz(basis({
      ressourcen: [{ typ: 'mitarbeiter', id: 'm1', rolle: 'fahrer' }, { typ: 'fahrzeug', id: 'f1' }],
      mitarbeiter: [{ id: 'm1', name: 'Max', fuehrerschein_klassen: ['CE'] }], fahrzeuge: [lkw],
      abwesenheiten: [{ employee_id: 'm1', start_date: '2026-12-01', end_date: '2026-12-10' }],
      sperren: [{ vehicle_id: 'f1', von: '2026-12-07', bis: '2026-12-07' }],
    }));
    expect(b.map((x) => x.regel).sort()).toEqual(['abwesenheit', 'sperre']);
  });
  it('Fahrzeug zu hoch/schwer für die Zufahrt ist Konflikt', () => {
    const b = pruefeEinsatz(basis({
      ressourcen: [{ typ: 'fahrzeug', id: 'f1' }], fahrzeuge: [lkw],
      zufahrt: { zufahrt_max_hoehe_m: 3.2, zufahrt_max_gewicht_t: 7.5 },
    }));
    expect(b.filter((x) => x.regel === 'zufahrt')).toHaveLength(2);
  });
  it('Führerschein passt nicht -> Warnung, kein Konflikt; ohne Fahrer -> Warnung', () => {
    const b = pruefeEinsatz(basis({
      ressourcen: [{ typ: 'mitarbeiter', id: 'm1', rolle: 'fahrer' }, { typ: 'fahrzeug', id: 'f1' }],
      mitarbeiter: [{ id: 'm1', name: 'Max', fuehrerschein_klassen: ['B'] }], fahrzeuge: [lkw],
    }));
    expect(b.map((x) => x.regel)).toEqual(['fuehrerschein']);
    expect(hatKonflikt(b)).toBe(false);
    const c = pruefeEinsatz(basis({ ressourcen: [{ typ: 'fahrzeug', id: 'f1' }], fahrzeuge: [lkw] }));
    expect(c.map((x) => x.regel)).toEqual(['kein_fahrer']);
  });
  it('fehlende Fahrzeughöhe bei begrenzter Zufahrt warnt', () => {
    const b = pruefeEinsatz(basis({
      ressourcen: [{ typ: 'fahrzeug', id: 'f1' }], fahrzeuge: [{ id: 'f1', name: 'Bus' }],
      zufahrt: { zufahrt_max_hoehe_m: 3 },
    }));
    expect(b.some((x) => x.regel === 'masse_fehlen')).toBe(true);
  });
});

describe('Baustellen-Zeitraum', () => {
  it('Tag innerhalb Beginn/Ende ist ok, davor und danach nicht', () => {
    expect(imBaustellenZeitraum('2026-12-07', '2026-12-01', '2026-12-31')).toBe(true);
    expect(imBaustellenZeitraum('2026-11-30', '2026-12-01', '2026-12-31')).toBe(false);
    expect(imBaustellenZeitraum('2027-01-02', '2026-12-01', '2026-12-31')).toBe(false);
  });
  it('Verlängerung verschiebt das Ende; ohne Termin nie wählbar', () => {
    expect(wirksamesEnde('2026-12-31', '2027-01-15')).toBe('2027-01-15');
    expect(imBaustellenZeitraum('2027-01-10', '2026-12-01', '2026-12-31', '2027-01-15')).toBe(true);
    expect(imBaustellenZeitraum('2026-12-07', null, '2026-12-31')).toBe(false);
    expect(imBaustellenZeitraum('2026-12-07', '2026-12-01', null)).toBe(false);
  });
  it('Einsatz außerhalb des Zeitraums ist ein Konflikt (Server-Prüfung)', () => {
    const b = pruefeEinsatz(basis({ zeitraum: { beginn: '2026-12-10', ende: '2026-12-20' } }));
    expect(b.map((x) => x.regel)).toEqual(['zeitraum']);
    expect(hatKonflikt(b)).toBe(true);
    expect(pruefeEinsatz(basis({ zeitraum: { beginn: null, ende: null } }))).toEqual([]);
  });
});

describe('istBeendet', () => {
  it('endet am eingetragenen Datum, wenn nicht verlängert', () => {
    expect(istBeendet({ ende: '2026-11-30' }, '2026-12-03')).toBe(true);
    expect(istBeendet({ ende: '2026-12-03' }, '2026-12-03')).toBe(false);
    expect(istBeendet({ ende: '2026-11-30', verlaengert: '2026-12-20' }, '2026-12-03')).toBe(false);
    expect(istBeendet({}, '2026-12-03')).toBe(false);
  });
});

describe('offener Abwesenheitsantrag', () => {
  const basis = { einsatz: { id: null, datum: '2026-12-07', start_zeit: null, ende_zeit: null }, ressourcen: [{ typ: 'mitarbeiter', id: 'm1', rolle: null }], mitarbeiter: [{ id: 'm1', name: 'Max' }], fahrzeuge: [], sperren: [], andere: [] } as any;
  it('genehmigt = Konflikt, offen = nur Warnung', () => {
    const a = (status: string) => pruefeEinsatz({ ...basis, abwesenheiten: [{ employee_id: 'm1', start_date: '2026-12-07', end_date: '2026-12-08', status }] });
    expect(a('approved').some((b) => b.schwere === 'konflikt' && b.regel === 'abwesenheit')).toBe(true);
    const o = a('pending');
    expect(o.some((b) => b.schwere === 'konflikt')).toBe(false);
    expect(o.some((b) => b.schwere === 'warnung' && b.regel === 'abwesenheit_offen')).toBe(true);
  });
});
