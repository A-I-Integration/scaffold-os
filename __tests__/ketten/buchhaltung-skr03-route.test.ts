import { describe, it, expect, beforeEach, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
let rolle = 'admin'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }) }) }) }),
  }),
}))

let db: Tabellen
beforeEach(() => { rolle = 'admin'; db = { buchhaltung_konten: [{ nummer: '1200', name: 'Meine Bank', art: 'bestand' }] }; vi.stubGlobal('fetch', baueFakeRest(db)) })
const post = async (b: unknown) => (await import('@/app/api/buchhaltung/route')).POST(new NextRequest('http://x/api/buchhaltung', { method: 'POST', body: JSON.stringify(b) }))

describe('POST /api/buchhaltung skr03', () => {
  it('legt die gewählten Klassen an und lässt vorhandene Konten unverändert', async () => {
    const j = await (await post({ aktion: 'skr03', klassen: ['1'] })).json()
    expect(j.success).toBe(true)
    expect(j.schonVorhanden).toBe(1)
    expect(db.buchhaltung_konten.find((k) => k.nummer === '1200')!.name).toBe('Meine Bank')
    expect(db.buchhaltung_konten.length).toBe(1 + j.angelegt)
    expect(db.buchhaltung_konten.every((k) => String(k.nummer).startsWith('1'))).toBe(true)
  })
  it('lehnt leere oder unbekannte Klassen ab', async () => {
    expect((await post({ aktion: 'skr03', klassen: [] })).status).toBe(400)
    expect((await post({ aktion: 'skr03', klassen: ['5'] })).status).toBe(400)
  })
  it('Mitarbeiter dürfen nicht', async () => {
    rolle = 'mitarbeiter'
    expect((await post({ aktion: 'skr03', klassen: ['1'] })).status).toBe(403)
  })
})
