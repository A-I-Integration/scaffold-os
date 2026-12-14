import { describe, it, expect, beforeEach, vi } from 'vitest'

// Anlage zum Angebot bei Projekten (Anfragen & Angebote): ablegen, entfernen und beim Versand über /api/email mitschicken.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
process.env.RESEND_API_KEY = 'x'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'admin' } }) }) }) }),
  }),
}))
type Mail = { attachments?: { filename: string; content: string }[]; html: string }
const gesendet: Mail[] = []
vi.mock('@/lib/mail-versand', () => ({
  mailVersandMoeglich: async () => true,
  mailClient: async () => ({ emails: { send: async (m: Mail) => { gesendet.push(m); return { data: { id: 'm1' }, error: null } } } }),
}))
vi.mock('@/lib/angebot-link', () => ({ sichereAngebotToken: async () => 'tok' }))
vi.mock('@/lib/versand-protokoll', () => ({ protokolliereVersand: async () => undefined }))
const sperre = vi.hoisted(() => ({ aufrufe: 0 }))
vi.mock('@/lib/cad/projektnummer-sperre', () => ({
  sperreFuerExterneVerwendung: async () => { sperre.aufrufe += 1; return 'ev1' },
  markiereVersandFehler: async () => true,
  pruefeProjektnummerImDokument: async () => undefined,
  projektIdZuRechnung: async () => null,
  FEHLVERSAND_NICHT_PROTOKOLLIERT: '',
  SperreFehler: class extends Error { status = 409 },
}))

const ID = '22222222-2222-4222-8222-222222222222'
const PDF = Buffer.from('%PDF-1.4\nAnlage-Inhalt')
const anruf: { url: string; method: string; body?: unknown }[] = []
let projekt: Record<string, unknown>
let anlageDa: boolean
let spaltenDa: boolean

beforeEach(() => {
  anruf.length = 0; gesendet.length = 0; sperre.aufrufe = 0; anlageDa = true; spaltenDa = true
  projekt = { id: ID, anlage_pfad: `projekt-anlagen/${ID}.pdf`, anlage_name: 'Angebot Verkehrssicherung.pdf' }
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const method = init?.method || 'GET'
    anruf.push({ url: u, method, body: init?.body })
    const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } })
    if (u.includes('/storage/v1/object/project-media/projekt-anlagen/') && method === 'GET') return anlageDa ? new Response(PDF) : new Response('weg', { status: 404 })
    if (u.includes('/storage/v1/')) return new Response('{}', { status: 200 })
    if (u.includes('/rest/v1/projects') && !spaltenDa && (u.includes('anlage_') || String(init?.body ?? '').includes('anlage_'))) return new Response('{"code":"42703","message":"column projects.anlage_pfad does not exist"}', { status: 400 })
    if (u.includes('/rest/v1/projects') && (method === 'GET' || method === 'PATCH')) return json([projekt])
    if (u.includes('/rest/v1/email_log')) return new Response(null, { status: 201 })
    return json([])
  }))
})

