import { describe, it, expect } from 'vitest';
import { baueFahrten, strecke, mautSchaetzung, type FahrtEinsatz } from '../fahrten';

const e = (id: string, start: string | null, fz: string[], zufahrt: FahrtEinsatz['zufahrt'] = null, fahrer: string[] = []): FahrtEinsatz => ({
  id, art: 'aufbau', start_zeit: start, ende_zeit: null, project_id: 'p' + id, projekt_name: 'Bau ' + id, adresse: 'Straße ' + id, zufahrt, fahrzeug_ids: fz, fahrer_ids: fahrer,
});
const lkw = { id: 'f1', name: 'LKW 1', hoehe_m: 3.6, maut_pro_km_cent: 19 };

describe('baueFahrten', () => {
  it('gruppiert je Fahrzeug und sortiert nach Startzeit', () => {
    const f = baueFahrten([e('a', '13:00', ['f1']), e('b', '07:30', ['f1']), e('c', '08:00', ['f2'])], [lkw, { id: 'f2', name: 'Sprinter' }]);
    expect(f).toHaveLength(2);
    expect(f[0].stopps.map((s) => s.id)).toEqual(['b', 'a']);
  });
  it('Fahrzeuge ohne Einsatz erscheinen nicht', () => {
    expect(baueFahrten([e('a', '07:00', ['f1'])], [lkw, { id: 'f9', name: 'Frei' }])).toHaveLength(1);
  });
  it('prüft die Zufahrt je Stopp und nennt die Baustelle', () => {
    const f = baueFahrten([e('a', '07:00', ['f1'], { zufahrt_max_hoehe_m: 3.0 })], [lkw]);
    expect(f[0].befunde).toHaveLength(1);
    expect(f[0].befunde[0].text).toContain('Bau a');
    expect(f[0].befunde[0].schwere).toBe('konflikt');
  });
  it('sammelt Fahrer ohne Dopplung', () => {
    const f = baueFahrten([e('a', '07:00', ['f1'], null, ['m1']), e('b', '09:00', ['f1'], null, ['m1', 'm2'])], [lkw]);
    expect(f[0].fahrer_ids.sort()).toEqual(['m1', 'm2']);
  });
});

describe('Strecke und Maut', () => {
  const m = [[0, 1000, 2500], [1000, 0, 1800], [2500, 1800, 0]];
  it('summiert entlang der Reihenfolge, Hof → Stopp → Stopp → Hof', () => {
    expect(strecke(m, [0, 1, 2, 0])).toBe(1000 + 1800 + 2500);
    expect(strecke(null, [0, 1])).toBeNull();
    expect(strecke(m, [0])).toBeNull();
  });
  it('fehlender Wert in der Matrix ergibt keine Strecke', () => {
    expect(strecke([[0, null], [null, 0]], [0, 1])).toBeNull();
  });
  it('Maut nur mit Satz und Strecke, auf Cent gerundet', () => {
    expect(mautSchaetzung(100, 19)).toBe(19);
    expect(mautSchaetzung(12.3, 19)).toBe(2.34);
    expect(mautSchaetzung(null, 19)).toBeNull();
    expect(mautSchaetzung(50, null)).toBeNull();
  });
});
