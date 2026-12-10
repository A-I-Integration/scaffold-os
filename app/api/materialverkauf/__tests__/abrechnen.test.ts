import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/auth', async () => {
  const { NextResponse } = await import('next/server')
  return {
    pruefeRolle: async () => ({ ok: true, userId: 'u1', role: 'admin' }),
    serverErrorResponse: () => NextResponse.json({ success: false, error: 'Serverfehler' }, { status: 500 }),
  }
})
const rechnung = vi.hoisted(() => ({ antwort: { status: 200, body: {} as unknown } }))
vi.mock('@/app/api/invoices/route', async () => {
  const { NextResponse } = await import('next/server')
  return { POST: async () => NextResponse.json(rechnung.antwort.body, { status: rechnung.antwort.status }) }
})
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://x'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'

import { NextRequest } from 'next/server'
import { GET, POST } from '../route'

const A = '11111111-1111-4111-8111-111111111111'
const L = '33333333-3333-4333-8333-333333333333'
const ID = '44444444-4444-4444-8444-444444444444'
const verkauf = {
  id: ID, nummer: 'MV-2026-00001', status: 'entwurf', customer_id: null, customer_name: 'Müller Bau GmbH', customer_address: 'Weg 1', ansprechpartner: null, verkaufsdatum: '2026-12-03',
  lagerort_id: L, uebergabe: 'abholung', zahlungsziel_tage: 14, bemerkung: null, tax_rate: 19, netto: 360, ust: 68.4, brutto: 428.4,
  positions: [{ inventory_id: A, sku: 'R3', bezeichnung: 'Gerüstrohr 3,00 m', einheit: 'Stk.', menge: 20, einzelpreis: 18 }], invoice_id: null, invoice_number: null, beleg_id: null,
}
const abrechnen = () => POST(new NextRequest('http://x/api/materialverkauf', { method: 'POST', body: JSON.stringify({ aktion: 'abrechnen', id: ID }) }))
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })

