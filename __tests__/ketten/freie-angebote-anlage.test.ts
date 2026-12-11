import { describe, it, expect, beforeEach, vi } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
process.env.RESEND_API_KEY = 'x'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'admin' } }) }) }) }),
  }),
}))
const gesendet: { attachments: { filename: string; content: string }[] }[] = []
vi.mock('@/lib/mail-versand', () => ({
  mailVersandMoeglich: async () => true,
  mailClient: async () => ({ emails: { send: async (m: { attachments: { filename: string; content: string }[] }) => { gesendet.push(m); return { data: { id: 'm1' }, error: null } } } }),
}))

const ID = '11111111-1111-4111-8111-111111111111'
const PDF = Buffer.from('%PDF-1.4\nAnlage-Inhalt')
const anruf: { url: string; method: string; body?: unknown }[] = []
let angebot: Record<string, unknown>
let anlageDa: boolean

beforeEach(() => {
  anruf.length = 0; gesendet.length = 0; anlageDa = true
  angebot = { id: ID, nummer: 'AN26/0001', status: 'entwurf', customer_id: null, project_id: null, anlage_pfad: `freie-angebote-anlagen/${ID}.pdf`, anlage_name: 'Angebot Verkehrssicherung.pdf' }
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const method = init?.method || 'GET'
    anruf.push({ url: u, method, body: init?.body })
    const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } })
    if (u.includes('/storage/v1/object/project-media/freie-angebote-anlagen/') && method === 'GET') return anlageDa ? new Response(PDF) : new Response('weg', { status: 404 })
    if (u.includes('/storage/v1/')) return new Response('{}', { status: 200 })
    if (u.includes('/rest/v1/freie_angebote') && method === 'GET') return json([angebot])
    if (u.includes('/rest/v1/freie_angebote') && method === 'PATCH') return json([angebot])
    if (u.includes('/rest/v1/email_log')) return new Response(null, { status: 201 })
    return json([])
  }))
})

const anlageRoute = () => import('@/app/api/freie-angebote/anlage/route')
const sendenRoute = () => import('@/app/api/freie-angebote/senden/route')
const postAnlage = async (b: unknown) => (await anlageRoute()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify(b) }) as never)

describe('Anlage zum Freien Angebot', () => {
  it('legt eine PDF ab, bereinigt den Dateinamen und trägt sie beim Angebot ein', async () => {
    const r = await postAnlage({ id: ID, name: 'C:\\Ordner\\Angebot_122192 (final)#.pdf', pdfBase64: 'data:application/pdf;base64,' + PDF.toString('base64') })
    expect(r.status).toBe(200)
    const j = await r.json()
    expect(j.anlage_name).toBe('Angebot_122192 final.pdf')
    expect(anruf.some((a) => a.method === 'POST' && a.url.endsWith(`/project-media/freie-angebote-anlagen/${ID}.pdf`))).toBe(true)
    const patch = anruf.find((a) => a.method === 'PATCH')!
    expect(JSON.parse(String(patch.body))).toEqual({ anlage_pfad: `freie-angebote-anlagen/${ID}.pdf`, anlage_name: 'Angebot_122192 final.pdf' })
  })
  it('lehnt Dateien ab, die keine PDF sind, zu groß sind oder zu keinem Angebot gehören', async () => {
    expect((await postAnlage({ id: ID, name: 'x.pdf', pdfBase64: Buffer.from('kein pdf').toString('base64') })).status).toBe(400)
    const gross = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(3 * 1024 * 1024)])
    expect((await postAnlage({ id: ID, name: 'x.pdf', pdfBase64: gross.toString('base64') })).status).toBe(400)
    expect((await postAnlage({ id: 'abc', name: 'x.pdf', pdfBase64: PDF.toString('base64') })).status).toBe(400)
    expect(anruf.some((a) => a.method === 'POST' && a.url.includes('/storage/'))).toBe(false)
  })
  it('entfernt die Anlage: Spalten leeren, Datei löschen', async () => {
    const r = await (await anlageRoute()).DELETE(new Request(`http://x?id=${ID}`, { method: 'DELETE' }) as never)
    expect(r.status).toBe(200)
    expect(JSON.parse(String(anruf.find((a) => a.method === 'PATCH')!.body))).toEqual({ anlage_pfad: null, anlage_name: null })
    expect(anruf.some((a) => a.method === 'DELETE' && a.url.includes('freie-angebote-anlagen'))).toBe(true)
  })
  it('Versand hängt die Anlage als zweiten Anhang an', async () => {
    const r = await (await sendenRoute()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ id: ID, to: 'kunde@test.de', betreff: 'Angebot', nachricht: 'Hallo', pdfBase64: Buffer.from('%PDF-1.4 haupt').toString('base64'), mitLink: false }) }) as never)
    expect(r.status).toBe(200)
    expect(gesendet[0].attachments[1].filename).toBe('Angebot Verkehrssicherung.pdf')
    expect(gesendet[0].attachments).toHaveLength(2)
    expect(Buffer.from(gesendet[0].attachments[1].content, 'base64').toString()).toBe(PDF.toString())
  })
  it('Versand ohne Anlage schickt nur das Angebot', async () => {
    angebot.anlage_pfad = null; angebot.anlage_name = null
    const r = await (await sendenRoute()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ id: ID, to: 'kunde@test.de', betreff: 'Angebot', nachricht: 'Hallo', pdfBase64: Buffer.from('%PDF-1.4 haupt').toString('base64'), mitLink: false }) }) as never)
    expect(r.status).toBe(200)
    expect(gesendet[0].attachments).toHaveLength(1)
  })
  it('Versand bricht ab, wenn die Anlage nicht gelesen werden kann, und verschickt nichts', async () => {
    anlageDa = false
    const r = await (await sendenRoute()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ id: ID, to: 'kunde@test.de', betreff: 'Angebot', nachricht: 'Hallo', pdfBase64: Buffer.from('%PDF-1.4 haupt').toString('base64'), mitLink: false }) }) as never)
    expect(r.status).toBe(502)
    expect(gesendet).toHaveLength(0)
  })
})
