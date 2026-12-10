import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/auth', () => ({
  pruefeRolle: async () => ({ ok: true, userId: 'u1', role: 'admin' }),
  serverErrorResponse: () => new Response(JSON.stringify({ success: false, error: 'x' }), { status: 500 }),
}))
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'
const EID = '11111111-1111-4111-8111-111111111111', PID = '22222222-2222-4222-8222-222222222222'
const aufrufe: { url: string; init?: RequestInit }[] = []
let projekt: string | null = PID
beforeEach(() => {
  aufrufe.length = 0; projekt = PID
  globalThis.fetch = vi.fn(async (u: any, init?: any) => {
    aufrufe.push({ url: String(u), init })
    if (String(u).includes('rwe_einsaetze')) return new Response(JSON.stringify([{ projekt_id: projekt }]))
    if (String(u).includes('/storage/')) return new Response('{}')
    return new Response(JSON.stringify([{ id: 'm1' }]))
  }) as any
})
const anfrage = (datei: Blob | string, name = 'Anf ü.pdf', extra: Record<string, string> = {}) => {
  const f = new FormData(); f.append('einsatz_id', EID); for (const [k, v] of Object.entries(extra)) f.set(k, v); f.append('datei', datei as any, name)
  return new Request('http://x/api/rwe/anforderung', { method: 'POST', body: f }) as any
}
describe('RWE-Anforderung am Projekt ablegen', () => {
  it('legt ein PDF unter dem Projekt ab und trägt es in der Ablage ein', async () => {
    const { POST } = await import('../../app/api/rwe/anforderung/route')
    const r = await POST(anfrage(new Blob(['%PDF-1.4 test']), '../Anf ü.pdf'))
    expect((await r.json()).success).toBe(true)
    const up = aufrufe.find((a) => a.url.includes('/storage/'))!
    expect(up.url).toContain(`projects/${PID}/rwe/`); expect(up.url).not.toContain('..')
    const ins = JSON.parse(String(aufrufe.find((a) => a.url.endsWith('/project_media'))!.init!.body))
    expect(ins.project_id).toBe(PID); expect(ins.metadata).toMatchObject({ rwe_einsatz_id: EID, rwe_art: 'anforderung' })
  })
  it('lehnt Nicht-PDF ab und schreibt nichts', async () => {
    const { POST } = await import('../../app/api/rwe/anforderung/route')
    const r = await POST(anfrage(new Blob(['hallo'])))
    expect(r.status).toBe(400); expect(aufrufe.length).toBe(0)
  })
  it('verlangt ein verknüpftes Projekt', async () => {
    projekt = null
    const { POST } = await import('../../app/api/rwe/anforderung/route')
    const r = await POST(anfrage(new Blob(['%PDF-1.4 x'])))
    expect(r.status).toBe(400); expect(aufrufe.some((a) => a.url.includes('/storage/'))).toBe(false)
  })
  it('lehnt unbekannte Art ab', async () => {
    const { POST } = await import('../../app/api/rwe/anforderung/route')
    const r = await POST(anfrage(new Blob(['%PDF-1.4 x']), 'a.pdf', { art: 'sonstiges' }))
    expect(r.status).toBe(400)
  })
})
