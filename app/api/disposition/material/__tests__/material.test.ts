import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/auth', () => ({
  pruefeRolle: vi.fn(async () => ({ ok: true, userId: 'u1', role: 'admin' })),
  serverErrorResponse: () => new Response('{"success":false}', { status: 500 }),
}));
import { PUT, PATCH, GET } from '../route';

const E = '11111111-1111-4111-8111-111111111111';
const A = '22222222-2222-4222-8222-222222222222';
const V = '33333333-3333-4333-8333-333333333333';
let aufrufe: { pfad: string; methode: string }[] = [];
function db(o: Record<string, unknown> = {}) {
  aufrufe = [];
  globalThis.fetch = vi.fn(async (u: string, init?: RequestInit) => {
    const pfad = String(u).split('/rest/v1/')[1]; const tab = pfad.split('?')[0]; const m = init?.method || 'GET';
    aufrufe.push({ pfad, methode: m });
    const key = m === 'GET' ? tab : `${tab}:${m}`;
    return new Response(JSON.stringify(key in o ? o[key] : []));
  }) as never;
}
const put = (b: unknown) => PUT(new Request('http://x', { method: 'PUT', body: JSON.stringify(b) }) as never);
const einsatz = { dispo_einsaetze: [{ id: E, project_id: 'p', status: 'geplant', dispo_einsatz_ressourcen: [{ typ: 'fahrzeug', vehicle_id: V }] }] };
const gut = { ...einsatz, inventory: [{ id: A, name: 'Rahmen', quantity: 100, weight_kg: 20 }], vehicles: [{ id: V, nutzlast_kg: 3000 }] };

beforeEach(() => db());

describe('PUT material', () => {
  it('lehnt ungültige Zeilen ab', async () => {
    expect((await put({ einsatz_id: E, zeilen: [{ inventory_id: A, menge: 0, richtung: 'zur_baustelle' }] })).status).toBe(400);
    expect((await put({ einsatz_id: E, zeilen: [{ inventory_id: A, menge: 1, richtung: 'quer' }] })).status).toBe(400);
  });
  it('speichert sauber und löscht nur geplante Zeilen (mit WHERE)', async () => {
    db(gut);
    const r = await put({ einsatz_id: E, zeilen: [{ inventory_id: A, menge: 50, richtung: 'zur_baustelle' }] });
    expect(r.status).toBe(200);
    const del = aufrufe.find((a) => a.methode === 'DELETE');
    expect(del?.pfad).toContain('status=eq.geplant');
    expect(aufrufe.some((a) => a.pfad.startsWith('dispo_materialbewegungen') && a.methode === 'POST')).toBe(true);
  });
  it('Überladung ist ein Konflikt und schreibt nichts', async () => {
    db({ ...gut, vehicles: [{ id: V, nutzlast_kg: 500 }] });
    const r = await put({ einsatz_id: E, zeilen: [{ inventory_id: A, menge: 50, richtung: 'zur_baustelle' }] });
    expect(r.status).toBe(409);
    expect(aufrufe.some((a) => a.methode === 'DELETE' || a.methode === 'POST')).toBe(false);
  });
  it('Lager knapp braucht Begründung und wird dann als Ausnahme protokolliert', async () => {
    db({ ...gut, inventory: [{ id: A, name: 'Rahmen', quantity: 10, weight_kg: 20 }] });
    const z = [{ inventory_id: A, menge: 50, richtung: 'zur_baustelle' }];
    const ohne = await put({ einsatz_id: E, zeilen: z });
    expect(ohne.status).toBe(409); expect((await ohne.json()).begruendung_noetig).toBe(true);
    db({ ...gut, inventory: [{ id: A, name: 'Rahmen', quantity: 10, weight_kg: 20 }] });
    expect((await put({ einsatz_id: E, zeilen: z, ausnahme_begruendung: 'Nachlieferung Dienstag' })).status).toBe(200);
    expect(aufrufe.some((a) => a.pfad.startsWith('dispo_ausnahmen') && a.methode === 'POST')).toBe(true);
  });
});

describe('PATCH Status', () => {
  const patch = (b: unknown) => PATCH(new Request('http://x', { method: 'PATCH', body: JSON.stringify(b) }) as never);
  it('erlaubt die Rückbuchung nur nach „unterwegs“', async () => {
    db({ dispo_materialbewegungen: [{ id: A, einsatz_id: E, richtung: 'von_baustelle', status: 'geplant' }] });
    expect((await patch({ id: A, status: 'zurueck_bestaetigt' })).status).toBe(400);
    db({ dispo_materialbewegungen: [{ id: A, einsatz_id: E, richtung: 'von_baustelle', status: 'unterwegs' }] });
    expect((await patch({ id: A, status: 'zurueck_bestaetigt' })).status).toBe(200);
  });
});

describe('GET Vorschlag', () => {
  it('schlägt aus der Aufmaß-Materialliste vor und zieht Bestand und Geplantes ab', async () => {
    db({
      dispo_einsaetze: [{ id: E, art: 'aufbau', project_id: 'p' }],
      projects: [{ ml: [{ name: 'Rahmen', quantity: 56, articleNumber: 'R-1' }, { name: 'Unbekannt', quantity: 2 }] }],
      inventory: [{ id: A, name: 'Rahmen', sku: 'R-1', unit: 'Stk', quantity: 500 }],
      site_stock: [{ inventory_id: A, quantity: 6 }],
      dispo_materialbewegungen: [{ inventory_id: A, menge: 10, richtung: 'zur_baustelle', status: 'geplant', einsatz_id: 'anderer', dispo_einsaetze: { status: 'geplant' } }],
    });
    const j = await (await GET(new Request(`http://x/api/disposition/material?vorschlag=${E}`) as never)).json();
    expect(j.zeilen).toEqual([{ inventory_id: A, name: 'Rahmen', menge: 40, richtung: 'zur_baustelle' }]);
    expect(j.nichtGefunden).toEqual(['Unbekannt']);
  });
});
