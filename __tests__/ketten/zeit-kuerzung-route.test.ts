import { describe, it, expect, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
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
const Z1 = '22222222-2222-4222-8222-222222222222'
const t = (h: string) => `2026-12-01T${h}:00+01:00`
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = {
    employees: [{ id: E1, first_name: 'Max', last_name: 'Muster', status: 'active', role: 'monteur' }],
    time_entries: [{ id: Z1, employee_id: E1, work_date: '2026-12-01', start_time: t('07:00'), end_time: t('15:30'), hours: 8, break_minutes: 30, note: null, kuerzung_stunden: 0, kuerzung_grund: null }],
  }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const route = () => import('@/app/api/zeiterfassung/route')
const put = async (b: unknown) => (await route()).PUT(new Request('http://x', { method: 'PUT', body: JSON.stringify(b) }) as never)
const get = async () => (await route()).GET(new Request('http://x/api/zeiterfassung?month=2026-12') as never)
const zeile = () => db.time_entries[0] as Record<string, unknown>

describe('Stundenkürzung mit internem Grund (Petra: „Stundenabzug am 01.12. … intern dokumentieren“)', () => {
  it('kürzt 1 h mit Grund: hours sinkt auf 7, Original bleibt rekonstruierbar', async () => {
    const r = await put({ id: Z1, kuerzung_stunden: 1, kuerzung_grund: 'Leistung nicht erbracht' })
    expect(r.status).toBe(200)
    expect(zeile().hours).toBe(7)
    expect(zeile().kuerzung_stunden).toBe(1)
    expect(zeile().kuerzung_grund).toBe('Leistung nicht erbracht')
  })
  it('zweite Kürzung ersetzt die erste (rechnet vom Original 8 h, nicht von 7 h)', async () => {
    await put({ id: Z1, kuerzung_stunden: 1, kuerzung_grund: 'A' })
    await put({ id: Z1, kuerzung_stunden: 0.5, kuerzung_grund: 'B' })
    expect(zeile().hours).toBe(7.5)
    expect(zeile().kuerzung_stunden).toBe(0.5)
  })
  it('Kürzung 0 hebt auf: hours wieder 8, Grund gelöscht', async () => {
    await put({ id: Z1, kuerzung_stunden: 1, kuerzung_grund: 'A' })
    await put({ id: Z1, kuerzung_stunden: 0 })
    expect(zeile().hours).toBe(8); expect(zeile().kuerzung_stunden).toBe(0); expect(zeile().kuerzung_grund).toBeNull()
  })
  it('neue Stunden + Kürzung zusammen: Kürzung gilt auf die eingegebenen Stunden', async () => {
    await put({ id: Z1, hours: 9, break_minutes: 30, kuerzung_stunden: 2, kuerzung_grund: 'X' })
    expect(zeile().hours).toBe(7); expect(zeile().kuerzung_stunden).toBe(2)
  })
  it('Kürzung ohne Grund, über den Stunden oder negativ → 400, Eintrag unverändert', async () => {
    expect((await put({ id: Z1, kuerzung_stunden: 1 })).status).toBe(400)
    expect((await put({ id: Z1, kuerzung_stunden: 9, kuerzung_grund: 'zu viel' })).status).toBe(400)
    expect((await put({ id: Z1, kuerzung_stunden: -1, kuerzung_grund: 'neg' })).status).toBe(400)
    expect(zeile().hours).toBe(8); expect(zeile().kuerzung_stunden).toBe(0)
  })
  it('Bauleiter darf nicht kürzen (403)', async () => {
    rolle = 'bauleiter'
    expect((await put({ id: Z1, kuerzung_stunden: 1, kuerzung_grund: 'A' })).status).toBe(403)
  })
  it('Monatsansicht: Admin/Dispo sehen den Grund, Bauleiter nicht', async () => {
    await put({ id: Z1, kuerzung_stunden: 1, kuerzung_grund: 'Vertraulich' })
    const a = await (await get()).json()
    expect(a.entriesByEmployee[E1][0].kuerzung_grund).toBe('Vertraulich')
    expect(a.entriesByEmployee[E1][0].hours).toBe(7)
    rolle = 'disponent'
    expect((await (await get()).json()).entriesByEmployee[E1][0].kuerzung_grund).toBe('Vertraulich')
    rolle = 'bauleiter'
    const b = await (await get()).json()
    expect(b.entriesByEmployee[E1][0].kuerzung_grund).toBeUndefined()
    expect(b.entriesByEmployee[E1][0].hours).toBe(7)
  })
})

describe('Der Grund bleibt intern: nie im Steuerberater-Paket, nie im Stundenzettel des Mitarbeiters', () => {
  it('Steuerberater-Paket und Mein-Stundenzettel greifen die Spalten nicht an', () => {
    for (const datei of ['lib/steuerberater-paket.ts', 'app/api/steuerberater-paket/route.ts', 'app/api/mein-stundenzettel/route.ts']) {
      const q = readFileSync(datei, 'utf8')
      expect(q, datei).not.toMatch(/kuerzung_grund/)
    }
    // Der Stundenzettel liest eine feste Spaltenliste – der Grund ist nicht darin
    const sz = readFileSync('app/api/mein-stundenzettel/route.ts', 'utf8')
    const sel = sz.match(/rest\/v1\/time_entries\?select=([^&`]+)/)?.[1] ?? ''
    expect(sel).toContain('hours')
    expect(sel.split(',')).not.toContain('kuerzung_grund')
  })
  it('Steuerberater-Stunden-CSV enthält nur die gekürzten Stunden und die Bemerkung', async () => {
    const m = await import('@/lib/steuerberater-paket')
    const { csv } = m.stundenCsv([{ id: E1, first_name: 'Max', last_name: 'Muster', personalnummer: '7' } as never], { [E1]: [{ employee_id: E1, work_date: '2026-12-01', hours: 7, note: null, kuerzung_stunden: 1, kuerzung_grund: 'Vertraulich' } as never] })
    expect(csv).toContain('7')
    expect(csv).not.toContain('Vertraulich')
    expect(csv).not.toContain('8,00')
  })
})
