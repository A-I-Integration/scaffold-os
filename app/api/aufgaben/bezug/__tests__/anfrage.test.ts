import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) }, from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'admin' } }) }) }) }) }),
}))
vi.mock('@/lib/auth', () => ({ serverErrorResponse: (e: unknown) => new Response(String(e), { status: 500 }) }))
import { GET } from '../route'

const antwort = (daten: unknown) => ({ ok: true, json: async () => daten, text: async () => '' })
afterEach(() => vi.unstubAllGlobals())

describe('Bezug „Anfrage“', () => {
  it('listet die Anfragen aus Anfragen & Angebote (Baustellen) zuerst und die Portal-Anfragen danach', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u: string) => u.includes('/projects?') ? antwort([{ id: 'p1', name: 'Lieser, Feuerwehrhaus', adresse: null }]) : antwort([{ id: 'e1', nummer: 'AF-2026-0002', absender_firma: 'J.P. Lay Bedachungen GmbH', absender_name: null }])))
    const res = await GET({ nextUrl: new URL('http://x/api/aufgaben/bezug?art=anfrage&q=') } as never)
    const j = await res.json()
    expect(j.eintraege).toEqual([
      { id: 'p1', art: 'projekt', label: 'Lieser, Feuerwehrhaus' },
      { id: 'e1', art: 'anfrage', label: 'Portal: AF-2026-0002 · J.P. Lay Bedachungen GmbH' },
    ])
  })
  it('Suche filtert beide Quellen', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u: string) => u.includes('/projects?') ? antwort([{ id: 'p1', name: 'Lieser, Feuerwehrhaus', adresse: null }]) : antwort([{ id: 'e1', nummer: 'AF-1', absender_firma: 'Lay', absender_name: null }])))
    const j = await (await GET({ nextUrl: new URL('http://x/api/aufgaben/bezug?art=anfrage&q=lieser') } as never)).json()
    expect(j.eintraege.map((x: { id: string }) => x.id)).toEqual(['p1'])
  })
})
