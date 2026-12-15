import { describe, it, expect, beforeEach, vi } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'admin' } }) }) }) }),
  }),
}))

const ID = '11111111-1111-4111-8111-111111111111'
const PROJ = '22222222-2222-4222-8222-222222222222'
const M_LV = '33333333-3333-4333-8333-333333333333'
const M_FOTO = '44444444-4444-4444-8444-444444444444'
const M_FREMD = '55555555-5555-4555-8555-555555555555'
const PDF = Buffer.from('%PDF-1.4\nLV-Inhalt')
const anruf: { url: string; method: string; body?: unknown }[] = []
let angebot: Record<string, unknown>
let medien: Record<string, unknown>[]
let datei: Buffer

beforeEach(() => {
  anruf.length = 0
  datei = PDF
  angebot = { id: ID, project_id: PROJ }
  medien = [
    { id: M_LV, project_id: PROJ, file_name: 'LV Irrel.pdf', file_type: 'application/pdf', storage_path: `projects/${PROJ}/lv.pdf`, created_at: '2026-12-01', metadata: { kind: 'dokument', bezeichnung: 'Leistungsverzeichnis' } },
    { id: M_FOTO, project_id: PROJ, file_name: 'fassade.jpg', file_type: 'image/jpeg', storage_path: `projects/${PROJ}/f.jpg`, created_at: '2026-12-02', metadata: {} },
    { id: M_FREMD, project_id: 'anderes-projekt', file_name: 'fremd.pdf', file_type: 'application/pdf', storage_path: 'projects/x/fremd.pdf', created_at: '2026-12-03', metadata: {} },
  ]
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const method = init?.method || 'GET'
    anruf.push({ url: u, method, body: init?.body })
    const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } })
    if (u.includes('/storage/v1/object/project-media/projects/') && method === 'GET') return new Response(new Uint8Array(datei))
    if (u.includes('/storage/v1/')) return new Response('{}', { status: 200 })
    if (u.includes('/rest/v1/freie_angebote') && method === 'GET') return json([angebot])
    if (u.includes('/rest/v1/freie_angebote') && method === 'PATCH') return json([angebot])
    if (u.includes('/rest/v1/project_media')) {
      const m = /[?&]id=eq\.([^&]+)/.exec(u)
      if (m) return json(medien.filter((x) => x.id === m[1]))
      const p = /project_id=eq\.([^&]+)/.exec(u)
      return json(medien.filter((x) => x.project_id === p?.[1]))
    }
    return json([])
  }))
})

const route = () => import('@/app/api/freie-angebote/anlage/route')
const liste = async () => (await route()).GET(new Request(`http://x?id=${ID}`) as never)
const waehle = async (mediaId: string) => (await route()).POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ id: ID, mediaId }) }) as never)

describe('Anlage aus den Dokumenten der Baustelle', () => {
  it('listet nur PDFs der Baustelle des Angebots', async () => {
    const j = await (await liste()).json()
    expect(j.dokumente.map((d: { id: string }) => d.id)).toEqual([M_LV])
    expect(j.dokumente[0].bezeichnung).toBe('Leistungsverzeichnis')
  })
  it('ohne Baustelle: leere Liste mit Hinweis', async () => {
    angebot = { id: ID, project_id: null }
    const j = await (await liste()).json()
    expect(j.dokumente).toEqual([])
    expect(j.ohneBaustelle).toBe(true)
  })
  it('übernimmt das Dokument als Anlage (Kopie, Name bereinigt)', async () => {
    const r = await waehle(M_LV)
    expect(r.status).toBe(200)
    expect((await r.json()).anlage_name).toBe('LV Irrel.pdf')
    expect(anruf.some((a) => a.method === 'POST' && a.url.endsWith(`/project-media/freie-angebote-anlagen/${ID}.pdf`))).toBe(true)
    expect(JSON.parse(String(anruf.find((a) => a.method === 'PATCH')!.body))).toEqual({ anlage_pfad: `freie-angebote-anlagen/${ID}.pdf`, anlage_name: 'LV Irrel.pdf' })
    // Original bleibt: nichts wird gelöscht
    expect(anruf.some((a) => a.method === 'DELETE')).toBe(false)
  })
  it('lehnt Dokumente anderer Baustellen, Fotos und unbekannte Ids ab', async () => {
    expect((await waehle(M_FREMD)).status).toBe(404)
    expect((await waehle(M_FOTO)).status).toBe(400)
    expect((await waehle('66666666-6666-4666-8666-666666666666')).status).toBe(404)
    expect((await waehle('abc')).status).toBe(400)
    expect(anruf.some((a) => a.method === 'PATCH')).toBe(false)
  })
  it('lehnt zu große oder keine echten PDFs ab', async () => {
    datei = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(3 * 1024 * 1024)])
    expect((await waehle(M_LV)).status).toBe(400)
    datei = Buffer.from('kein pdf')
    expect((await waehle(M_LV)).status).toBe(400)
    expect(anruf.some((a) => a.method === 'PATCH')).toBe(false)
  })
  it('Angebot ohne Baustelle kann nichts übernehmen', async () => {
    angebot = { id: ID, project_id: null }
    expect((await waehle(M_LV)).status).toBe(400)
  })
})
