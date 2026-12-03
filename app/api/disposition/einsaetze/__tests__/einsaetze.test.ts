import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/auth', () => ({
  pruefeRolle: vi.fn(async () => ({ ok: true, userId: 'u1', role: 'admin' })),
  serverErrorResponse: () => new Response('{"success":false}', { status: 500 }),
}));

import { POST, GET } from '../route';

const P = '11111111-1111-4111-8111-111111111111';
const M = '22222222-2222-4222-8222-222222222222';
const F = '33333333-3333-4333-8333-333333333333';

let aufrufe: { pfad: string; methode: string; body?: string }[] = [];
function mockDb(overrides: Record<string, unknown> = {}) {
  aufrufe = [];
  globalThis.fetch = vi.fn(async (u: string, init?: RequestInit) => {
    const pfad = String(u).split('/rest/v1/')[1];
    aufrufe.push({ pfad, methode: init?.method || 'GET', body: init?.body as string });
    const tabelle = pfad.split('?')[0];
    const antwort = (tabelle in overrides ? overrides[tabelle] : tabelle === 'dispo_einsaetze' && init?.method === 'POST' ? [{ id: 'neu-1' }] : []);
    return new Response(JSON.stringify(antwort), { status: 200 });
  }) as never;
}
const req = (body: unknown) => new Request('http://x/api/disposition/einsaetze', { method: 'POST', body: JSON.stringify(body) }) as never;

beforeEach(() => mockDb());

describe('POST /api/disposition/einsaetze', () => {
  it('lehnt fehlende Baustelle und falsche Zeiten ab', async () => {
    expect((await POST(req({ datum: '2026-12-07' }))).status).toBe(400);
    expect((await POST(req({ project_id: P, datum: '2026-12-07', start_zeit: '12:00', ende_zeit: '08:00' }))).status).toBe(400);
  });
  it('speichert einen sauberen Einsatz mit Ressourcen und Verlauf', async () => {
    mockDb({ employees: [{ id: M, first_name: 'Max', last_name: 'M' }], projects: [{}] });
    const r = await POST(req({ project_id: P, datum: '2026-12-07', ressourcen: [{ typ: 'mitarbeiter', id: M, rolle: 'monteur' }] }));
    expect(r.status).toBe(200);
    expect(aufrufe.some((a) => a.pfad.startsWith('dispo_einsatz_ressourcen') && a.methode === 'POST')).toBe(true);
    expect(aufrufe.some((a) => a.pfad.startsWith('dispo_aenderungen') && a.methode === 'POST')).toBe(true);
  });
  it('Abwesenheit ist ein Konflikt (409), nichts wird gespeichert', async () => {
    mockDb({ employees: [{ id: M, first_name: 'Max', last_name: 'M' }], absences: [{ employee_id: M, start_date: '2026-12-01', end_date: '2026-12-31' }], projects: [{}] });
    const r = await POST(req({ project_id: P, datum: '2026-12-07', ressourcen: [{ typ: 'mitarbeiter', id: M }] }));
    expect(r.status).toBe(409);
    expect(aufrufe.some((a) => a.pfad.startsWith('dispo_einsaetze') && a.methode === 'POST')).toBe(false);
  });
  it('Warnung braucht Begründung und wird dann als Ausnahme protokolliert', async () => {
    const db = { employees: [{ id: M, first_name: 'Max', last_name: 'M', fuehrerschein_klassen: ['B'] }], vehicles: [{ id: F, name: 'LKW', zulaessiges_gesamtgewicht_kg: 18000 }], projects: [{}] };
    mockDb(db);
    const ress = [{ typ: 'mitarbeiter', id: M, rolle: 'fahrer' }, { typ: 'fahrzeug', id: F }];
    const ohne = await POST(req({ project_id: P, datum: '2026-12-07', ressourcen: ress }));
    expect(ohne.status).toBe(409);
    expect((await ohne.json()).begruendung_noetig).toBe(true);
    mockDb(db);
    const mit = await POST(req({ project_id: P, datum: '2026-12-07', ressourcen: ress, ausnahme_begruendung: 'Fahrer mit CE kommt später' }));
    expect(mit.status).toBe(200);
    expect(aufrufe.some((a) => a.pfad.startsWith('dispo_ausnahmen') && a.methode === 'POST')).toBe(true);
  });
});

describe('Spiegel für „Meine Touren“', () => {
  it('trägt das Tagesprojekt des Mitarbeiters ein (nur als Disposition markiert)', async () => {
    mockDb({ employees: [{ id: M, first_name: 'Max', last_name: 'M' }], projects: [{}],
      dispo_einsaetze: [{ project_id: P, start_zeit: '07:00', dispo_einsatz_ressourcen: [{ typ: 'mitarbeiter', employee_id: M }] }] });
    const r = await POST(req({ project_id: P, datum: '2026-12-07', ressourcen: [{ typ: 'mitarbeiter', id: M, rolle: 'monteur' }] }));
    expect(r.status).toBe(200);
    const spiegel = aufrufe.find((a) => a.pfad.startsWith('taeglicher_einsatz') && a.methode === 'POST');
    expect(spiegel?.pfad).toContain('on_conflict=employee_id,einsatz_datum');
    expect(spiegel?.body).toContain('"notiz":"Disposition"');
  });
  it('entfernt nur eigene Zeilen, wenn der Mitarbeiter an dem Tag keinen Einsatz mehr hat', async () => {
    mockDb({ employees: [{ id: M, first_name: 'Max', last_name: 'M' }], projects: [{}], dispo_einsaetze: [{ project_id: P, start_zeit: '07:00', dispo_einsatz_ressourcen: [{ typ: 'mitarbeiter', employee_id: '99999999-9999-4999-8999-999999999999' }] }] });
    await POST(req({ project_id: P, datum: '2026-12-07', ressourcen: [{ typ: 'mitarbeiter', id: M }] }));
    const del = aufrufe.find((a) => a.pfad.startsWith('taeglicher_einsatz') && a.methode === 'DELETE');
    expect(del?.pfad).toContain('notiz=eq.Disposition');
  });
});

describe('Zeitraum der Baustelle', () => {
  it('Einsatz vor Projektbeginn wird abgelehnt', async () => {
    mockDb({ projects: [{ beginn: '2026-12-10', ende: '2026-12-20', verlaengert: null }] });
    const r = await POST(req({ project_id: P, datum: '2026-12-07' }));
    expect(r.status).toBe(409);
    expect((await r.json()).befunde[0].regel).toBe('zeitraum');
  });
  it('Verlängerung zählt zum Zeitraum', async () => {
    mockDb({ projects: [{ beginn: '2026-12-01', ende: '2026-12-05', verlaengert: '2026-12-31' }] });
    expect((await POST(req({ project_id: P, datum: '2026-12-07' }))).status).toBe(200);
  });
});

describe('GET', () => {
  it('verlangt start und end', async () => {
    expect((await GET(new Request('http://x/api/disposition/einsaetze') as never)).status).toBe(400);
  });
});
