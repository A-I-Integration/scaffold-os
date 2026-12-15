import { describe, it, expect, beforeEach, vi } from 'vitest'
import { abMailEntwurf, abPdfName } from '@/lib/freies-angebot'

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
const gesendet: { to: string[]; subject: string; attachments: { filename: string; content: string }[] }[] = []
vi.mock('@/lib/mail-versand', () => ({
  mailVersandMoeglich: async () => true,
  mailClient: async () => ({ emails: { send: async (m: never) => { gesendet.push(m); return { data: { id: 'm1' }, error: null } } } }),
}))

const ID = '11111111-1111-4111-8111-111111111111'
let angebot: Record<string, unknown>
beforeEach(() => {
  gesendet.length = 0; rolle = 'admin'
  angebot = { id: ID, nummer: 'AN26/0499', status: 'angenommen', customer_id: null, project_id: null, ab_nummer: 'AB26/0012' }
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const method = init?.method || 'GET'
    if (u.includes('/rest/v1/freie_angebote') && method === 'GET') return new Response(JSON.stringify([angebot]), { status: 200 })
    return new Response('{}', { status: 200 })
  }))
})
const post = async (b: unknown) => (await import('@/app/api/freie-angebote/ab-senden/route')).POST(new Request('http://x', { method: 'POST', body: JSON.stringify(b) }) as never)
const gut = { id: ID, to: 'kunde@test.de', betreff: 'Auftragsbestätigung AB26/0012', nachricht: 'Hallo', pdfBase64: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 ab').toString('base64') }

describe('Auftragsbestätigung zum Freien Angebot per Mail', () => {
  it('schickt die PDF mit der AB-Nummer im Dateinamen an den Kunden', async () => {
    const r = await post(gut)
    expect(r.status).toBe(200)
    expect(gesendet).toHaveLength(1)
    expect(gesendet[0].to).toEqual(['kunde@test.de'])
    expect(gesendet[0].attachments).toHaveLength(1)
    expect(gesendet[0].attachments[0].filename).toBe('Auftragsbestaetigung_AB26_0012.pdf')
  })
  it('sendet nichts, solange das Angebot nicht angenommen ist oder die Nummer fehlt', async () => {
    angebot.status = 'versendet'
    expect((await post(gut)).status).toBe(400)
    angebot.status = 'angenommen'; angebot.ab_nummer = null
    expect((await post(gut)).status).toBe(400)
    expect(gesendet).toHaveLength(0)
  })
  it('prüft Adresse, Text, PDF und Rolle', async () => {
    expect((await post({ ...gut, to: 'keine-adresse' })).status).toBe(400)
    expect((await post({ ...gut, nachricht: ' ' })).status).toBe(400)
    expect((await post({ ...gut, pdfBase64: '' })).status).toBe(400)
    expect((await post({ ...gut, id: 'abc' })).status).toBe(400)
    rolle = 'monteur'
    expect((await post(gut)).status).toBe(403)
    expect(gesendet).toHaveLength(0)
  })
  it('Entwurf: Betreff mit Nummer und Objekt, Anrede, Firmenname', () => {
    const m = abMailEntwurf({ abNummer: 'AB26/0012', objekt: 'Musterstraße 1', briefanrede: 'Sehr geehrte Frau Muster', firmenname: 'Spanier & Bichler GmbH' })
    expect(m.betreff).toBe('Auftragsbestätigung AB26/0012 – Musterstraße 1')
    expect(m.nachricht).toContain('Sehr geehrte Frau Muster,')
    expect(m.nachricht).toContain('Auftragsbestätigung AB26/0012 für das Objekt Musterstraße 1')
    expect(m.nachricht.endsWith('Spanier & Bichler GmbH')).toBe(true)
    expect(abMailEntwurf({ abNummer: 'AB1' }).nachricht.startsWith('Sehr geehrte Damen und Herren,')).toBe(true)
    expect(abPdfName('AB26/0012')).toBe('Auftragsbestaetigung_AB26_0012.pdf')
  })
})
