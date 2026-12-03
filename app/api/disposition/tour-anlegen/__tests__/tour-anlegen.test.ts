import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/auth', () => ({
  pruefeRolle: vi.fn(async () => ({ ok: true, userId: 'u1', role: 'admin' })),
  serverErrorResponse: () => new Response('{"success":false}', { status: 500 }),
}));
const tourenPost = vi.fn();
vi.mock('@/app/api/tours/route', () => ({ POST: (...a: unknown[]) => tourenPost(...a) }));
import { POST } from '../route';

const F = '33333333-3333-4333-8333-333333333333';
const M1 = '44444444-4444-4444-8444-444444444444';
let aufrufe: { pfad: string; methode: string; body?: string }[] = [];
function db(einsaetze: unknown[]) {
  aufrufe = [];
  globalThis.fetch = vi.fn(async (u: string, init?: RequestInit) => {
    const pfad = String(u).split('/rest/v1/')[1]; aufrufe.push({ pfad, methode: init?.method || 'GET', body: init?.body as string });
    if (pfad.startsWith('dispo_einsaetze') && !init?.method) return new Response(JSON.stringify(einsaetze));
    if (pfad.startsWith('vehicles')) return new Response(JSON.stringify([{ name: 'LKW 1' }]));
    return new Response('[]');
  }) as never;
}
const einsatz = (o: object = {}) => ({ id: 'e1', start_zeit: '07:00', project_id: 'p1', tour_id: null,
  dispo_einsatz_ressourcen: [{ typ: 'fahrzeug', vehicle_id: F }, { typ: 'mitarbeiter', employee_id: M1, rolle: 'fahrer' }], ...o });
const post = (b: unknown) => POST(new Request('http://x', { method: 'POST', body: JSON.stringify(b) }) as never);

beforeEach(() => { tourenPost.mockReset(); });

describe('POST /api/disposition/tour-anlegen', () => {
  it('verlangt Tag und Fahrzeug', async () => { db([]); expect((await post({})).status).toBe(400); });
  it('legt die Tour über die bestehende Touren-Route an und trägt sie an den Einsätzen ein', async () => {
    db([einsatz()]);
    tourenPost.mockResolvedValue(new Response(JSON.stringify({ success: true, tour: { id: 'tour-1' } }), { status: 200 }));
    const r = await post({ datum: '2026-12-07', fahrzeug_id: F });
    expect(r.status).toBe(200);
    const body = JSON.parse(await (tourenPost.mock.calls[0][0] as Request).text());
    expect(body).toMatchObject({ vehicle_id: F, planned_date: '2026-12-07', project_ids: ['p1'], team_employee_ids: [M1] });
    expect(aufrufe.some((a) => a.methode === 'PATCH' && a.pfad.startsWith('dispo_einsaetze?id=eq.e1') && a.body?.includes('tour-1'))).toBe(true);
  });
  it('gibt Fehler der Touren-Anlage weiter (z. B. Führerschein) und markiert nichts', async () => {
    db([einsatz()]);
    tourenPost.mockResolvedValue(new Response(JSON.stringify({ success: false, error: 'Max hat nicht die nötige Führerschein-Klasse' }), { status: 400 }));
    const r = await post({ datum: '2026-12-07', fahrzeug_id: F });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toContain('Führerschein');
    expect(aufrufe.some((a) => a.methode === 'PATCH')).toBe(false);
  });
  it('ohne Fahrer und bei vorhandener Tour wird nichts angelegt', async () => {
    db([einsatz({ dispo_einsatz_ressourcen: [{ typ: 'fahrzeug', vehicle_id: F }] })]);
    expect((await post({ datum: '2026-12-07', fahrzeug_id: F })).status).toBe(400);
    db([einsatz({ tour_id: 't0' })]);
    expect((await post({ datum: '2026-12-07', fahrzeug_id: F })).status).toBe(409);
    expect(tourenPost).not.toHaveBeenCalled();
  });
});
