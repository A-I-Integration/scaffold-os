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
const E2 = '22222222-2222-4222-8222-222222222222'
const P1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = {
    employees: [{ id: E1, first_name: 'Max', last_name: 'Muster' }, { id: E2, first_name: 'Eva', last_name: 'Ohnelohn' }],
    projects: [{ id: P1, name: 'Haus Müller' }],
    employee_wages: [{ employee_id: E1, stundenlohn: 20, gueltig_ab: '2026-01-01' }],
    time_entries: [
      { id: 't1', employee_id: E1, project_id: P1, work_date: '2026-11-10', hours: 8 },
      { id: 't2', employee_id: E2, project_id: P1, work_date: '2026-11-10', hours: 6 },
      { id: 't3', employee_id: E1, project_id: P1, work_date: '2026-10-31', hours: 8 },
    ],
  }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const get = async (q: string) => (await import('@/app/api/lohnkosten/route')).GET(new Request('http://x/api/lohnkosten' + q) as never)

describe('Route Lohnkosten', () => {
  it('rechnet den Monat je Baustelle und weist Stunden ohne Lohn getrennt aus', async () => {
    const j = await (await get('?monat=2026-11')).json()
    expect(j.baustellen).toHaveLength(1)
    expect(j.baustellen[0]).toMatchObject({ name: 'Haus Müller', stunden: 8, kosten: 160 })
    expect(j.baustellen[0].mitarbeiter[0].name).toBe('Max Muster')
    expect(j.ohneLohn).toMatchObject({ stunden: 6, mitarbeiter: [{ name: 'Eva Ohnelohn', stunden: 6 }] })
    expect(j.summe).toMatchObject({ stunden: 14, kosten: 160, spesen: 0 })
  })
  it('ungültiger Monat wird abgelehnt', async () => {
    expect((await get('?monat=2026-13')).status).toBe(400)
    expect((await get('')).status).toBe(400)
  })
  it('nur der Chef sieht Lohnkosten', async () => {
    for (const r of ['disponent', 'bauleiter', 'mitarbeiter', 'lager']) { rolle = r; expect((await get('?monat=2026-11')).status).toBe(403) }
  })
  it('Spesen: Tagesberechnung ersetzt die Handeingabe des Tages, Verteilung nach Stunden auf die Baustellen, nichts doppelt', async () => {
    const P2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    db.projects.push({ id: P2, name: 'Halle Süd' })
    db.time_entries.length = 0
    db.time_entries.push(
      { id: 'a', employee_id: E1, project_id: P1, work_date: '2026-11-10', hours: 6, spesen_euro: 14 },
      { id: 'b', employee_id: E1, project_id: P2, work_date: '2026-11-10', hours: 2, spesen_euro: 7 },
      { id: 'c', employee_id: E1, project_id: P1, work_date: '2026-11-11', hours: 8, spesen_euro: 6 })
    db.spesen_tage = [{ employee_id: E1, work_date: '2026-11-10', einsatzart: 'auswaerts_voll', vorschlag_tarif: 24, vorschlag_steuer: 28, betrag_manuell: null }]
    const j = await (await get('?monat=2026-11')).json()
    const m = j.baustellen.find((b: any) => b.projectId === P1), h = j.baustellen.find((b: any) => b.projectId === P2)
    expect(m.spesen).toBe(24); expect(h.spesen).toBe(6)
    expect(j.summe.spesen).toBe(30)
    expect(j.baustellen.find((b: any) => b.projectId === P1).mitarbeiter[0].spesen).toBe(24)
  })
  it('Spesen ohne Buchung mit Stunden bleiben sichtbar', async () => {
    db.time_entries.length = 0
    db.spesen_tage = [{ employee_id: E1, work_date: '2026-11-12', einsatzart: 'heimfahrt', vorschlag_tarif: 3.5, vorschlag_steuer: 14, betrag_manuell: null }]
    const j = await (await get('?monat=2026-11')).json()
    expect(j.spesenOhneZuordnung).toMatchObject([{ work_date: '2026-11-12', betrag: 3.5 }])
  })
})

describe('Route Lohnkosten mit Gehalt', () => {
  const E3 = '33333333-3333-4333-8333-333333333333', E4 = '44444444-4444-4444-8444-444444444444'
  it('bewertet Stunden eines Gehaltsempfängers mit dem Stundenwert aus den Wochenstunden; ohne Wochenstunden erscheinen sie unter „ohne Lohn“', async () => {
    db.employees.push({ id: E3, first_name: 'Petra', last_name: 'Gehalt', weekly_hours: 40 }, { id: E4, first_name: 'Hans', last_name: 'Ohnestunden', weekly_hours: null })
    db.employee_wages.push({ employee_id: E3, lohnart: 'gehalt', monatsgehalt: 3500, stundenlohn: null, gueltig_ab: '2026-01-01' }, { employee_id: E4, lohnart: 'gehalt', monatsgehalt: 3000, stundenlohn: null, gueltig_ab: '2026-01-01' })
    db.time_entries.push({ id: 't4', employee_id: E3, project_id: P1, work_date: '2026-11-12', hours: 8 }, { id: 't5', employee_id: E4, project_id: P1, work_date: '2026-11-12', hours: 4 })
    const j = await (await get('?monat=2026-11')).json()
    const ma = j.baustellen[0].mitarbeiter.find((m: { employeeId: string }) => m.employeeId === E3)
    expect(ma).toMatchObject({ stunden: 8, kosten: 161.54 })
    expect(j.ohneLohn.mitarbeiter.map((m: { name: string }) => m.name)).toEqual(expect.arrayContaining(['Eva Ohnelohn', 'Hans Ohnestunden']))
  })
  it('ältere Datenbank ohne Gehaltsspalten rechnet weiter mit dem Stundenlohn', async () => {
    const fake = baueFakeRest(db)
    vi.stubGlobal('fetch', async (u: string, init?: RequestInit) => (String(u).includes('employee_wages') && String(u).includes('lohnart') ? new Response('column does not exist', { status: 400 }) : fake(u, init)))
    const j = await (await get('?monat=2026-11')).json()
    expect(j.baustellen[0]).toMatchObject({ stunden: 8, kosten: 160 })
  })
})

