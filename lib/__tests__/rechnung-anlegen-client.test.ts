import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchRechnungAnlegen } from '../rechnung-anlegen-client';

const abw = () => new Response(JSON.stringify({ success: false, code: 'ABRECHNUNG_ABWEICHUNG', error: 'Abweichung' }), { status: 409 });
const ok = () => new Response(JSON.stringify({ success: true }), { status: 200 });

afterEach(() => { vi.unstubAllGlobals(); });

describe('fetchRechnungAnlegen mit eigener Begründungs-Abfrage', () => {
  it('wiederholt die Anfrage mit abrechnung_grund, wenn die Abfrage einen Text liefert', async () => {
    const f = vi.fn().mockResolvedValueOnce(abw()).mockResolvedValueOnce(ok());
    vi.stubGlobal('fetch', f);
    const res = await fetchRechnungAnlegen('/api/invoices', { method: 'POST', body: JSON.stringify({ a: 1 }) }, async () => 'Freigabe nach Rücksprache');
    expect(res.status).toBe(200);
    expect(f).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(f.mock.calls[1][1].body)).abrechnung_grund).toBe('Freigabe nach Rücksprache');
  });
  it('legt nichts an bei Abbruch oder zu kurzer Begründung', async () => {
    for (const antwort of [null, 'ab']) {
      const f = vi.fn().mockResolvedValue(abw());
      vi.stubGlobal('fetch', f);
      const res = await fetchRechnungAnlegen('/api/invoices', { method: 'POST', body: JSON.stringify({ b: antwort }) }, async () => antwort);
      expect(res.status).toBe(409);
      expect(f).toHaveBeenCalledTimes(1);
    }
  });
});
