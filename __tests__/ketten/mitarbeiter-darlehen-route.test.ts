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

const E1 = '11111111-1111-4111-8111-111111111111'
const D1 = '44444444-4444-4444-8444-444444444444'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = { employees: [{ id: E1 }], employee_darlehen: [], employee_darlehen_ereignisse: [] }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const route = () => import('@/app/api/mitarbeiter-darlehen/route')
const post = async (b: unknown) => (await route()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify(b) }) as never)
const get = async () => (await route()).GET(new Request('http://x/api/mitarbeiter-darlehen?employee_id=' + E1) as never)

describe('Route Arbeitgeberdarlehen', () => {
  it('legt ein Darlehen an und liefert es mit Verlauf zurück', async () => {
    const r = await post({ typ: 'darlehen', employee_id: E1, start_datum: '2026-12-15', start_betrag: '1500', zinssatz: '3,99', rate: '100', rate_ab: '2027-01' })
    expect(r.status).toBe(200)
    const id = D1
    ;(db.employee_darlehen[0] as { id: string }).id = D1
    expect((await post({ typ: 'ereignis', employee_id: E1, darlehen_id: id, art: 'aufstockung', datum: '2027-03-01', wert: '500' })).status).toBe(200)
    expect((await post({ typ: 'ereignis', employee_id: E1, darlehen_id: id, art: 'rate', datum: '2027-02-01', wert: '150' })).status).toBe(200)
    const j = await (await get()).json()
    expect(j.darlehen).toHaveLength(1)
    expect(j.darlehen[0]).toMatchObject({ start_betrag: 1500, zinssatz: 3.99, rate: 100, rate_ab: '2027-01' })
    expect(j.darlehen[0].ereignisse.map((e: { datum: string; art: string; wert: number }) => [e.datum, e.art, e.wert])).toEqual([['2027-02-01', 'rate', 150], ['2027-03-01', 'aufstockung', 500]])
  })
  it('lehnt Ungültiges ab; fremdes oder unbekanntes Darlehen und Mitarbeiter werden nicht angenommen', async () => {
    expect((await post({ typ: 'darlehen', employee_id: E1, start_datum: '2026-12-15', start_betrag: '0', rate_ab: '2027-01' })).status).toBe(400)
    expect((await post({ typ: 'darlehen', employee_id: '22222222-2222-4222-8222-222222222222', start_datum: '2026-12-15', start_betrag: '10', rate_ab: '2027-01' })).status).toBe(404)
    expect((await post({ typ: 'ereignis', employee_id: E1, darlehen_id: '33333333-3333-4333-8333-333333333333', art: 'aufstockung', datum: '2027-01-01', wert: '5' })).status).toBe(404)
    await post({ typ: 'darlehen', employee_id: E1, start_datum: '2026-12-15', start_betrag: '500', rate_ab: '2027-01' })
    ;(db.employee_darlehen[0] as { id: string }).id = D1
    const id = D1
    expect((await post({ typ: 'ereignis', employee_id: E1, darlehen_id: id, art: 'aufstockung', datum: '2026-01-01', wert: '5' })).status).toBe(400)
    expect((await post({ typ: 'egal', employee_id: E1 })).status).toBe(400)
    expect(db.employee_darlehen_ereignisse).toHaveLength(0)
  })
  it('löscht Änderung und Darlehen', async () => {
    await post({ typ: 'darlehen', employee_id: E1, start_datum: '2026-12-15', start_betrag: '500', rate_ab: '2027-01' })
    ;(db.employee_darlehen[0] as { id: string }).id = D1
    const id = D1
    await post({ typ: 'ereignis', employee_id: E1, darlehen_id: id, art: 'sondertilgung', datum: '2027-01-01', wert: '50' })
    const eid = '55555555-5555-4555-8555-555555555555'
    ;(db.employee_darlehen_ereignisse[0] as { id: string }).id = eid
    const del = async (typ: string, i: string) => (await route()).DELETE(new Request(`http://x/d?typ=${typ}&id=${i}`, { method: 'DELETE' }) as never)
    expect((await del('ereignis', eid)).status).toBe(200)
    expect(db.employee_darlehen_ereignisse).toHaveLength(0)
    expect((await del('darlehen', D1)).status).toBe(200)
    expect(db.employee_darlehen).toHaveLength(0)
  })
  it('meldet, wenn die SQL-Erweiterung fehlt', async () => {
    vi.stubGlobal('fetch', async () => new Response('relation "public.employee_darlehen" does not exist', { status: 404 }))
    const j = await (await get()).json()
    expect(j).toMatchObject({ success: true, darlehen: [], tabellenFehlen: true })
  })
  it('nur der Chef', async () => {
    for (const r of ['disponent', 'bauleiter', 'mitarbeiter', 'lager']) {
      rolle = r
      expect((await get()).status).toBe(403)
      expect((await post({ typ: 'darlehen', employee_id: E1, start_datum: '2026-12-15', start_betrag: '5', rate_ab: '2027-01' })).status).toBe(403)
    }
    expect(db.employee_darlehen).toHaveLength(0)
  })
})
