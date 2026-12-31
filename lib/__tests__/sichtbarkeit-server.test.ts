import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'

let rolle = 'disponent'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }) }) }) }),
  }),
}))
vi.mock('@/lib/auth', () => ({
  pruefeRolle: vi.fn(async () => ({ ok: true, userId: 'u', role: rolle })),
  serverErrorResponse: () => NextResponse.json({ success: false }, { status: 500 }),
}))

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) })
function dbMit(sichtbarkeit: unknown, lesefehler = false) {
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const s = String(u)
    if (s.includes('select=sichtbarkeit')) return lesefehler ? { ok: false, status: 500, text: async () => 'kaputt', json: async () => ({}) } : ok([{ sichtbarkeit }])
    if (s.includes('select=kostensaetze')) return ok([{ kostensaetze: { lohnnebenProzent: 20, fahrzeugProStunde: 10, gemeinkostenProzent: 5 } }])
    return ok([])
  }))
}

beforeEach(async () => {
  vi.resetModules()
  const m = await import('../sichtbarkeit-server')
  m.sichtbarkeitCacheLeeren()
  rolle = 'disponent'
})

describe('sperreFuerBereich', () => {
  it('liefert 403 mit Hinweis, wenn der Bereich für die Rolle ausgeblendet ist', async () => {
    dbMit({ loehne_kosten: ['disponent'] })
    const { sperreFuerBereich } = await import('../sichtbarkeit-server')
    const r = await sperreFuerBereich('loehne_kosten', 'disponent')
    expect(r?.status).toBe(403)
    expect(await r!.json()).toMatchObject({ success: false, ausgeblendet: true })
  })
  it('lässt durch, wenn nichts eingestellt ist, für andere Bereiche und für den Administrator', async () => {
    dbMit(null)
    const { sperreFuerBereich } = await import('../sichtbarkeit-server')
    expect(await sperreFuerBereich('loehne_kosten', 'disponent')).toBeNull()
    dbMit({ loehne_kosten: ['disponent'] })
    const m = await import('../sichtbarkeit-server'); m.sichtbarkeitCacheLeeren()
    expect(await m.sperreFuerBereich('preise_margen', 'disponent')).toBeNull()
    expect(await m.sperreFuerBereich('loehne_kosten', 'admin')).toBeNull()
  })
  it('Lesefehler ohne bekannten Wert: für einstellbare Rollen gesperrt, Admin nie', async () => {
    dbMit(null, true)
    const { sperreFuerBereich } = await import('../sichtbarkeit-server')
    expect((await sperreFuerBereich('loehne_kosten', 'disponent'))?.status).toBe(403)
    expect(await sperreFuerBereich('loehne_kosten', 'admin')).toBeNull()
  })
})

describe('API /api/kostensaetze GET mit Sichtbarkeit', () => {
  it('Disposition sieht die Kostensätze, solange der Bereich nicht ausgeblendet ist', async () => {
    dbMit({ loehne_kosten: [] })
    const { GET } = await import('@/app/api/kostensaetze/route')
    const res = await GET()
    expect(res.status).toBe(200)
    expect((await res.json()).saetze.fahrzeugProStunde).toBe(10)
  })
  it('Disposition bekommt 403, wenn der Betrieb Löhne und Kosten ausgeblendet hat', async () => {
    dbMit({ loehne_kosten: ['disponent'] })
    const { GET } = await import('@/app/api/kostensaetze/route')
    const res = await GET()
    expect(res.status).toBe(403)
    expect(JSON.stringify(await res.json())).not.toContain('fahrzeugProStunde')
  })
  it('Admin ist nie betroffen', async () => {
    rolle = 'admin'
    dbMit({ loehne_kosten: ['disponent'] })
    const { GET } = await import('@/app/api/kostensaetze/route')
    expect((await GET()).status).toBe(200)
  })
})

describe('API /api/kunden-kontakte mit ausgeblendeten Kundendaten', () => {
  const KONTAKT = { id: 'c1', customer_id: 'k1', name: 'Eva Test', bezeichnung: 'Büro', email: 'eva@test.de', phone: '0123', mobil: '0171', is_primary: true }
  function db(sicht: unknown) {
    const aufrufe: { url: string; method: string; body?: string }[] = []
    vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
      const s = String(u); const method = init?.method || 'GET'
      aufrufe.push({ url: s, method, body: init?.body as string | undefined })
      if (s.includes('select=sichtbarkeit')) return ok([{ sichtbarkeit: sicht }])
      if (s.includes('/customer_contacts') && method === 'GET') return ok([KONTAKT])
      if (s.includes('/customer_contacts')) return ok([{ ...KONTAKT, name: 'Neu' }])
      return ok([])
    }))
    return aufrufe
  }
  const get = () => new Request('http://x/api/kunden-kontakte?customer_id=11111111-1111-4111-8111-111111111111') as never

  it('Disposition sieht Telefon, Mobil und E-Mail ohne Einstellung', async () => {
    db(null)
    const { GET } = await import('@/app/api/kunden-kontakte/route')
    const j = await (await GET(get())).json()
    expect(j.contacts[0]).toMatchObject({ email: 'eva@test.de', phone: '0123', mobil: '0171' })
  })
  it('mit Einstellung fehlen die drei Felder, Name und Funktion bleiben', async () => {
    db({ kundendaten: ['disponent'] })
    const { GET } = await import('@/app/api/kunden-kontakte/route')
    const j = await (await GET(get())).json()
    expect(j.contacts[0]).toMatchObject({ name: 'Eva Test', bezeichnung: 'Büro' })
    expect(JSON.stringify(j)).not.toMatch(/eva@test\.de|0123|0171/)
  })
  it('mit Einstellung wird beim Anlegen nichts in die ausgeblendeten Felder geschrieben', async () => {
    const aufrufe = db({ kundendaten: ['disponent'] })
    const { POST } = await import('@/app/api/kunden-kontakte/route')
    await POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ customer_id: 'k1', name: 'Neu', email: 'x@y.de', phone: '9', mobil: '8' }) }) as never)
    const schreib = aufrufe.find((a) => a.method === 'POST')!
    const b = JSON.parse(schreib.body!)
    expect(b.email).toBeNull(); expect(b.phone).toBeNull(); expect(b).not.toHaveProperty('mobil')
  })
  it('mit Einstellung ändert PATCH ausgeblendete Felder nicht', async () => {
    const aufrufe = db({ kundendaten: ['disponent'] })
    const { PATCH } = await import('@/app/api/kunden-kontakte/route')
    await PATCH(new Request('http://x', { method: 'PATCH', body: JSON.stringify({ id: '11111111-1111-4111-8111-111111111111', email: 'x@y.de', phone: '9', bezeichnung: 'Chef' }) }) as never)
    const schreib = aufrufe.find((a) => a.method === 'PATCH')!
    expect(JSON.parse(schreib.body!)).toEqual({ bezeichnung: 'Chef' })
  })
})