describe('Materialverkauf abrechnen', () => {
  const fetchMock = vi.fn()
  let sperreFrei: boolean
  const aufrufe = () => fetchMock.mock.calls.map(([u, i]) => `${(i as RequestInit | undefined)?.method ?? 'GET'} ${String(u).replace('http://x/rest/v1/', '')}`)

  beforeEach(() => {
    fetchMock.mockReset(); sperreFrei = true
    rechnung.antwort = { status: 200, body: { success: true, invoice: { id: 'inv-1', invoice_number: 'RE-2026-0100', gross_amount: 428.4 } } }
    fetchMock.mockImplementation(async (u: string, init?: RequestInit) => {
      const url = String(u), m = init?.method ?? 'GET'
      if (m === 'GET' && url.includes('material_sales')) return json([verkauf])
      if (m === 'PATCH' && url.includes('material_sales')) {
        const w = JSON.parse(String(init!.body))
        if (url.includes('status=eq.entwurf') && w.status === 'abrechnung') { if (!sperreFrei) return json([]); sperreFrei = false; return json([{ ...verkauf, status: 'abrechnung' }]) }
        return json([{ ...verkauf, ...w }])
      }
      if (url.includes('/rpc/buche_lager')) return json('beleg-1')
      if (url.includes('/rpc/storniere_lager')) return json('storno-1')
      return json({})
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  it('bucht erst das Lager aus, legt dann die Rechnung an und schließt den Verkauf ab', async () => {
    const r = await abrechnen()
    const j = await r.json()
    expect(j.success).toBe(true)
    const a = aufrufe()
    expect(a.findIndex((x) => x.includes('rpc/buche_lager'))).toBeGreaterThan(a.findIndex((x) => x.startsWith('PATCH') ))
    expect(a.some((x) => x.includes('storniere_lager'))).toBe(false)
    const bu = fetchMock.mock.calls.find(([u]) => String(u).includes('buche_lager'))!
    const args = JSON.parse(String((bu[1] as RequestInit).body))
    expect(args.p_bewegungsart).toBe('MV')
    expect(args.p_positionen).toEqual([{ inventory_id: A, menge: 20, von_lagerort: L, von_zustand: 'frei' }])
    expect(args.p_referenz_typ).toBe('materialverkauf'); expect(args.p_referenz_id).toBe(ID)
    const letzter = JSON.parse(String((fetchMock.mock.calls.filter(([u, i]) => (i as RequestInit | undefined)?.method === 'PATCH' && String(u).includes('material_sales')).at(-1)![1] as RequestInit).body))
    expect(letzter).toMatchObject({ status: 'abgerechnet', invoice_id: 'inv-1', invoice_number: 'RE-2026-0100', beleg_id: 'beleg-1' })
  })

  it('ein Baukunde wird nach dem Abrechnen zu „Beides“ (nur wenn der Verkauf einen Kunden hat)', async () => {
    const mitKunde = { ...verkauf, customer_id: '55555555-5555-4555-8555-555555555555' }
    fetchMock.mockImplementation(async (u: string, init?: RequestInit) => {
      const url = String(u), m = init?.method ?? 'GET'
      if (m === 'GET' && url.includes('material_sales')) return json([mitKunde])
      if (m === 'PATCH' && url.includes('material_sales')) {
        const w = JSON.parse(String(init!.body))
        if (url.includes('status=eq.entwurf') && w.status === 'abrechnung') return json([{ ...mitKunde, status: 'abrechnung' }])
        return json([{ ...mitKunde, ...w }])
      }
      if (url.includes('/rpc/buche_lager')) return json('beleg-1')
      return json({})
    })
    const r = await abrechnen()
    expect((await r.json()).success).toBe(true)
    const upgrade = fetchMock.mock.calls.find(([u, i]) => String(u).includes('/customers?id=eq.55555555') && (i as RequestInit).method === 'PATCH')
    expect(String(upgrade![0])).toContain('kundenart=eq.bau')
    expect(JSON.parse(String((upgrade![1] as RequestInit).body))).toEqual({ kundenart: 'beides' })
  })

  it('Verkäufe lassen sich nach Kunde filtern; eine ungültige Kunden-ID wird abgelehnt', async () => {
    fetchMock.mockImplementation(async () => json([verkauf]))
    const ok = await GET(new NextRequest('http://x/api/materialverkauf?kunde=55555555-5555-4555-8555-555555555555'))
    expect((await ok.json()).success).toBe(true)
    expect(String(fetchMock.mock.calls[0][0])).toContain('customer_id=eq.55555555-5555-4555-8555-555555555555')
    const schlecht = await GET(new NextRequest('http://x/api/materialverkauf?kunde=abc'))
    expect(schlecht.status).toBe(400)
  })

  it('reicht der Bestand nicht: keine Rechnung, Verkauf bleibt Entwurf, Fehlertext kommt durch', async () => {
    fetchMock.mockImplementation(async (u: string, init?: RequestInit) => {
      const url = String(u), m = init?.method ?? 'GET'
      if (m === 'GET') return json([verkauf])
      if (m === 'PATCH') return json([{ ...verkauf, ...JSON.parse(String(init!.body)) }])
      if (url.includes('/rpc/buche_lager')) return json({ message: 'Nicht genug Bestand: Artikel R3, Lagerort HAUPTLAGER, Zustand frei: vorhanden 5, benötigt 20.' }, 400)
      return json({})
    })
    const r = await abrechnen()
    expect(r.status).toBe(422)
    expect((await r.json()).error).toContain('Nicht genug Bestand')
    const patches = fetchMock.mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === 'PATCH').map(([, i]) => JSON.parse(String((i as RequestInit).body)).status)
    expect(patches).toEqual(['abrechnung', 'entwurf'])
  })

  it('scheitert die Rechnung: Ausbuchung wird per Storno-Beleg zurückgenommen, Verkauf wieder Entwurf', async () => {
    rechnung.antwort = { status: 409, body: { success: false, error: 'Kundenname erforderlich.' } }
    const r = await abrechnen()
    const j = await r.json()
    expect(j.success).toBe(false)
    expect(j.error).toContain('Kundenname erforderlich')
    expect(j.error).toContain('zurückgenommen')
    expect(aufrufe().some((x) => x.includes('rpc/storniere_lager'))).toBe(true)
    const st = fetchMock.mock.calls.find(([u]) => String(u).includes('storniere_lager'))!
    expect(JSON.parse(String((st[1] as RequestInit).body)).p_beleg).toBe('beleg-1')
    const patches = fetchMock.mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === 'PATCH').map(([, i]) => JSON.parse(String((i as RequestInit).body)).status)
    expect(patches.at(-1)).toBe('entwurf')
  })

  it('Doppelklick: der zweite Aufruf bucht nichts', async () => {
    const [a, b] = await Promise.all([abrechnen(), abrechnen()])
    const stati = [a.status, b.status].sort()
    expect(stati).toEqual([200, 409])
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('rpc/buche_lager'))).toHaveLength(1)
  })

  it('bereits abgerechnet oder ohne Lagerort: wird abgelehnt, nichts gebucht', async () => {
    fetchMock.mockImplementation(async () => json([{ ...verkauf, status: 'abgerechnet', invoice_number: 'RE-1' }]))
    expect((await abrechnen()).status).toBe(409)
    fetchMock.mockImplementation(async () => json([{ ...verkauf, lagerort_id: null }]))
    const r = await abrechnen()
    expect(r.status).toBe(400)
    expect(aufrufe().some((x) => x.includes('rpc/'))).toBe(false)
  })

  describe('Material ohne Lager (direkt vom Hersteller)', () => {
    const ohne = { inventory_id: '', ohne_lager: true, sku: '1043005', bezeichnung: 'Stehleiter', einheit: 'Stk.', menge: 1, einzelpreis: 218.86, listenpreis: 273.58, nachlass: 20, ek_betrag: 150.47 }
    const setze = (v: object) => fetchMock.mockImplementation(async (u: string, init?: RequestInit) => {
      const url = String(u), m = init?.method ?? 'GET'
      if (m === 'GET' && url.includes('material_sales')) return json([v])
      if (m === 'PATCH' && url.includes('material_sales')) {
        const w = JSON.parse(String(init!.body))
        if (url.includes('status=eq.entwurf') && w.status === 'abrechnung') return json([{ ...v, status: 'abrechnung' }])
        return json([{ ...v, ...w }])
      }
      return json({})
    })

    it('nur Positionen ohne Lager: kein Lagerort nötig, keine Lagerbuchung, Rechnung wird angelegt', async () => {
      rechnung.antwort = { status: 200, body: { success: true, invoice: { id: 'inv-2', invoice_number: 'RE-2026-0101', gross_amount: 260.44 } } }
      setze({ ...verkauf, lagerort_id: null, positions: [ohne], netto: 218.86, ust: 41.58, brutto: 260.44 })
      const j = await (await abrechnen()).json()
      expect(j.success).toBe(true)
      expect(aufrufe().some((x) => x.includes('rpc/'))).toBe(false)
      const letzter = JSON.parse(String((fetchMock.mock.calls.filter(([u, i]) => (i as RequestInit | undefined)?.method === 'PATCH' && String(u).includes('material_sales')).at(-1)![1] as RequestInit).body))
      expect(letzter).toMatchObject({ status: 'abgerechnet', invoice_number: 'RE-2026-0101', beleg_id: null })
    })

    it('gemischt: nur die Lagerposition wird gebucht', async () => {
      setze({ ...verkauf, positions: [verkauf.positions[0], ohne], netto: 578.86, ust: 109.98, brutto: 688.84 })
      rechnung.antwort = { status: 200, body: { success: true, invoice: { id: 'inv-3', invoice_number: 'RE-2026-0102', gross_amount: 688.84 } } }
      fetchMock.mockImplementation(async (u: string, init?: RequestInit) => {
        const url = String(u), m = init?.method ?? 'GET'
        const v = { ...verkauf, positions: [verkauf.positions[0], ohne], netto: 578.86, ust: 109.98, brutto: 688.84 }
        if (m === 'GET' && url.includes('material_sales')) return json([v])
        if (m === 'PATCH' && url.includes('material_sales')) { const w = JSON.parse(String(init!.body)); return json([{ ...v, ...w }]) }
        if (url.includes('/rpc/buche_lager')) return json('beleg-9')
        return json({})
      })
      expect((await (await abrechnen()).json()).success).toBe(true)
      const bu = fetchMock.mock.calls.find(([u]) => String(u).includes('buche_lager'))!
      expect(JSON.parse(String((bu[1] as RequestInit).body)).p_positionen).toEqual([{ inventory_id: A, menge: 20, von_lagerort: L, von_zustand: 'frei' }])
    })

    it('Rechnung scheitert bei reinem Herstellermaterial: nichts zu stornieren, Entwurf wird freigegeben', async () => {
      rechnung.antwort = { status: 400, body: { success: false, error: 'Kundenname erforderlich' } }
      setze({ ...verkauf, lagerort_id: null, positions: [ohne], netto: 218.86, ust: 41.58, brutto: 260.44 })
      const r = await abrechnen()
      expect(r.status).toBe(400)
      expect(aufrufe().some((x) => x.includes('rpc/'))).toBe(false)
      expect((await r.json()).error).toContain('nichts aus dem Lager gebucht')
    })
  })
})
