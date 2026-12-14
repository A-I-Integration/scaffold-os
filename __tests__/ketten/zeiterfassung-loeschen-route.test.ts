import { describe, it, expect, beforeEach, vi } from 'vitest'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
let rolle: string | null = 'admin'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }) }) }) }),
  }),
}))

const E1 = '11111111-1111-4111-8111-111111111111'
const Z1 = '22222222-2222-4222-8222-222222222222'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = {
    employees: [{ id: E1, first_name: 'Max', last_name: 'Muster', status: 'active' }],
    time_entries: [{ id: Z1, employee_id: E1, work_date: '2026-12-11', start_time: '2026-12-11T16:40:00+01:00', end_time: '2026-12-11T16:47:00+01:00', hours: 0.12, break_minutes: 0 }],
    zeit_abschnitte: [{ id: '33333333-3333-4333-8333-333333333333', employee_id: E1, work_date: '2026-12-11', art: 'fortbildung' }],
  }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const del = async (id: string) => (await import('@/app/api/zeiterfassung/route')).DELETE(new Request('http://x/api/zeiterfassung?id=' + id, { method: 'DELETE' }) as never)

describe('Stempelzeit löschen (Route /api/zeiterfassung DELETE)', () => {
  it('Chef löscht eine versehentliche Stempelzeit; Abschnitte bleiben', async () => {
    const r = await del(Z1)
    expect(r.status).toBe(200)
    expect(db.time_entries).toHaveLength(0)
    expect(db.zeit_abschnitte).toHaveLength(1)
  })
  it('Disposition darf, Mitarbeiter und Bauleiter nicht', async () => {
    rolle = 'disponent'
    expect((await del(Z1)).status).toBe(200)
    db.time_entries = [{ id: Z1, employee_id: E1, work_date: '2026-12-11', hours: 0.12 }]
    for (const r of ['mitarbeiter', 'bauleiter', null]) {
      rolle = r
      expect((await del(Z1)).status).toBe(403)
    }
    expect(db.time_entries).toHaveLength(1)
  })
  it('ungültige oder unbekannte ID: nichts wird gelöscht', async () => {
    expect((await del('abc')).status).toBe(400)
    expect((await del('99999999-9999-4999-8999-999999999999')).status).toBe(404)
    expect(db.time_entries).toHaveLength(1)
  })
})
