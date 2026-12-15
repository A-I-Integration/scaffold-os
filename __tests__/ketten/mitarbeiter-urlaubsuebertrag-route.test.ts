import { describe, it, expect, beforeEach, vi } from 'vitest'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
let rolle = 'admin'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }), eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }),
  }),
}))

const E1 = '11111111-1111-4111-8111-111111111111'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = { employee_urlaubsuebertrag: [], lohn_saetze: [] }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const route = () => import('@/app/api/mitarbeiter-urlaubsuebertrag/route')
const post = async (b: unknown) => (await route()).POST(new Request('http://x/api', { method: 'POST', body: JSON.stringify(b) }) as never)
const get = async () => (await route()).GET(new Request(`http://x/api?employee_id=${E1}`) as never)

describe('Route Resturlaub', () => {
  it('nur der Chef', async () => {
    rolle = 'disponent'
    expect((await get()).status).toBe(403)
    expect((await post({ employee_id: E1, jahr: 2027, tage: 5 })).status).toBe(403)
  })
  it('speichert den Resturlaub pro Jahr und überschreibt ihn', async () => {
    expect((await post({ employee_id: E1, jahr: 2027, tage: '7,5', notiz: 'Rest 2026' })).status).toBe(200)
    expect((await post({ employee_id: E1, jahr: 2027, tage: 6 })).status).toBe(200)
    const j = await (await get()).json()
    expect(j.uebertrag).toHaveLength(1)
    expect(Number(j.uebertrag[0].tage)).toBe(6)
  })
  it('lehnt falsche Eingaben ab', async () => {
    expect((await post({ employee_id: E1, jahr: 2027, tage: 'x' })).status).toBe(400)
    expect((await post({ employee_id: 'kaputt', jahr: 2027, tage: 3 })).status).toBe(400)
  })
  it('schaltet die Rundung auf ganze Tage um und zurück', async () => {
    await post({ typ: 'rundung', ganz: true })
    expect((await (await get()).json()).ganzeTage).toBe(true)
    await post({ typ: 'rundung', ganz: false })
    expect((await (await get()).json()).ganzeTage).toBe(false)
  })
})
