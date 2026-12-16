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
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ storage: { from: () => ({
    createSignedUrls: async (pfade: string[]) => ({ data: pfade.map((p) => ({ path: p, signedUrl: `http://signed/${p}` })), error: null }),
    createSignedUploadUrl: async (p: string) => ({ data: { path: p, token: 'tok' }, error: null }),
  }) } }),
}))

const K1 = '11111111-1111-4111-8111-111111111111'
const K2 = '22222222-2222-4222-8222-222222222222'
const P1 = '33333333-3333-4333-8333-333333333333'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = { kunden_unterlagen: [], projects: [{ id: P1, customer_id: K1 }] }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const route = () => import('@/app/api/kunden-unterlagen/route')
const post = async (b: unknown) => (await route()).POST(new NextRequest('http://x/api/kunden-unterlagen', { method: 'POST', body: JSON.stringify(b) }))
const get = async (q: string) => (await route()).GET(new NextRequest(`http://x/api/kunden-unterlagen?${q}`))
const eintragen = (kunde: string, freigabe: boolean, name: string) =>
  post({ aktion: 'eintragen', customer_id: kunde, path: `unterlagen/${kunde}/abc${name.length}.pdf`, file_name: name, size: 1000, bezeichnung: name, fuer_mitarbeiter: freigabe })

describe('Route Unterlagen je Kunde', () => {
  it('erstellt einen Upload-Link im Ordner des Kunden', async () => {
    const j = await (await post({ aktion: 'upload-url', customer_id: K1, file_name: 'ANV.pdf', size: 5000 })).json()
    expect(j.path.startsWith(`unterlagen/${K1}/`)).toBe(true)
    expect(j.token).toBe('tok')
  })
  it('lehnt falsches Format und fremden Pfad ab', async () => {
    expect((await post({ aktion: 'upload-url', customer_id: K1, file_name: 'x.exe', size: 5 })).status).toBe(400)
    const r = await post({ aktion: 'eintragen', customer_id: K1, path: `unterlagen/${K2}/abc.pdf`, file_name: 'a.pdf', size: 5 })
    expect(r.status).toBe(400)
  })
  it('neue Unterlagen sind standardmäßig nicht für Mitarbeiter freigegeben', async () => {
    expect((await post({ aktion: 'eintragen', customer_id: K1, path: `unterlagen/${K1}/abc.pdf`, file_name: 'a.pdf', size: 5 })).status).toBe(200)
    expect(db.kunden_unterlagen[0].fuer_mitarbeiter).toBe(false)
  })
  it('Büro sieht alle Unterlagen des Kunden, Mitarbeiter über die Baustelle nur freigegebene', async () => {
    await eintragen(K1, true, 'frei.pdf'); await eintragen(K1, false, 'intern.pdf'); await eintragen(K2, true, 'anderer.pdf')
    expect((await (await get(`customer_id=${K1}`)).json()).unterlagen).toHaveLength(2)
    rolle = 'mitarbeiter'
    const j = await (await get(`project_id=${P1}`)).json()
    expect(j.unterlagen.map((u: { file_name: string }) => u.file_name)).toEqual(['frei.pdf'])
    expect(j.unterlagen[0].url).toContain('http://signed/')
    expect(j.unterlagen[0].storage_path).toBeUndefined()
  })
  it('Mitarbeiter dürfen weder die Kundenliste lesen noch Dateien ändern', async () => {
    rolle = 'mitarbeiter'
    expect((await get(`customer_id=${K1}`)).status).toBe(403)
    expect((await eintragen(K1, true, 'a.pdf')).status).toBe(403)
  })
  it('Freigabe lässt sich per PATCH umstellen', async () => {
    await eintragen(K1, false, 'a.pdf')
    const id = '44444444-4444-4444-8444-444444444444'; db.kunden_unterlagen[0].id = id
    const r = await (await route()).PATCH(new NextRequest('http://x/api/kunden-unterlagen', { method: 'PATCH', body: JSON.stringify({ id, fuer_mitarbeiter: true }) }))
    expect(r.status).toBe(200)
    expect(db.kunden_unterlagen[0].fuer_mitarbeiter).toBe(true)
  })
})
