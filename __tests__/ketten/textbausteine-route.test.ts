import { describe, it, expect, beforeEach, vi } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
let rolle = 'admin'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }) }) }) }),
  }),
}))
const anruf: { url: string; method: string; body?: string }[] = []
let tabelleDa = true
beforeEach(() => {
  anruf.length = 0; tabelleDa = true; rolle = 'admin'
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    anruf.push({ url: u, method: init?.method || 'GET', body: init?.body as string | undefined })
    if (!tabelleDa) return new Response('{"code":"PGRST205","message":"Could not find the table \'public.textbausteine\' in the schema cache"}', { status: 404 })
    return new Response(JSON.stringify([{ id: 'a', titel: 'ATV', text: 'Text', sortierung: 1, is_active: true }]), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
})
const route = () => import('@/app/api/textbausteine/route')
const req = (method: string, body?: unknown, q = '') => new Request(`http://x${q}`, { method, body: body === undefined ? undefined : JSON.stringify(body) }) as never

describe('Textbausteine-API', () => {
  it('liest nur aktive Bausteine; mit alle=1 auch ausgeschaltete', async () => {
    await (await route()).GET(req('GET'))
    expect(anruf[0].url).toContain('is_active=eq.true')
    await (await route()).GET(req('GET', undefined, '?alle=1'))
    expect(anruf[1].url).not.toContain('is_active=eq.true')
  })
  it('fehlende Tabelle: leere Liste mit Hinweis statt Fehler', async () => {
    tabelleDa = false
    const j = await (await (await route()).GET(req('GET'))).json()
    expect(j).toMatchObject({ success: true, bausteine: [], tabelleFehlt: true })
    expect(j.hinweis).toContain('phase-210')
  })
  it('legt an, prüft Pflichtfelder', async () => {
    expect((await (await route()).POST(req('POST', { titel: ' ', text: 'x' }))).status).toBe(400)
    const r = await (await route()).POST(req('POST', { titel: 'ATV', text: 'Text', sortierung: 2 }))
    expect(r.status).toBe(200)
    expect(JSON.parse(anruf.find((a) => a.method === 'POST')!.body!)).toEqual({ titel: 'ATV', text: 'Text', sortierung: 2 })
  })
  it('ändert und löscht nur mit gültiger Id', async () => {
    expect((await (await route()).PATCH(req('PATCH', { id: 'abc', titel: 'x' }))).status).toBe(400)
    expect((await (await route()).DELETE(req('DELETE', { id: 'abc' }))).status).toBe(400)
    const id = '11111111-1111-4111-8111-111111111111'
    expect((await (await route()).PATCH(req('PATCH', { id, is_active: false }))).status).toBe(200)
    expect((await (await route()).DELETE(req('DELETE', { id }))).status).toBe(200)
  })
  it('Monteure haben keinen Zugriff', async () => {
    rolle = 'monteur'
    expect((await (await route()).GET(req('GET'))).status).toBe(403)
    expect((await (await route()).POST(req('POST', { titel: 'a', text: 'b' }))).status).toBe(403)
  })
})
