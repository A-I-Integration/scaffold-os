import { describe, it, expect, vi } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'
vi.mock('@/lib/auth', () => ({ pruefeRolle: async () => ({ ok: true, userId: 'u1', role: 'admin' }), serverErrorResponse: () => new Response('x', { status: 500 }) }))

// Auftragsbestätigung: „offen“ je Rechnung kommt aus der zentralen Forderungsberechnung (verrechnete Gutschriften mindern den Betrag).
const PID = '11111111-1111-4111-8111-111111111111'
const projekt = { id: PID, name: 'P', customer_id: null, data: { angebotsStatus: 'angenommen', auftragsbestaetigungNr: 'AB-2026-0001', kiResult: { suggestedPrice: 10000, totalCost: 8000, totalAreaM2: 1000, marginPercent: 25 }, preisModus: 'festpreis', festpreisProM2: '10' } }
const rechnungen = [
  { id: 'r1', invoice_number: 'RE-1', invoice_date: '2026-12-01', net_amount: 1000, tax_amount: 190, gross_amount: 1190, paid_amount: 0, status: 'offen', invoice_type: 'standard' },
  { id: 'g1', invoice_number: 'GS-1', invoice_date: '2026-12-05', net_amount: -200, tax_amount: -38, gross_amount: -238, paid_amount: 0, status: 'offen', invoice_type: 'gutschrift', reference_invoice_number: 'RE-1' },
]

describe('Auftragsbestätigung: offener Betrag je Rechnung', () => {
  it('verrechnete Gutschrift mindert „offen“ (1.190 − 238 = 952)', async () => {
    vi.stubGlobal('fetch', async (u: RequestInfo | URL) => {
      const s = String(u)
      const antwort = s.includes('/projects?') ? [projekt] : s.includes('/invoices?') ? rechnungen : []
      return new Response(JSON.stringify(antwort), { status: 200 })
    })
    const { GET } = await import('@/app/api/auftragsbestaetigung/[projectId]/route')
    const res = await GET({} as unknown as import('next/server').NextRequest, { params: Promise.resolve({ projectId: PID }) })
    const j = await res.json()
    expect(j.success, JSON.stringify(j)).toBe(true)
    expect(j.daten.rechnungen).toHaveLength(1)
    expect(j.daten.rechnungen[0]).toMatchObject({ nummer: 'RE-1', brutto: 1190, bezahlt: 0, offen: 952 })
  })
})
