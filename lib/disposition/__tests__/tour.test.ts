import { describe, it, expect } from 'vitest';
import { baueTourBody, type TourEinsatz } from '../tour';

const e = (id: string, start: string | null, pid: string, fahrer: string[] = [], ma: string[] = [], tour: string | null = null): TourEinsatz => ({ id, start_zeit: start, project_id: pid, fahrer_ids: fahrer, mitarbeiter_ids: ma, tour_id: tour });

describe('baueTourBody', () => {
  it('sortiert Anfahrten nach Startzeit, Fahrer zuerst, keine Dubletten', () => {
    const r = baueTourBody([e('b', '13:00', 'p2', [], ['m2', 'm1']), e('a', '07:30', 'p1', ['m1'], ['m1', 'm3']), e('c', '15:00', 'p1', ['m1'])], '2026-12-07', 'f1', 'LKW 1');
    expect(r.body?.project_ids).toEqual(['p1', 'p2']);
    expect(r.body?.team_employee_ids).toEqual(['m1', 'm3', 'm2']);
    expect(r.body?.planned_start_time).toBe('07:30');
    expect(r.body?.name).toContain('LKW 1');
  });
  it('verlangt einen Fahrer', () => {
    expect(baueTourBody([e('a', '07:00', 'p1', [], ['m1'])], '2026-12-07', 'f1', 'LKW').fehler).toContain('Fahrer');
  });
  it('legt keine zweite Tour für dieselben Einsätze an', () => {
    expect(baueTourBody([e('a', '07:00', 'p1', ['m1'], [], 't1')], '2026-12-07', 'f1', 'LKW').fehler).toContain('schon eine Tour');
  });
  it('ohne Einsätze kein Body', () => {
    expect(baueTourBody([], '2026-12-07', 'f1', 'LKW').fehler).toBeTruthy();
  });
});
