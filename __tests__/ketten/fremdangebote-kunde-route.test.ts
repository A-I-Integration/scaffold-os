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

const K1 = '11111111-1111-4111-8111-111111111111'
const P1 = '22222222-2222-4222-8222-222222222222'
const P2 = '33333333-3333-4333-8333-333333333333'
const PX = '44444444-4444-4444-8444-444444444444'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = {
    projects: [{ id: P1, customer_id: K1 }, { id: P2, customer_id: K1 }, { id: PX, customer_id: 'andere' }],
    fremd_angebote: [
      { id: 'f1', project_id: P1, bezeichnung: 'Einhausung', angebotsnummer: '122192', status: 'beauftragt', positionen: [], created_at: '2026-12-10' },
      { id: 'f2', project_id: PX, bezeichnung: 'Fremd', angebotsnummer: '9', status: 'entwurf', positionen: [], created_at: '2026-12-11' },
    ],
  }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const get = async (q: string) => (await import('@/app/api/fremdangebote/route')).GET(new Request('http://x/api/fremdangebote?' + q) as never)

describe('Sub-Angebote je Kunde (Kundenseite: Baustellenliste und Reiter „Angebote“)', () => {
  it('liefert nur die Angebote an Baustellen dieses Kunden, ohne Positionen', async () => {
    const j = await (await get(`customer_id=${K1}`)).json()
    expect(j.success).toBe(true)
    expect(j.angebote.map((a: { id: string }) => a.id)).toEqual(['f1'])
    expect(j.angebote[0]).toMatchObject({ project_id: P1, status: 'beauftragt', angebotsnummer: '122192' })
  })
  it('Kunde ohne Baustellen → leere Liste; ungültige Kundennummer → 400; Bauleiter → 403', async () => {
    db.projects = []
    expect((await (await get(`customer_id=${K1}`)).json()).angebote).toEqual([])
    expect((await get('customer_id=abc')).status).toBe(400)
    rolle = 'bauleiter'
    expect((await get(`customer_id=${K1}`)).status).toBe(403)
  })
})
