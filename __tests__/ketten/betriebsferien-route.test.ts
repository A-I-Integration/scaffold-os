import { describe, it, expect, beforeEach, vi } from 'vitest'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
let rolle = 'admin'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }) }) }) }),
  }),
}))
const gesendet: { to: string[]; subject: string; html: string }[] = []
let versandFehlerFuer: string | null = null
vi.mock('@/lib/mail-versand', () => ({
  mailVersandMoeglich: async () => true,
  mailClient: async () => ({ emails: { send: async (n: { to: string[]; subject: string; html: string }) => { if (n.to[0] === versandFehlerFuer) return { data: null, error: { message: 'abgelehnt' } }; gesendet.push(n); return { data: { id: 'm' }, error: null } } } }),
}))

let db: Tabellen
const ok = { von: '2026-12-22', bis: '2027-01-08', wieder_ab: '2027-01-11', rundmail_betreff: 'Betriebsferien', rundmail_text: 'Hallo\n\nWelt', abwesenheit_text: 'Abwesend' }
beforeEach(() => {
  rolle = 'admin'; gesendet.length = 0; versandFehlerFuer = null
  db = {
    betriebsferien: [],
    company_settings: [{ id: 'c', company_name: 'Muster GmbH' }],
    customers: [{ id: 'k1', name: 'Bau A', email: 'a@x.de', is_active: true }, { id: 'k2', name: 'Bau B', email: 'b@x.de', is_active: true }, { id: 'k3', name: 'Bau C', email: 'c@x.de', is_active: true }],
    projects: [{ id: 'p1', customer_id: 'k1', dispo_phase: 'aufbau' }, { id: 'p2', customer_id: 'k2', dispo_phase: 'beauftragt' }, { id: 'p3', customer_id: 'k3', dispo_phase: 'abgerechnet' }],
    email_log: [],
  }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const route = () => import('@/app/api/betriebsferien/route')
const post = async (b: unknown) => (await route()).POST(new Request('http://x/api/betriebsferien', { method: 'POST', body: JSON.stringify(b) }) as never)
const get = async () => (await route()).GET()

describe('Route Betriebsferien', () => {
  it('liefert Empfänger nur mit laufenden Aufträgen und Firmenname im Vorschlag', async () => {
    const j = await (await get()).json()
    expect(j.empfaenger.map((e: { name: string }) => e.name)).toEqual(['Bau A', 'Bau B'])
    const v = await (await post({ typ: 'vorschlag', von: ok.von, bis: ok.bis, wieder_ab: ok.wieder_ab })).json()
    expect(v.rundmail).toContain('Muster GmbH')
  })
  it('Speichern prüft die Eingabe', async () => {
    expect((await post({ typ: 'speichern', ...ok, bis: '2026-01-01' })).status).toBe(400)
    expect((await post({ typ: 'speichern', ...ok })).status).toBe(200)
    expect(db.betriebsferien).toHaveLength(1)
  })
  it('Senden: ohne Bestätigung oder ungespeichert nichts', async () => {
    expect((await post({ typ: 'senden' })).status).toBe(400)
    expect((await post({ typ: 'senden', bestaetigt: true })).status).toBe(400)
    expect(gesendet).toHaveLength(0)
  })
  it('Senden: je Kunde eine eigene Mail, Protokoll, danach nur mit ausdrücklichem „erneut“', async () => {
    await post({ typ: 'speichern', ...ok })
    const j = await (await post({ typ: 'senden', bestaetigt: true })).json()
    expect(j).toMatchObject({ success: true, gesendet: 2, gescheitert: [] })
    expect(gesendet.map(m => m.to)).toEqual([['a@x.de'], ['b@x.de']])
    expect(gesendet[0].html).toBe('<p>Hallo</p><p>Welt</p>')
    expect(db.email_log).toHaveLength(2)
    expect((await post({ typ: 'senden', bestaetigt: true })).status).toBe(409)
    expect(gesendet).toHaveLength(2)
    expect((await post({ typ: 'senden', bestaetigt: true, erneut: true })).status).toBe(200)
    expect(gesendet).toHaveLength(4)
  })
  it('Einzelner Versandfehler stoppt die anderen nicht und wird gemeldet', async () => {
    await post({ typ: 'speichern', ...ok })
    versandFehlerFuer = 'a@x.de'
    const j = await (await post({ typ: 'senden', bestaetigt: true })).json()
    expect(j.gesendet).toBe(1)
    expect(j.gescheitert).toEqual([{ name: 'Bau A', grund: 'abgelehnt' }])
  })
  it('Zeitraum ändern setzt „versendet“ zurück', async () => {
    await post({ typ: 'speichern', ...ok })
    await post({ typ: 'senden', bestaetigt: true })
    await post({ typ: 'speichern', ...ok, bis: '2027-01-07' })
    expect(db.betriebsferien[0].versendet_am).toBeNull()
  })
  it('nur Chef', async () => {
    rolle = 'disponent'
    expect((await get()).status).toBe(403)
    expect((await post({ typ: 'senden', bestaetigt: true })).status).toBe(403)
  })
})
