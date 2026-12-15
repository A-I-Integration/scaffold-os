import { describe, it, expect, beforeEach, vi } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
process.env.RESEND_API_KEY = 'x'
let rolle = 'admin'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }) }) }) }),
  }),
}))
const gesendet: { to: string[]; attachments: { filename: string; content: string }[] }[] = []
vi.mock('@/lib/mail-versand', () => ({
  mailVersandMoeglich: async () => true,
  mailClient: async () => ({ emails: { send: async (m: never) => { gesendet.push(m); return { data: { id: 'm1' }, error: null } } } }),
}))

const ID = '22222222-2222-4222-8222-222222222222'
const anruf: { url: string; method: string; body?: string }[] = []
let projekt: Record<string, unknown>
beforeEach(() => {
  gesendet.length = 0; anruf.length = 0; rolle = 'admin'
  projekt = { id: ID, customer_id: null, data: { angebotsStatus: 'angenommen', auftragsbestaetigungNr: 'AB26/0007' } }
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const method = init?.method || 'GET'
    anruf.push({ url: u, method, body: init?.body as string | undefined })
    if (u.includes('/rest/v1/projects') && method === 'GET') return new Response(JSON.stringify([projekt]), { status: 200 })
    return new Response('{}', { status: 200 })
  }))
})
const post = async (b: unknown, id = ID) => (await import('@/app/api/auftragsbestaetigung/[projectId]/senden/route')).POST(new Request('http://x', { method: 'POST', body: JSON.stringify(b) }) as never, { params: Promise.resolve({ projectId: id }) })
const gut = { to: 'kunde@test.de', betreff: 'Auftragsbestätigung AB26/0007', nachricht: 'Hallo', pdfBase64: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 ab').toString('base64') }

describe('Auftragsbestätigung zum Aufmaß-Angebot per Mail', () => {
  it('schickt die PDF und setzt den Stand auf „beim Kunden“', async () => {
    const r = await post(gut)
    expect(r.status).toBe(200)
    expect(gesendet[0].to).toEqual(['kunde@test.de'])
    expect(gesendet[0].attachments[0].filename).toBe('Auftragsbestaetigung_AB26_0007.pdf')
    const patch = anruf.find((a) => a.method === 'PATCH' && a.url.includes('/rest/v1/projects'))!
    const d = JSON.parse(patch.body!).data
    expect(d.angebotsStatus).toBe('angenommen')
    expect(typeof d.abErstelltAm).toBe('string')
    expect(typeof d.abRuecklauf.versendetAm).toBe('string')
    expect(anruf.some((a) => a.method === 'POST' && a.url.endsWith('/rest/v1/email_log'))).toBe(true)
  })
  it('behält ein früheres Erstellungsdatum und einen vorhandenen Rücklauf', async () => {
    projekt.data = { ...(projekt.data as object), abErstelltAm: '2026-12-01T08:00:00.000Z', abRuecklauf: { versendetAm: '2026-12-02T08:00:00.000Z' } }
    await post(gut)
    const d = JSON.parse(anruf.find((a) => a.method === 'PATCH' && a.url.includes('/rest/v1/projects'))!.body!).data
    expect(d.abErstelltAm).toBe('2026-12-01T08:00:00.000Z')
    expect(d.abRuecklauf.versendetAm).toBe('2026-12-02T08:00:00.000Z')
  })
  it('sendet nichts ohne Annahme oder ohne AB-Nummer', async () => {
    projekt.data = { angebotsStatus: 'versendet', auftragsbestaetigungNr: 'AB26/0007' }
    expect((await post(gut)).status).toBe(400)
    projekt.data = { angebotsStatus: 'angenommen' }
    expect((await post(gut)).status).toBe(400)
    expect(gesendet).toHaveLength(0)
  })
  it('prüft Eingaben und Rolle', async () => {
    expect((await post({ ...gut, to: 'x' })).status).toBe(400)
    expect((await post({ ...gut, pdfBase64: '' })).status).toBe(400)
    expect((await post(gut, 'abc')).status).toBe(400)
    rolle = 'monteur'
    expect((await post(gut)).status).toBe(403)
    expect(gesendet).toHaveLength(0)
  })
})
