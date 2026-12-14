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
vi.mock('@/lib/angebot-annahme', () => ({ beiAngebotsannahmeSicher: async () => {} }))
vi.mock('@/lib/auto-tour', () => ({ fahrtNachholenSicher: async () => {} }))

const P1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = { projects: [{ id: P1, name: 'Test', adresse: 'x', status: 'active', aufmass_version: 0, data: {} }], project_versions: [], abrechnung_historie: [] } as unknown as Tabellen
  vi.stubGlobal('fetch', baueFakeRest(db))
})
async function patch(body: Record<string, unknown>) {
  const { PATCH } = await import('@/app/api/projects/route')
  return PATCH(new Request('http://x', { method: 'PATCH', body: JSON.stringify({ id: P1, ...body }) }) as never)
}

describe('Projekt archivieren (nach Schlussrechnung)', () => {
  it('abschließen + archivieren setzt Status und Zeitpunkt, Wiederherstellen leert ihn wieder', async () => {
    expect((await patch({ status: 'completed', archiviert: true })).status).toBe(200)
    const p = db.projects[0] as any
    expect(p.status).toBe('completed')
    expect(typeof p.archiviert_am).toBe('string')
    expect((await patch({ archiviert: false })).status).toBe(200)
    expect((db.projects[0] as any).archiviert_am).toBeNull()
    expect((db.projects[0] as any).status).toBe('completed')
  })
  it('Mitarbeiter dürfen nicht archivieren', async () => {
    rolle = 'mitarbeiter'
    expect((await patch({ archiviert: true })).status).toBe(403)
    expect((db.projects[0] as any).archiviert_am).toBeUndefined()
  })
})