const anlageRoute = () => import('@/app/api/projekt-anlage/route')
const emailRoute = () => import('@/app/api/email/route')
const postAnlage = async (b: unknown) => (await anlageRoute()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify(b) }) as never)
const sende = async () => (await emailRoute()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ to: 'kunde@test.de', projectName: 'Brückenstraße', projectId: ID, customerName: 'Kunde', pdfBase64: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 haupt').toString('base64') }) }))

describe('Anlage zum Angebot bei Projekten', () => {
  it('legt eine PDF ab, bereinigt den Dateinamen und trägt sie beim Projekt ein', async () => {
    const r = await postAnlage({ id: ID, name: 'C:\\Ordner\\Angebot_122192 (final)#.pdf', pdfBase64: 'data:application/pdf;base64,' + PDF.toString('base64') })
    expect(r.status).toBe(200)
    expect((await r.json()).anlage_name).toBe('Angebot_122192 final.pdf')
    expect(anruf.some((a) => a.method === 'POST' && a.url.endsWith(`/project-media/projekt-anlagen/${ID}.pdf`))).toBe(true)
    expect(JSON.parse(String(anruf.find((a) => a.method === 'PATCH')!.body))).toEqual({ anlage_pfad: `projekt-anlagen/${ID}.pdf`, anlage_name: 'Angebot_122192 final.pdf' })
  })
  it('lehnt Dateien ab, die keine PDF sind, zu groß sind oder zu keinem Projekt gehören', async () => {
    expect((await postAnlage({ id: ID, name: 'x.pdf', pdfBase64: Buffer.from('kein pdf').toString('base64') })).status).toBe(400)
    const gross = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(3 * 1024 * 1024)])
    expect((await postAnlage({ id: ID, name: 'x.pdf', pdfBase64: gross.toString('base64') })).status).toBe(400)
    expect((await postAnlage({ id: 'abc', name: 'x.pdf', pdfBase64: PDF.toString('base64') })).status).toBe(400)
    expect(anruf.some((a) => a.method === 'POST' && a.url.includes('/storage/'))).toBe(false)
  })
  it('meldet fehlendes SQL verständlich (503) und liest ohne die Spalten ohne Fehler', async () => {
    spaltenDa = false
    const r = await postAnlage({ id: ID, name: 'x.pdf', pdfBase64: PDF.toString('base64') })
    expect(r.status).toBe(503)
    expect((await r.json()).error).toMatch(/phase-projekt-anlage\.sql/)
    const g = await (await anlageRoute()).GET(new Request(`http://x?id=${ID}`) as never)
    expect((await g.json()).bereit).toBe(false)
  })
  it('GET liefert den Namen der Anlage', async () => {
    const g = await (await anlageRoute()).GET(new Request(`http://x?id=${ID}`) as never)
    expect((await g.json()).anlage_name).toBe('Angebot Verkehrssicherung.pdf')
  })
  it('entfernt die Anlage: Spalten leeren, Datei löschen', async () => {
    const r = await (await anlageRoute()).DELETE(new Request(`http://x?id=${ID}`, { method: 'DELETE' }) as never)
    expect(r.status).toBe(200)
    expect(JSON.parse(String(anruf.find((a) => a.method === 'PATCH')!.body))).toEqual({ anlage_pfad: null, anlage_name: null })
    expect(anruf.some((a) => a.method === 'DELETE' && a.url.includes('projekt-anlagen'))).toBe(true)
  })
  it('Angebots-Mail hängt die Anlage als zweiten Anhang an', async () => {
    const r = await sende()
    expect(r.status).toBe(200)
    expect(gesendet[0].attachments).toHaveLength(2)
    expect(gesendet[0].attachments![0].filename).toMatch(/^Angebot_/)
    expect(gesendet[0].attachments![1].filename).toBe('Angebot Verkehrssicherung.pdf')
    expect(Buffer.from(gesendet[0].attachments![1].content, 'base64').toString()).toBe(PDF.toString())
    expect(gesendet[0].html).toContain('weitere Anlage')
  })
  it('Angebots-Mail ohne Anlage schickt nur das Angebot', async () => {
    projekt.anlage_pfad = null; projekt.anlage_name = null
    const r = await sende()
    expect(r.status).toBe(200)
    expect(gesendet[0].attachments).toHaveLength(1)
    expect(gesendet[0].html).not.toContain('weitere Anlage')
  })
  it('ohne die SQL-Spalten geht das Angebot wie bisher raus', async () => {
    spaltenDa = false
    const r = await sende()
    expect(r.status).toBe(200)
    expect(gesendet[0].attachments).toHaveLength(1)
  })
  it('bricht ab, wenn die Anlage nicht gelesen werden kann: nichts gesendet, Projektnummer nicht gesperrt', async () => {
    anlageDa = false
    const r = await sende()
    expect(r.status).toBe(502)
    expect(gesendet).toHaveLength(0)
    expect(sperre.aufrufe).toBe(0)
  })
})
