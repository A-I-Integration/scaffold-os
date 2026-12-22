import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'fs'
import { NextRequest, NextResponse } from 'next/server'
import { mieteZuZeile, standText } from '../material-angebote'

const ID = '22222222-2222-4222-8222-222222222222'
let erlaubt = true
vi.mock('@/lib/auth', () => ({
  pruefeRolle: vi.fn(async () => erlaubt ? { ok: true, userId: 'u', role: 'admin' } : { ok: false, response: NextResponse.json({ success: false }, { status: 403 }) }),
  serverErrorResponse: () => NextResponse.json({ success: false }, { status: 500 }),
}))
const json = (body: unknown, ok = true) => ({ ok, json: async () => body, text: async () => JSON.stringify(body) })
const mk = (b: unknown) => new NextRequest('http://x/api/material-angebote', { method: 'POST', body: JSON.stringify(b) })

describe('Mietangebot: Stand in der Liste', () => {
  it('liest die Entscheidung des Kunden', () => {
    const z = mieteZuZeile({ id: ID, nummer: 'M1', created_at: '2026-12-01T10:00:00Z', angeboten_am: '2026-12-02T10:00:00Z', angebot_entscheidung: 'angenommen' })
    expect(z.entscheidung).toBe('angenommen')
    expect(standText(z)).toBe('Angenommen')
    expect(standText(mieteZuZeile({ id: ID, angebot_entscheidung: 'abgelehnt' }))).toBe('Abgelehnt')
    expect(standText(mieteZuZeile({ id: ID, angeboten_am: '2026-12-02' }))).toBe('Versendet')
    expect(mieteZuZeile({ id: ID, angebot_entscheidung: 'unsinn' }).entscheidung).toBeNull()
  })
})

describe('POST /api/material-angebote (Entscheidung Miete)', () => {
  beforeEach(() => { erlaubt = true; vi.resetModules() })

  it('trägt angenommen ein und setzt zurück', async () => {
    const f = vi.fn(async () => json([{ id: ID }]))
    vi.stubGlobal('fetch', f)
    const { POST } = await import('@/app/api/material-angebote/route')
    const a = await (await POST(mk({ art: 'miete', id: ID, aktion: 'angenommen' }))).json()
    expect(a).toMatchObject({ success: true, entscheidung: 'angenommen' })
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body)
    expect(body.angebot_entscheidung).toBe('angenommen')
    expect(body.angebot_entschieden_am).toBeTruthy()
    const o = await (await POST(mk({ art: 'miete', id: ID, aktion: 'offen' }))).json()
    expect(o.entscheidung).toBeNull()
    expect(JSON.parse((f.mock.calls[1] as unknown as [string, { body: string }])[1].body)).toEqual({ angebot_entscheidung: null, angebot_entschieden_am: null })
  })

  it('lehnt Verkauf, ungültige ID und fehlende Rechte ab', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json([{ id: ID }])))
    const { POST } = await import('@/app/api/material-angebote/route')
    expect((await POST(mk({ art: 'verkauf', id: ID, aktion: 'angenommen' }))).status).toBe(400)
    expect((await POST(mk({ art: 'miete', id: 'x', aktion: 'abgelehnt' }))).status).toBe(400)
    erlaubt = false
    expect((await POST(mk({ art: 'miete', id: ID, aktion: 'abgelehnt' }))).status).toBe(403)
  })

  it('meldet abgerechnete/fehlende Vermietung (409) und fehlende Spalte (503)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json([])))
    const { POST } = await import('@/app/api/material-angebote/route')
    expect((await POST(mk({ art: 'miete', id: ID, aktion: 'angenommen' }))).status).toBe(409)
    vi.resetModules()
    vi.stubGlobal('fetch', vi.fn(async () => json({ message: 'column angebot_entscheidung does not exist' }, false)))
    const m2 = await import('@/app/api/material-angebote/route')
    expect((await m2.POST(mk({ art: 'miete', id: ID, aktion: 'angenommen' }))).status).toBe(503)
  })

  it('GET fällt ohne neue Spalte auf die Liste ohne Entscheidung zurück', async () => {
    const f = vi.fn(async (u: string) => {
      const s = String(u)
      if (s.includes('angebot_entscheidung')) return json({ message: 'column angebot_entscheidung does not exist' }, false)
      if (s.includes('material_rentals')) return json([{ id: ID, nummer: 'M1', customer_name: 'K', netto_vorschau: 100, angeboten_am: '2026-12-02T10:00:00Z', created_at: '2026-12-01T10:00:00Z' }])
      return json([])
    })
    vi.stubGlobal('fetch', f)
    const { GET } = await import('@/app/api/material-angebote/route')
    const j = await (await GET()).json()
    expect(j.angebote).toHaveLength(1)
    expect(j.angebote[0].versendetAm).toBeTruthy()
    expect(j.angebote[0].entscheidung).toBeNull()
  })
})

describe('Einbindung', () => {
  it('Knöpfe in der Vermietung und SQL vorhanden', () => {
    const t = readFileSync('components/kunden/MaterialvermietungTab.tsx', 'utf8')
    for (const id of ['vermietung-angebotsstand', 'vermietung-angenommen', 'vermietung-abgelehnt', 'vermietung-entscheidung-offen']) expect(t).toContain(`data-testid="${id}"`)
    expect(readFileSync('supabase/phase-238-vermietung-angebotsstand.sql', 'utf8')).toContain('angebot_entscheidung')
  })
})
