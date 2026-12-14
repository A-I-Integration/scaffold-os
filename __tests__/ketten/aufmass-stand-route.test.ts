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

const P = '11111111-1111-4111-8111-111111111111'
const aufmass = {
  bereiche: [{ id: 'b', nr: 1, bezeichnung: 'Bereich 1' }],
  ereignisse: [{ id: 'E', bereichId: 'b', art: 'aufbau', datum: '2026-09-01' }],
  positionen: [{ id: 'p1', oz: '1.1.1', art: 'leistung', kurztext: 'Gerüst', einheit: 'm²', einheitspreis: 10, mietPositionId: 'p2', grundvorhaltungWochen: 4 }, { id: 'p2', oz: '1.1.2', art: 'miete', kurztext: 'Miete', einheitspreis: 0.5 }],
  zeilen: [{ id: 'z1', kennung: '1-G0010', positionId: 'p1', bereichId: 'b', bezeichnung: 'Nord', laenge: '10', hoehe: '8', aufbauEreignisId: 'E' }],
}
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = { projects: [{ id: P, data: { aufmassStand: { aufmass, abrechnungsende: '2026-11-30', rechnungNr: '', angebotNr: '', abrechnungen: [] } } }] }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const post = async (b: unknown) => (await import('@/app/api/aufmass-stand/route')).POST(new Request('http://x/api/aufmass-stand', { method: 'POST', body: JSON.stringify(b) }) as never)
const staende = () => ((db.projects[0] as { data: { aufmassStand: { abrechnungen: { rechnungNr: string; stichtag: string }[] } } }).data.aufmassStand.abrechnungen)

describe('Abrechnungsstand zur Rechnung festhalten', () => {
  it('hält den Stand mit Rechnungsnummer und Abrechnungsende fest; ein zweiter Aufruf ändert nichts', async () => {
    const r = await post({ project_id: P, invoice_number: 'RE-2026-0040' })
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ success: true, bereits: false, lfdNr: 1, stichtag: '2026-11-30' })
    expect(staende()).toHaveLength(1)
    expect(staende()[0]).toMatchObject({ rechnungNr: 'RE-2026-0040', stichtag: '2026-11-30' })
    const r2 = await post({ project_id: P, invoice_number: 'RE-2026-0040' })
    expect(await r2.json()).toMatchObject({ success: true, bereits: true, lfdNr: 1 })
    expect(staende()).toHaveLength(1)
  })
  it('ohne Abrechnungsende: klare Meldung, nichts gespeichert', async () => {
    ;(db.projects[0] as { data: { aufmassStand: { abrechnungsende: string } } }).data.aufmassStand.abrechnungsende = ''
    const r = await post({ project_id: P, invoice_number: 'RE-2026-0041' })
    expect(r.status).toBe(400)
    expect((await r.json()).error).toMatch(/Abrechnungsende/)
    expect(staende()).toHaveLength(0)
  })
  it('nur Admin und Disposition', async () => {
    rolle = 'bauleiter'
    expect((await post({ project_id: P, invoice_number: 'RE-1' })).status).toBe(403)
  })
})
