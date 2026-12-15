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

let db: Tabellen
beforeEach(() => { db = { customers: [] }; vi.stubGlobal('fetch', baueFakeRest(db)) })

const patch = async (b: Record<string, unknown>) => (await import('@/app/api/kunden/route')).PATCH(new Request('http://x', { method: 'PATCH', body: JSON.stringify(b) }) as never)

describe('Kundentyp einzeln ändern (Liste)', () => {
  it('ändert gewerblich auf privat und zurück, ohne andere Felder anzufassen', async () => {
    const { POST } = await import('@/app/api/kunden/route')
    await POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ name: 'Max Muster', email: 'max@muster.de', kundentyp: 'gewerblich' }) }) as never)
    const id = (db.customers[0] as { id: string }).id
    expect((await patch({ id, updates: { kundentyp: 'privat' } })).status).toBe(200)
    expect(db.customers[0]).toMatchObject({ kundentyp: 'privat', name: 'Max Muster', email: 'max@muster.de' })
    expect((await patch({ id, updates: { kundentyp: 'gewerblich' } })).status).toBe(200)
    expect(db.customers[0]).toMatchObject({ kundentyp: 'gewerblich' })
  })
  it('lehnt einen ungültigen Kundentyp ab', async () => {
    const { POST } = await import('@/app/api/kunden/route')
    await POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ name: 'Max Muster' }) }) as never)
    const id = (db.customers[0] as { id: string }).id
    expect((await patch({ id, updates: { kundentyp: 'behoerde' } })).status).toBe(400)
  })
})
