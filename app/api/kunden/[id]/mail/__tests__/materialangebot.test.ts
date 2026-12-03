import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/auth', async () => {
  const { NextResponse } = await import('next/server')
  return {
    pruefeRolle: async () => ({ ok: true, userId: 'u1', role: 'admin' }),
    requireAuth: async () => ({ userId: 'u1' }),
    unauthorizedResponse: () => NextResponse.json({ success: false }, { status: 401 }),
    serverErrorResponse: () => NextResponse.json({ success: false, error: 'Serverfehler' }, { status: 500 }),
  }
})
vi.mock('@/lib/cad/projektnummer-sperre', () => ({
  sperreFuerExterneVerwendung: async () => 'ereignis-1',
  markiereVersandFehler: async () => true,
  pruefeProjektnummerImDokument: async () => undefined,
  FEHLVERSAND_NICHT_PROTOKOLLIERT: '',
  SperreFehler: class extends Error { status = 409 },
}))
const senden = vi.hoisted(() => vi.fn(async () => ({ data: { id: 'r1' }, error: null })))
vi.mock('resend', () => ({ Resend: class { emails = { send: senden } } }))
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://x'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'
process.env.RESEND_API_KEY = 're_test'

import { NextRequest } from 'next/server'
import { POST } from '../route'

const KUNDE = '55555555-5555-4555-8555-555555555555'
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
const post = (body: object) => POST(new NextRequest(`http://x/api/kunden/${KUNDE}/mail`, { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ id: KUNDE }) })
const basis = { to: 'kunde@example.de', subject: 'Angebot MV-2026-00001', text: 'Guten Tag', pdfBase64: Buffer.from('%PDF-test').toString('base64'), pdfName: 'Angebot_MV-2026-00001.pdf' }

describe('Mail an Kunden: Angebot zu einem Materialverkauf', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    senden.mockClear(); fetchMock.mockReset()
    fetchMock.mockImplementation(async (u: string) => (String(u).includes('/customers?') ? json([{ id: KUNDE, name: 'Muster' }]) : json({})))
    vi.stubGlobal('fetch', fetchMock)
  })

  it('PDF ohne Rechnungsnummer wird weiter abgelehnt, wenn es kein Materialangebot ist', async () => {
    const r = await post(basis)
    expect(r.status).toBe(400)
    expect(senden).not.toHaveBeenCalled()
  })

  it('Materialangebot: PDF wird angehängt und die Mail als freie Mail dieses Kunden protokolliert', async () => {
    const r = await post({ ...basis, materialAngebot: true })
    expect((await r.json()).success).toBe(true)
    const mail = (senden.mock.calls as unknown as [{ attachments: { filename: string }[] }][])[0][0]
    expect(mail.attachments[0].filename).toBe('Angebot_MV-2026-00001.pdf')
    const log = fetchMock.mock.calls.find(([u]) => String(u).includes('/email_log'))!
    expect(JSON.parse(String((log[1] as RequestInit).body))).toMatchObject({ customer_id: KUNDE, type: 'frei', invoice_number: null })
  })
})
