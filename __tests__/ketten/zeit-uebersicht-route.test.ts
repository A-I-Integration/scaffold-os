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

const E1 = '11111111-1111-4111-8111-111111111111'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = {
    employees: [{ id: E1, first_name: 'Simon', last_name: 'Knippel', weekly_hours: 39, status: 'active' }],
    time_entries: [{ id: 't1', employee_id: E1, work_date: '2026-12-07', hours: 6.5 }, { id: 't2', employee_id: E1, work_date: '2026-11-30', hours: 8 }],
    zeit_abschnitte: [{ id: 'a1', employee_id: E1, work_date: '2026-12-10', art: 'fortbildung', start_time: '2026-12-10T06:00:00Z', end_time: '2026-12-10T14:00:00Z' }],
    absences: [],
  }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const uebersicht = () => import('@/app/api/zeit-uebersicht/route')
const soll = () => import('@/app/api/tages-soll/route')
const get = async (q: string) => (await uebersicht()).GET(new Request('http://x/api/zeit-uebersicht' + q) as never)
const patch = async (b: unknown) => (await soll()).PATCH(new Request('http://x', { method: 'PATCH', body: JSON.stringify(b) }) as never)

describe('Route Tagesübersicht', () => {
  it('liefert Mitarbeiter, Stempelzeiten und Abschnitte des Monats', async () => {
    const r = await get('?month=2026-12')
    expect(r.status).toBe(200)
    const j = await r.json()
    expect(j.mitarbeiter).toHaveLength(1)
    expect(j.eintraege.map((e: any) => e.work_date)).toEqual(['2026-12-07'])
    expect(j.abschnitte).toHaveLength(1)
    expect(j.von).toBe('2026-12-01'); expect(j.bis).toBe('2026-12-31')
  })
  it('lehnt einen ungültigen Monat ab', async () => {
    expect((await get('?month=2026-13')).status).toBe(400)
    expect((await get('')).status).toBe(400)
  })
  it('ein Mitarbeiter ohne Berechtigung bekommt nichts', async () => {
    rolle = 'mitarbeiter'
    expect((await get('?month=2026-12')).status).toBeGreaterThanOrEqual(401)
  })
})

describe('Route Soll je Wochentag', () => {
  it('speichert das Soll je Wochentag und setzt es zurück', async () => {
    const ok = await patch({ employee_id: E1, soll: { mo: '8', di: '8', mi: '8', do: '8', fr: '7' } })
    expect(ok.status).toBe(200)
    expect((db.employees[0] as any).tages_soll).toEqual({ mo: 8, di: 8, mi: 8, do: 8, fr: 7 })
    expect((await patch({ employee_id: E1, soll: null })).status).toBe(200)
    expect((db.employees[0] as any).tages_soll).toBeNull()
  })
  it('lehnt unsinnige Werte, fremde Ids und fehlende Berechtigung ab', async () => {
    expect((await patch({ employee_id: E1, soll: { fr: '30' } })).status).toBe(400)
    expect((await patch({ employee_id: 'x', soll: null })).status).toBe(400)
    rolle = 'bauleiter'
    expect((await patch({ employee_id: E1, soll: null })).status).toBeGreaterThanOrEqual(401)
  })
})
