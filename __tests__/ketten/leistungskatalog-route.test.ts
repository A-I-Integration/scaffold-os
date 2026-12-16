import { describe, it, expect, beforeEach, vi } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'admin' } }) }) }) }),
  }),
}))

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
let gesendet: { methode: string; body: Record<string, unknown> | Record<string, unknown>[] }[] = []
beforeEach(() => {
  gesendet = []
  vi.stubGlobal('fetch', async (_e: RequestInfo | URL, init?: RequestInit) => {
    gesendet.push({ methode: String(init?.method ?? 'GET'), body: JSON.parse(String(init?.body ?? 'null')) })
    return new Response('[]', { status: 200 })
  })
})
const route = () => import('@/app/api/leistungskatalog/route')
const req = (methode: string, body: unknown) => new Request('http://x/api/leistungskatalog', { method: methode, body: JSON.stringify(body) }) as never

describe('Leistungskatalog ändern (PATCH)', () => {
  it('Nummer nachtragen ändert nur die Nummer – Kategorie, Einheit, Preis, Sortierung und Aktiv bleiben unangetastet', async () => {
    const r = await (await route()).PATCH(req('PATCH', { id: ID, artikelnummer: '00450' }))
    expect((await r.json()).success).toBe(true)
    const b = gesendet[0].body as Record<string, unknown>
    expect(Object.keys(b).sort()).toEqual(['artikelnummer', 'updated_at'])
    expect(b.artikelnummer).toBe('00450')
  })
  it('Preis ändern schickt nur den Preis', async () => {
    await (await route()).PATCH(req('PATCH', { id: ID, preis: 12.5 }))
    expect(Object.keys(gesendet[0].body as object).sort()).toEqual(['preis', 'updated_at'])
  })
  it('Aktiv-Häkchen entfernen schickt nur is_active', async () => {
    await (await route()).PATCH(req('PATCH', { id: ID, is_active: false }))
    expect((gesendet[0].body as Record<string, unknown>).is_active).toBe(false)
    expect(Object.keys(gesendet[0].body as object).sort()).toEqual(['is_active', 'updated_at'])
  })
})

describe('Leistungskatalog anlegen (POST)', () => {
  it('fehlende Angaben bekommen Vorgabewerte (Einheit Stk., keine Kategorie, aktiv)', async () => {
    await (await route()).POST(req('POST', { eintrag: { bezeichnung: 'Bauzaun' } }))
    expect((gesendet[0].body as Record<string, unknown>[])[0]).toMatchObject({ bezeichnung: 'Bauzaun', kategorie: '', einheit: 'Stk.', preis: null, sortierung: 0, is_active: true })
  })
})
