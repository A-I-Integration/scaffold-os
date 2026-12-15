import { describe, it, expect, beforeEach, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
let rolle = 'admin'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }), eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }),
  }),
}))

let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = { miet_preisliste: [] }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const route = () => import('@/app/api/miet-preisliste/route')
const post = async (b: unknown) => (await route()).POST(new Request('http://x/api', { method: 'POST', body: JSON.stringify(b) }) as never)
const liste = async () => (await (await route()).GET()).json()
const gerüst = { art: 'geruest', gruppe: 'Uni Breit P2', bezeichnung: 'max. 4,35 m', staffel: [{ ab: 1, preis: '62,08' }, { ab: 5, preis: '51,81' }] }

describe('Route Mietpreisliste', () => {
  it('Mitarbeiter haben keinen Zugriff', async () => {
    rolle = 'mitarbeiter'
    expect((await (await route()).GET()).status).toBe(403)
    expect((await post(gerüst)).status).toBe(403)
  })
  it('legt einen Eintrag an und liefert die Staffel sortiert zurück', async () => {
    expect((await post(gerüst)).status).toBe(200)
    const j = await liste()
    expect(j.eintraege).toHaveLength(1)
    expect(j.eintraege[0].staffel).toEqual([{ ab: 1, preis: 62.08 }, { ab: 5, preis: 51.81 }])
    expect(j.tabelleFehlt).toBe(false)
  })
  it('ändert einen Eintrag über die ID', async () => {
    await post(gerüst)
    const id = db.miet_preisliste[0].id
    db.miet_preisliste[0].id = '11111111-1111-4111-8111-111111111111'
    expect((await post({ ...gerüst, id: '11111111-1111-4111-8111-111111111111', staffel: [{ ab: 1, preis: 70 }] })).status).toBe(200)
    expect(db.miet_preisliste[0].staffel).toEqual([{ ab: 1, preis: 70 }])
    expect(id).toBeTruthy()
  })
  it('lehnt falsche Eingaben ab', async () => {
    expect((await post({ ...gerüst, staffel: [] })).status).toBe(400)
    expect((await post({ ...gerüst, id: 'kaputt' })).status).toBe(400)
  })
  it('löscht einen Eintrag', async () => {
    db.miet_preisliste.push({ id: '22222222-2222-4222-8222-222222222222', art: 'anlieferung', gruppe: 'Anlieferung', bezeichnung: 'bis 10 km', staffel: [{ ab: 1, preis: 57.98 }], sortierung: 1 })
    const r = (await route()).DELETE(new NextRequest('http://x/api?id=22222222-2222-4222-8222-222222222222', { method: 'DELETE' }))
    expect((await r).status).toBe(200)
    expect(db.miet_preisliste).toHaveLength(0)
  })
})
