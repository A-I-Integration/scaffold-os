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

describe('Kundenart (Bau / Material / Beides)', () => {
  it('speichert die Kundenart beim Anlegen', async () => {
    const { POST } = await import('@/app/api/kunden/route')
    const r = await POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ name: 'Schrauben Meier', kundenart: 'material' }) }) as never)
    expect(r.status).toBe(200)
    expect((db.customers[0] as any).kundenart).toBe('material')
  })
  it('lehnt eine ungültige Kundenart ab', async () => {
    const { POST } = await import('@/app/api/kunden/route')
    const r = await POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ name: 'X', kundenart: 'handel' }) }) as never)
    expect(r.status).toBe(400)
    expect(db.customers).toHaveLength(0)
  })
  it('PATCH ändert die Kundenart', async () => {
    const { POST, PATCH } = await import('@/app/api/kunden/route')
    await POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ name: 'Bau GmbH' }) }) as never)
    const id = (db.customers[0] as any).id
    const r = await PATCH(new Request('http://x', { method: 'PATCH', body: JSON.stringify({ id, updates: { kundenart: 'beides' } }) }) as never)
    expect(r.status).toBe(200)
    expect((db.customers[0] as any).kundenart).toBe('beides')
  })
})
