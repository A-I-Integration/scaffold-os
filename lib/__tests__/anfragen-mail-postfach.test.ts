import { describe, it, expect, beforeEach, vi } from 'vitest'

// Anfrage-Mails (Büro-Benachrichtigung, Eingangsbestätigung) laufen über den gemeinsamen Mailversand:
// auch ohne RESEND_API_KEY, wenn ein Postfach (z. B. Microsoft) verbunden ist.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
delete process.env.RESEND_API_KEY
const ctx = vi.hoisted(() => ({ moeglich: true, gesendet: [] as { subject: string; to: string[]; replyTo?: string }[], zweck: [] as unknown[] }))
vi.mock('@/lib/mail-versand', () => ({
  mailVersandMoeglich: async () => ctx.moeglich,
  mailClient: async (_k?: string, zweck?: unknown) => ({ emails: { send: async (n: { subject: string; to: string[]; replyTo?: string }) => { ctx.zweck.push(zweck); ctx.gesendet.push(n); return { data: {}, error: null } } } }),
}))

import { benachrichtige, sendeBestaetigung } from '@/lib/anfragen-server'

const anfrage = { id: 'a1', nummer: 'AF-2026-0003', absender_name: 'Max Muster', absender_firma: 'Muster GmbH', absender_email: 'max@muster.de', beschreibung: 'Fassade', benachrichtigung_versuche: 0 }
const patches: Record<string, unknown>[] = []

beforeEach(() => {
  ctx.moeglich = true; ctx.gesendet = []; ctx.zweck = []; patches.length = 0
  vi.stubGlobal('fetch', async (e: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(e)); const m = (init?.method ?? 'GET').toUpperCase()
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } })
    if (m === 'PATCH') { patches.push(JSON.parse(String(init?.body))); return json([]) }
    if (u.pathname.endsWith('/externe_anfragen')) return json([anfrage])
    if (u.pathname.endsWith('/profiles')) return json([{ email: 'chef@firma.de' }])
    if (u.pathname.endsWith('/company_settings')) return json([{ company_name: 'Gerüstbau Test', phone: '0123', email: 'buero@firma.de' }])
    return json([])
  })
})

describe('Anfrage-Mails über den gemeinsamen Mailversand', () => {
  it('Benachrichtigung geht ohne RESEND_API_KEY raus, wenn ein Postfach verbunden ist', async () => {
    const r = await benachrichtige('a1')
    expect(r.ok).toBe(true)
    expect(ctx.gesendet).toHaveLength(1)
    expect(ctx.gesendet[0].to).toEqual(['chef@firma.de'])
    expect(ctx.zweck).toEqual(['sonstiges'])
    expect(patches.some((p) => 'benachrichtigt_am' in p)).toBe(true)
  })
  it('Eingangsbestätigung geht an den Kunden, Antworten an die Firmen-Mail', async () => {
    const r = await sendeBestaetigung('a1', 'https://x.test/portal/t?nachreichen=a1.ABC')
    expect(r.ok).toBe(true)
    expect(ctx.gesendet[0].to).toEqual(['max@muster.de'])
    expect(ctx.gesendet[0].replyTo).toBe('buero@firma.de')
  })
  it('ohne jeden Versandweg: klare Meldung, nichts gesendet', async () => {
    ctx.moeglich = false
    const r = await benachrichtige('a1')
    expect(r.ok).toBe(false)
    expect(r.fehler).toMatch(/nicht eingerichtet/)
    expect(ctx.gesendet).toHaveLength(0)
  })
})
