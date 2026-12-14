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
const A1 = '33333333-3333-4333-8333-333333333331'
const A2 = '33333333-3333-4333-8333-333333333332'
const PDF1 = Buffer.from('%PDF-1.4\nAnlage-Eins')
const PDF2 = Buffer.from('%PDF-1.4\nAnlage-Zwei')
const anruf: { url: string; method: string; body?: unknown }[] = []
let projekt: { id: string; anlagen: unknown }
let weg: string[]
let spaltenDa: boolean

const eintrag = (id: string, name: string, groesse = 100) => ({ id, pfad: `projekt-anlagen/${ID}/${id}.pdf`, name, groesse })

beforeEach(() => {
  anruf.length = 0; gesendet.length = 0; sperre.aufrufe = 0; weg = []; spaltenDa = true
  projekt = { id: ID, anlagen: [eintrag(A1, 'Angebot Verkehrssicherung.pdf'), eintrag(A2, 'Angebot Verkehrssicherung.pdf')] }
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const method = init?.method || 'GET'
    anruf.push({ url: u, method, body: init?.body })
    const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } })
    if (u.includes('/storage/v1/object/project-media/projekt-anlagen/') && method === 'GET') {
      if (weg.some((w) => u.includes(w))) return new Response('weg', { status: 404 })
      return new Response(u.includes(A1) ? PDF1 : PDF2)
    }
    if (u.includes('/storage/v1/')) return new Response('{}', { status: 200 })
    if (u.includes('/rest/v1/projects') && !spaltenDa && (u.includes('anlagen') || String(init?.body ?? '').includes('anlagen'))) return new Response('{"code":"42703","message":"column projects.anlagen does not exist"}', { status: 400 })
    if (u.includes('/rest/v1/projects') && method === 'GET') return json([projekt])
    if (u.includes('/rest/v1/projects') && method === 'PATCH') { projekt.anlagen = JSON.parse(String(init?.body)).anlagen; return json([projekt]) }
    if (u.includes('/rest/v1/email_log')) return new Response(null, { status: 201 })
    return json([])
  }))
})

