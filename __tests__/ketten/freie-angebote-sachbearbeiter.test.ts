import { describe, it, expect, beforeEach, vi } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u2' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'disponent' } }) }) }) }),
  }),
}))
const urls: string[] = []
beforeEach(() => {
  urls.length = 0
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    urls.push(u)
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } })
    if (u.includes('/rest/v1/profiles')) return json([{ id: 'u1', email: 'jeanette@x.de', full_name: 'Jeanette Spanier-Stark' }, { id: 'u2', email: 'petra@x.de', full_name: null }, { id: 'u3', email: null, full_name: null }])
    if (u.includes('/rest/v1/employees')) return json([{ user_id: 'u2', first_name: 'Petra', last_name: 'Spanier' }])
    return json([])
  }))
})

describe('Auswahlliste Sachbearbeiter', () => {
  it('liefert nur Namen der Büro-Logins, sortiert, und wer angemeldet ist', async () => {
    const r = await (await import('@/app/api/freie-angebote/sachbearbeiter/route')).GET()
    const j = await r.json()
    expect(j.personen).toEqual([{ id: 'u1', name: 'Jeanette Spanier-Stark' }, { id: 'u2', name: 'Petra Spanier' }])
    expect(j.ich).toBe('u2')
    expect(JSON.stringify(j)).not.toContain('@')
    expect(urls[0]).toContain('role=in.(admin,disponent,bauleiter)')
  })
})
