import { describe, it, expect, beforeEach, vi } from 'vitest'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'admin' } }) }) }) }),
  }),
}))

const K1 = '22222222-2222-4222-8222-222222222222'
let db: Tabellen
beforeEach(() => {
  db = { customers: [{ id: K1, name: 'Muster GmbH', is_active: true }] }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const route = () => import('@/app/api/kunden/route')
const patch = async (updates: unknown) => (await route()).PATCH(new Request('http://x', { method: 'PATCH', body: JSON.stringify({ id: K1, updates }) }) as never)
const post = async (b: unknown) => (await route()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify(b) }) as never)

describe('Kunden: Mobil, Webseite, Branche, Anrede', () => {
  it('speichert und bereinigt die Zusatzfelder beim Ändern; leer setzt zurück', async () => {
    const r = await patch({ mobil: ' 0170 123 ', webseite: 'www.beispiel.de', branche: 'Dachdecker', anrede: 'Firma' })
    expect(r.status).toBe(200)
    expect(db.customers[0]).toMatchObject({ mobil: '0170 123', webseite: 'www.beispiel.de', branche: 'Dachdecker', anrede: 'Firma' })
    expect((await patch({ mobil: '' })).status).toBe(200)
    expect((db.customers[0] as any).mobil).toBeNull()
  })
  it('lehnt zu lange Werte und spitze Klammern ab', async () => {
    expect((await patch({ branche: 'x'.repeat(101) })).status).toBe(400)
    expect((await patch({ webseite: '<script>' })).status).toBe(400)
    expect((db.customers[0] as any).branche).toBeUndefined()
  })
  it('speichert die Zusatzfelder beim Anlegen', async () => {
    db.customers.length = 0 // der Fake kennt ilike nicht und würde sonst einen „vorhandenen“ Kunden melden
    const r = await post({ name: 'Neu GmbH', mobil: '0171 1', anrede: 'Herr' })
    expect(r.status).toBe(200)
    expect(db.customers.find((k) => k.name === 'Neu GmbH')).toMatchObject({ mobil: '0171 1', anrede: 'Herr' })
  })
  it('die Liste liefert die Zusatzfelder mit', async () => {
    await patch({ branche: 'Bau' })
    const j = await (await (await route()).GET(new Request('http://x/api/kunden?id=' + K1) as never)).json()
    expect(j.kunden[0].branche).toBe('Bau')
  })
})