const anlageRoute = () => import('@/app/api/projekt-anlage/route')
const emailRoute = () => import('@/app/api/email/route')
const postAnlage = async (b: unknown) => (await anlageRoute()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify(b) }) as never)
const sende = async () => (await emailRoute()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ to: 'kunde@test.de', projectName: 'Brückenstraße', projectId: ID, customerName: 'Kunde', pdfBase64: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 haupt').toString('base64') }) }))

describe('Anlagen zum Angebot bei Projekten', () => {
  it('legt eine weitere PDF ab, bereinigt den Dateinamen und hängt sie an die Liste an', async () => {
    projekt.anlagen = [eintrag(A1, 'Erste.pdf')]
    const r = await postAnlage({ id: ID, name: 'C:\\Ordner\\Angebot_122192 (final)#.pdf', pdfBase64: 'data:application/pdf;base64,' + PDF2.toString('base64') })
    expect(r.status).toBe(200)
    const j = await r.json()
    expect(j.anlagen.map((a: { name: string }) => a.name)).toEqual(['Erste.pdf', 'Angebot_122192 final.pdf'])
    expect(anruf.some((a) => a.method === 'POST' && new RegExp(`/project-media/projekt-anlagen/${ID}/[0-9a-f-]{36}\\.pdf$`).test(a.url))).toBe(true)
    expect((projekt.anlagen as unknown[]).length).toBe(2)
  })
  it('lehnt Dateien ab, die keine PDF sind, zu groß sind oder zu keinem Projekt gehören', async () => {
    expect((await postAnlage({ id: ID, name: 'x.pdf', pdfBase64: Buffer.from('kein pdf').toString('base64') })).status).toBe(400)
    const gross = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(3 * 1024 * 1024)])
    expect((await postAnlage({ id: ID, name: 'x.pdf', pdfBase64: gross.toString('base64') })).status).toBe(400)
    expect((await postAnlage({ id: 'abc', name: 'x.pdf', pdfBase64: PDF1.toString('base64') })).status).toBe(400)
    expect(anruf.some((a) => a.method === 'POST' && a.url.includes('/storage/'))).toBe(false)
  })
  it('begrenzt auf 8 Anlagen und auf 10 MB zusammen', async () => {
    projekt.anlagen = Array.from({ length: 8 }, (_, i) => eintrag(`44444444-4444-4444-8444-44444444444${i}`, `A${i}.pdf`))
    const voll = await postAnlage({ id: ID, name: 'neu.pdf', pdfBase64: PDF1.toString('base64') })
    expect(voll.status).toBe(400)
    expect((await voll.json()).error).toMatch(/höchstens 8/)
    projekt.anlagen = [eintrag(A1, 'A.pdf', 9.9 * 1024 * 1024)]
    const gross = await postAnlage({ id: ID, name: 'neu.pdf', pdfBase64: Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(300 * 1024)]).toString('base64') })
    expect(gross.status).toBe(400)
    expect((await gross.json()).error).toMatch(/zusammen zu groß/)
  })
  it('meldet fehlendes SQL verständlich (503) und liest ohne die Spalte ohne Fehler', async () => {
    spaltenDa = false
    const r = await postAnlage({ id: ID, name: 'x.pdf', pdfBase64: PDF1.toString('base64') })
    expect(r.status).toBe(503)
    expect((await r.json()).error).toMatch(/phase-projekt-anlage\.sql/)
    const g = await (await anlageRoute()).GET(new Request(`http://x?id=${ID}`) as never)
    expect((await g.json()).bereit).toBe(false)
  })
  it('GET liefert die Liste ohne Dateipfade', async () => {
    const g = await (await anlageRoute()).GET(new Request(`http://x?id=${ID}`) as never)
    const j = await g.json()
    expect(j.anlagen).toEqual([{ id: A1, name: 'Angebot Verkehrssicherung.pdf', groesse: 100 }, { id: A2, name: 'Angebot Verkehrssicherung.pdf', groesse: 100 }])
  })
  it('entfernt genau eine Anlage: Liste kürzen, Datei löschen', async () => {
    const r = await (await anlageRoute()).DELETE(new Request(`http://x?id=${ID}&anlage=${A1}`, { method: 'DELETE' }) as never)
    expect(r.status).toBe(200)
    expect((await r.json()).anlagen.map((a: { id: string }) => a.id)).toEqual([A2])
    expect(anruf.some((a) => a.method === 'DELETE' && a.url.includes(A1))).toBe(true)
    expect(anruf.some((a) => a.method === 'DELETE' && a.url.includes(A2))).toBe(false)
  })
  it('Angebots-Mail hängt alle Anlagen an, gleiche Namen werden unterscheidbar', async () => {
    const r = await sende()
    expect(r.status).toBe(200)
    const a = gesendet[0].attachments!
    expect(a).toHaveLength(3)
    expect(a[0].filename).toMatch(/^Angebot_/)
    expect(a[1].filename).toBe('Angebot Verkehrssicherung.pdf')
    expect(a[2].filename).toBe('Angebot Verkehrssicherung (2).pdf')
    expect(Buffer.from(a[1].content, 'base64').toString()).toBe(PDF1.toString())
    expect(Buffer.from(a[2].content, 'base64').toString()).toBe(PDF2.toString())
    expect(gesendet[0].html).toContain('weitere Anlagen')
  })
  it('Angebots-Mail mit einer Anlage nennt sie im Singular', async () => {
    projekt.anlagen = [eintrag(A1, 'Eins.pdf')]
    await sende()
    expect(gesendet[0].attachments).toHaveLength(2)
    expect(gesendet[0].html).toContain('eine weitere Anlage')
  })
  it('Angebots-Mail ohne Anlagen schickt nur das Angebot', async () => {
    projekt.anlagen = []
    const r = await sende()
    expect(r.status).toBe(200)
    expect(gesendet[0].attachments).toHaveLength(1)
    expect(gesendet[0].html).not.toContain('Anlage')
  })
  it('ohne die SQL-Spalte geht das Angebot wie bisher raus', async () => {
    spaltenDa = false
    const r = await sende()
    expect(r.status).toBe(200)
    expect(gesendet[0].attachments).toHaveLength(1)
  })
  it('bricht ab, wenn eine Anlage nicht gelesen werden kann: nichts gesendet, Projektnummer nicht gesperrt', async () => {
    weg = [A2]
    const r = await sende()
    expect(r.status).toBe(502)
    expect(gesendet).toHaveLength(0)
    expect(sperre.aufrufe).toBe(0)
  })
})
