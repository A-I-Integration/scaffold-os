import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const KID = '44444444-4444-4444-8444-444444444444'
const P1 = '22222222-2222-4222-8222-222222222222'
const P2 = '55555555-5555-4555-8555-555555555555'
const E1 = '11111111-1111-4111-8111-111111111111'
const json = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => body, text: async () => JSON.stringify(body) })
let erlaubt = true

vi.mock('@/lib/auth', () => ({
  pruefeRolle: vi.fn(async () => erlaubt ? { ok: true, userId: 'u', role: 'admin' } : { ok: false, response: NextResponse.json({ success: false }, { status: 403 }) }),
  serverErrorResponse: () => NextResponse.json({ success: false }, { status: 500 }),
}))

const req = (id = KID) => new NextRequest(`http://x/api/kunden-deckungsbeitrag?customer_id=${id}`)

function mockFetch(opts: { saetze?: unknown; spalteFehlt?: boolean } = {}) {
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const s = String(u)
    if (s.includes('/projects?')) return json([{ id: P1, name: 'Haus A' }, { id: P2, name: 'Haus B' }])
    if (s.includes('/company_settings')) return opts.spalteFehlt ? json({ message: 'column does not exist' }, false) : json([{ kostensaetze: opts.saetze ?? null }])
    if (s.includes('/invoices?')) return json([
      { id: 'i1', project_id: P1, invoice_number: 'R1', invoice_type: 'standard', status: 'offen', invoice_date: '2026-11-01', net_amount: 5000, gross_amount: 5950 },
      { id: 'i2', project_id: P2, invoice_number: 'R2', invoice_type: 'standard', status: 'storniert', invoice_date: '2026-11-02', net_amount: 9999, gross_amount: 11000 },
    ])
    if (s.includes('/eingangsrechnungen')) return json([{ project_id: P1, art: 'material', netto: 400, brutto: 476, status: 'offen' }])
    if (s.includes('/time_entries')) return json(s.includes(`project_id=eq.${P1}`) ? [{ employee_id: E1, project_id: P1, work_date: '2026-11-02', hours: 10 }] : [])
    if (s.includes('/employees')) return json([{ id: E1, first_name: 'A.', last_name: 'Muster', hourly_rate: 30 }])
    return json([])
  }))
}

describe('GET /api/kunden-deckungsbeitrag', () => {
  beforeEach(() => { erlaubt = true; vi.resetModules() })

  it('summiert Baustellen, ignoriert stornierte Rechnungen, nutzt externe Rechnungen und Personal', async () => {
    mockFetch()
    const { GET } = await import('@/app/api/kunden-deckungsbeitrag/route')
    const j = await (await GET(req())).json()
    expect(j.success).toBe(true)
    expect(j.summe.erloes).toBe(5000)
    expect(j.summe.personalkosten).toBe(300)
    expect(j.summe.fremdkosten).toBe(400)
    expect(j.summe.db2).toBe(4300)
    expect(j.mitKostensaetzen).toBe(false)
    expect(j.baustellen).toHaveLength(2)
  })

  it('wendet gespeicherte Kostensätze an', async () => {
    mockFetch({ saetze: { fahrzeugProStunde: 10, gemeinkostenProzent: 10 } })
    const { GET } = await import('@/app/api/kunden-deckungsbeitrag/route')
    const j = await (await GET(req())).json()
    expect(j.mitKostensaetzen).toBe(true)
    expect(j.summe.fahrzeugkosten).toBe(100)
    expect(j.summe.gemeinkosten).toBe(30)
    expect(j.summe.db1).toBe(4300)
    expect(j.summe.db2).toBe(4170)
  })

  it('fehlende Spalte: keine Sätze, aber Ergebnis und Hinweis', async () => {
    mockFetch({ spalteFehlt: true })
    const { GET } = await import('@/app/api/kunden-deckungsbeitrag/route')
    const j = await (await GET(req())).json()
    expect(j.success).toBe(true)
    expect(j.spalteFehlt).toBe(true)
    expect(j.mitKostensaetzen).toBe(false)
  })

  it('lehnt ungültige ID und fehlende Rechte ab', async () => {
    mockFetch()
    const { GET } = await import('@/app/api/kunden-deckungsbeitrag/route')
    expect((await GET(req('abc'))).status).toBe(400)
    erlaubt = false
    expect((await GET(req())).status).toBe(403)
  })
})

describe('PUT /api/kostensaetze', () => {
  beforeEach(() => { erlaubt = true; vi.resetModules() })
  it('speichert normalisierte Werte und lehnt Unsinn ab', async () => {
    const f = vi.fn(async () => json([{ id: 'x' }]))
    vi.stubGlobal('fetch', f)
    const { PUT } = await import('@/app/api/kostensaetze/route')
    const mk = (b: unknown) => new NextRequest('http://x/api/kostensaetze', { method: 'PUT', body: JSON.stringify(b) })
    const ok = await (await PUT(mk({ lohnnebenProzent: '21,5', fahrzeugProStunde: '12', gemeinkostenProzent: '' }))).json()
    expect(ok.saetze).toEqual({ lohnnebenProzent: 21.5, fahrzeugProStunde: 12, gemeinkostenProzent: 0 })
    expect((await PUT(mk({ lohnnebenProzent: 'abc' }))).status).toBe(400)
    expect(f).toHaveBeenCalledTimes(1)
  })
})
