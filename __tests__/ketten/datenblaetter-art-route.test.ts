import { describe, it, expect, beforeEach, vi } from 'vitest'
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
  db = { datenblaetter: [] }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const route = () => import('@/app/api/datenblaetter/route')
const post = async (b: unknown) => (await route()).POST(new Request('http://x/api', { method: 'POST', body: JSON.stringify(b) }) as never)
const liste = async () => (await (await route()).GET()).json()
const eintragen = (art?: string) => post({ aktion: 'eintragen', path: 'blaetter/abc123.pdf', file_name: 'Anleitung.pdf', size: 1000, bezeichnung: 'Anleitung', ...(art ? { art } : {}) })

describe('Route Datenblätter: Art der Unterlage', () => {
  it('ohne Angabe ist es ein Datenblatt', async () => {
    expect((await eintragen()).status).toBe(200)
    const j = await liste()
    expect(j.datenblaetter[0].art).toBe('datenblatt')
  })
  it('speichert eine Aufbau- und Verwendungsanleitung als Anleitung', async () => {
    expect((await eintragen('anleitung')).status).toBe(200)
    expect(db.datenblaetter[0].art).toBe('anleitung')
    expect((await liste()).datenblaetter[0].art).toBe('anleitung')
  })
  it('lehnt eine unbekannte Art ab', async () => {
    expect((await eintragen('sonstiges')).status).toBe(400)
  })
  it('Mitarbeiter haben keinen Zugriff', async () => {
    rolle = 'mitarbeiter'
    expect((await eintragen('anleitung')).status).toBe(403)
  })
})
