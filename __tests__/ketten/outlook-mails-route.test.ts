import { describe, it, expect, beforeEach, vi } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
vi.mock('@/lib/auth', () => ({
  pruefeRolle: async () => ({ ok: true, role: 'admin', userId: 'u1' }),
  serverErrorResponse: (e: unknown) => new Response(String(e), { status: 500 }),
}))
let lesen = true
let konto: unknown = { id: 'k1', email_address: 'info@firma.de', ms_refresh_token: 'x' }
vi.mock('@/lib/microsoft-mail', () => ({
  msKonfiguriert: () => true,
  firmenKontoLesen: async () => konto,
  lesetokenHolen: async () => { if (!lesen) throw new Error('LESEN_NICHT_FREIGEGEBEN'); return 'tok' },
}))

import { GET, POST } from '@/app/api/outlook/mails/route'

const MID = 'AAMk' + 'x'.repeat(40)
const PID = '11111111-1111-4111-8111-111111111111'
let gespeichert: any = null
let schonDa = false
const log: string[] = []

beforeEach(() => {
  lesen = true; schonDa = false; gespeichert = null; log.length = 0
  konto = { id: 'k1', email_address: 'info@firma.de', ms_refresh_token: 'x' }
  vi.stubGlobal('fetch', async (u: string, init?: RequestInit) => {
    const url = String(u); log.push(`${init?.method || 'GET'} ${url}`)
    const j = (o: unknown, status = 200) => ({ ok: status < 400, status, json: async () => o, text: async () => JSON.stringify(o), arrayBuffer: async () => new TextEncoder().encode('From: x').buffer }) as unknown as Response
    if (url.includes('graph.microsoft.com') && url.includes('$search')) return j({ value: [
      { id: MID, subject: 'AW: Lorscheider Gerüst', from: { emailAddress: { name: 'K', address: 'k@x.de' } }, toRecipients: [], receivedDateTime: '2026-12-16T09:00:00Z', bodyPreview: 'Hallo', categories: [] },
      { id: MID + '2', subject: 'Egal', from: { emailAddress: { name: 'Z', address: 'z@x.de' } }, toRecipients: [], receivedDateTime: '2026-12-17T09:00:00Z', bodyPreview: '', categories: ['In SCAFFOLD OS abgelegt'] } ] })
    if (url.includes('graph.microsoft.com') && url.includes('/$value')) return j({})
    if (url.includes('graph.microsoft.com') && init?.method === 'PATCH') return j({})
    if (url.includes('graph.microsoft.com')) return j({ id: MID, subject: 'Anfrage Netze', from: { emailAddress: { name: 'Firma', address: 'INFO@firma.de' } }, toRecipients: [{ emailAddress: { name: 'Netze GmbH', address: 'n@netze.de' } }], receivedDateTime: '2026-12-16T09:00:00Z', body: { content: 'Bitte Angebot' }, categories: ['Rot'] })
    if (url.includes('/rest/v1/email_log?project_id')) return j(schonDa ? [{ id: 'e' }] : [])
    if (url.includes('/storage/v1/')) return j({})
    if (url.includes('/rest/v1/email_log') && init?.method === 'POST') { gespeichert = JSON.parse(String(init.body)); return j([{ id: 'neu' }]) }
    return j({}, 404)
  })
})

const get = (q: string) => GET(new Request(`http://x/api/outlook/mails?${q}`) as never)
const post = (b: unknown) => POST(new Request('http://x/api/outlook/mails', { method: 'POST', body: JSON.stringify(b) }) as never)

describe('Outlook-Route', () => {
  it('Status: verbunden mit Lese-Freigabe', async () => { expect(await (await get('status=1')).json()).toMatchObject({ verbunden: true, lesen: true, adresse: 'info@firma.de' }) })
  it('Status: nur zum Senden verbunden', async () => { lesen = false; expect(await (await get('status=1')).json()).toMatchObject({ verbunden: true, lesen: false }) })
  it('Status: nicht verbunden', async () => { konto = null; expect(await (await get('status=1')).json()).toMatchObject({ verbunden: false, lesen: false }) })
  it('Suche: sortiert Treffer, abgelegte nach hinten, sucht nach Kunden-Adresse', async () => {
    const r = await (await get('kundeEmail=k%40x.de&projekt=Umbau+Lorscheider')).json()
    expect(r.mails.map((m: any) => m.betreff)).toEqual(['AW: Lorscheider Gerüst', 'Egal'])
    expect(r.mails[1].abgelegt).toBe(true)
    const s = log.find((l) => l.includes('$search'))!
    expect(decodeURIComponent(s)).toContain('k@x.de OR lorscheider')
  })
  it('Suche ohne Lese-Freigabe: 409 mit Hinweis', async () => {
    lesen = false; const r = await get('kundeEmail=k%40x.de'); expect(r.status).toBe(409); expect((await r.json()).code).toBe('LESEN_NICHT_FREIGEGEBEN')
  })
  it('Suche ohne Suchbegriffe: leere Liste mit Hinweis', async () => { const r = await (await get('')).json(); expect(r.mails).toEqual([]); expect(r.hinweis).toBeTruthy() })
  it('Ablegen: eigene Adresse = gesendet, Gegenseite = Empfänger, Original gespeichert, Kategorie gesetzt', async () => {
    const r = await (await post({ id: MID, project_id: PID })).json()
    expect(r).toMatchObject({ success: true, richtung: 'gesendet', gekennzeichnet: true, mitOriginal: true })
    expect(gespeichert).toMatchObject({ type: 'abgelegt', richtung: 'gesendet', gegenseite: 'Netze GmbH', to_email: 'n@netze.de', subject: 'Anfrage Netze', project_id: PID, attachment_name: 'Mail.eml', sent_by: 'u1' })
    expect(gespeichert.text_inhalt).toBe('Bitte Angebot')
    const patch = log.find((l) => l.startsWith('PATCH'))!; expect(patch).toContain('/me/messages/')
  })
  it('Ablegen: schon abgelegt → 409, nichts gespeichert', async () => {
    schonDa = true; const r = await post({ id: MID, project_id: PID }); expect(r.status).toBe(409); expect((await r.json()).code).toBe('SCHON_ABGELEGT'); expect(gespeichert).toBeNull()
  })
  it('Ablegen: ungültige Mail-ID oder Projekt wird abgelehnt, ohne Graph-Aufruf', async () => {
    expect((await post({ id: '../x', project_id: PID })).status).toBe(400)
    expect((await post({ id: MID, project_id: 'nope' })).status).toBe(400)
    expect(log.some((l) => l.includes('graph.microsoft.com'))).toBe(false)
  })
})
