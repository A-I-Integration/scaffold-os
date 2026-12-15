import { describe, it, expect, beforeEach, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'admin' } }) }) }) }),
  }),
}))
vi.mock('@/lib/rate-limit', () => ({ oeffentlichRateLimitPruefen: () => ({ ok: true }), kiRateLimitPruefen: async () => ({ ok: true }) }))

const KUNDE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
let db: Tabellen
let ohneSpalten = false
beforeEach(() => {
  ohneSpalten = false
  db = {
    customers: [{ id: KUNDE, name: 'Bau AG', contact_person: 'Zentrale', email: 'info@bau.de', phone: '0211 1' }],
    anfrage_zugaenge: [], company_settings: [], profiles: [{ id: 'u1', role: 'admin', full_name: 'Chefin' }],
  }
  const rest = baueFakeRest(db)
  vi.stubGlobal('fetch', async (e: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(e)); const m = (init?.method ?? 'GET').toUpperCase()
    const betrifft = u.pathname.includes('anfrage_zugaenge') && (u.search.includes('ansprechpartner') || String(init?.body ?? '').includes('ansprechpartner'))
    if (ohneSpalten && betrifft) return new Response('column anfrage_zugaenge.ansprechpartner does not exist', { status: 400 })
    if (m === 'POST' && u.pathname.endsWith('/anfrage_zugaenge')) return rest(e, { ...init, body: JSON.stringify({ id: crypto.randomUUID(), ...JSON.parse(String(init?.body ?? '{}')) }) })
    return rest(e, init)
  })
})
const post = async (b: unknown) => (await import('@/app/api/anfragen/route')).POST(new Request('http://x/api', { method: 'POST', body: JSON.stringify(b) }) as never)
const portal = async (token: string) => (await import('@/app/api/public/anfrage/route')).GET(new NextRequest(`http://x/api?token=${token}`))

describe('Portal-Link mit eigenem Ansprechpartner (Routen)', () => {
  it('legt zwei Links für dieselbe Firma an, jeder mit eigener Vorbelegung; ohne Ansprechpartner bleibt es bei den Kundendaten', async () => {
    const a = await (await post({ aktion: 'zugang', customer_id: KUNDE, bezeichnung: 'Bauleiter Anna', ansprechpartner: 'Anna Bauleiter', ansprechpartner_email: 'anna@bau.de', ansprechpartner_telefon: '0171 1' })).json()
    const d = await (await post({ aktion: 'zugang', customer_id: KUNDE, bezeichnung: 'Bauleiter Dominik', ansprechpartner: 'Dominik Bauleiter', ansprechpartner_email: 'dominik@bau.de' })).json()
    const f = await (await post({ aktion: 'zugang', customer_id: KUNDE, bezeichnung: 'Firma' })).json()
    expect(a.success && d.success && f.success).toBe(true)
    expect((await (await portal(a.zugang.token)).json()).kunde).toEqual({ name: 'Bau AG', ansprechpartner: 'Anna Bauleiter', email: 'anna@bau.de', telefon: '0171 1' })
    expect((await (await portal(d.zugang.token)).json()).kunde).toEqual({ name: 'Bau AG', ansprechpartner: 'Dominik Bauleiter', email: 'dominik@bau.de', telefon: null })
    expect((await (await portal(f.zugang.token)).json()).kunde).toEqual({ name: 'Bau AG', ansprechpartner: 'Zentrale', email: 'info@bau.de', telefon: '0211 1' })
  })
  it('die Linkliste zeigt den Ansprechpartner', async () => {
    await post({ aktion: 'zugang', customer_id: KUNDE, ansprechpartner: 'Anna Bauleiter', ansprechpartner_email: 'anna@bau.de' })
    const { GET } = await import('@/app/api/anfragen/route')
    const j = await (await GET(new NextRequest('http://x/api?zugaenge=1'))).json()
    expect(j.zugaenge[0]).toMatchObject({ kunde: 'Bau AG', ansprechpartner: 'Anna Bauleiter', ansprechpartner_email: 'anna@bau.de' })
  })
  it('ungültige E-Mail oder E-Mail ohne Namen werden abgelehnt, es entsteht kein Link', async () => {
    expect((await post({ aktion: 'zugang', customer_id: KUNDE, ansprechpartner: 'A', ansprechpartner_email: 'kaputt' })).status).toBe(400)
    expect((await post({ aktion: 'zugang', customer_id: KUNDE, ansprechpartner_email: 'a@bau.de' })).status).toBe(400)
    expect(db.anfrage_zugaenge).toHaveLength(0)
  })
  it('Datenbank ohne SQL phase-208: Link ohne Ansprechpartner geht weiter, mit Ansprechpartner kommt eine klare Meldung; Portal und Liste laufen', async () => {
    ohneSpalten = true
    const ohne = await (await post({ aktion: 'zugang', customer_id: KUNDE, bezeichnung: 'Firma' })).json()
    expect(ohne.success).toBe(true)
    const mit = await post({ aktion: 'zugang', customer_id: KUNDE, ansprechpartner: 'Anna' })
    expect(mit.status).toBe(409); expect((await mit.json()).error).toContain('phase-208')
    expect((await (await portal(ohne.zugang.token)).json()).kunde).toMatchObject({ ansprechpartner: 'Zentrale', email: 'info@bau.de' })
    const { GET } = await import('@/app/api/anfragen/route')
    expect((await (await GET(new NextRequest('http://x/api?zugaenge=1'))).json()).zugaenge).toHaveLength(1)
  })
})
