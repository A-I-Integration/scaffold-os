import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/auth', () => ({
  pruefeRolle: vi.fn(async () => ({ ok: true, userId: 'u1', role: 'admin' })),
  serverErrorResponse: () => new Response('{"success":false}', { status: 500 }),
}));
import { GET } from '../route';

const einsaetze = [
  { id: 'e1', art: 'aufbau', start_zeit: '07:00', ende_zeit: null, project_id: 'p1', projects: { name: 'Ahaus', adresse: 'A-Str 1', lat: 52.0, lng: 7.0, zufahrt_max_hoehe_m: 3.0 }, dispo_einsatz_ressourcen: [{ typ: 'fahrzeug', vehicle_id: 'f1' }, { typ: 'mitarbeiter', employee_id: 'm1', rolle: 'fahrer' }] },
  { id: 'e2', art: 'abbau', start_zeit: '12:00', ende_zeit: null, project_id: 'p2', projects: { name: 'Vreden', adresse: 'B-Str 2', lat: 52.1, lng: 7.1 }, dispo_einsatz_ressourcen: [{ typ: 'fahrzeug', vehicle_id: 'f1' }] },
];
const fahrzeuge = [{ id: 'f1', name: 'LKW 1', hoehe_m: 3.6, maut_pro_km_cent: 20 }];

beforeEach(() => {
  globalThis.fetch = vi.fn(async (u: string) => {
    const s = String(u);
    if (s.includes('router.project-osrm.org')) return new Response(JSON.stringify({ code: 'Ok', distances: [[0, 10000], [10000, 0]], durations: [[0, 900], [900, 0]] }));
    if (s.includes('dispo_einsaetze')) return new Response(JSON.stringify(einsaetze));
    if (s.includes('/vehicles')) return new Response(JSON.stringify(fahrzeuge));
    return new Response('[]');
  }) as never;
});

describe('GET /api/disposition/fahrten', () => {
  it('verlangt ein Datum', async () => {
    expect((await GET(new Request('http://x/api/disposition/fahrten') as never)).status).toBe(400);
  });
  it('liefert Strecke, Maut-Schätzung, Zufahrtskonflikt und den Pkw-Hinweis', async () => {
    const r = await GET(new Request('http://x/api/disposition/fahrten?datum=2026-12-07') as never);
    const j = await r.json();
    expect(j.fahrten).toHaveLength(1);
    const f = j.fahrten[0];
    expect(f.stopps.map((s: { einsatz_id: string }) => s.einsatz_id)).toEqual(['e1', 'e2']);
    expect(f.km).toBe(10);                      // ohne Hof: e1 → e2, Hinfahrt zwischen den Stopps
    expect(f.maut_schaetzung_eur).toBe(2);
    expect(f.befunde.some((b: { regel: string }) => b.regel === 'zufahrt')).toBe(true);
    expect(f.hinweise.join(' ')).toContain('Kein Hof-Standort');
    expect(j.hinweis).toContain('Pkw-Routing');
  });
});
