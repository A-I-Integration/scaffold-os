import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const rolle = vi.fn()
vi.mock('@/lib/auth', () => ({ pruefeRolle: () => rolle(), serverErrorResponse: () => new Response('{}', { status: 500 }) }))
vi.mock('@/lib/ki-schalter', () => ({ kiGuard: async () => null }))
vi.mock('@/lib/rate-limit', () => ({ kiRateLimitPruefen: async () => ({ ok: true }) }))
vi.mock('@/lib/telefon-server', () => ({ firmenName: async () => 'Muster Gerüstbau' }))
import { POST } from '../route'

const fetchMock = vi.fn()
const anfrage = (regeln: unknown) => new NextRequest('http://x/api/telefon/stimme', { method: 'POST', body: JSON.stringify({ regeln }) })

describe('Hörprobe', () => {
  beforeEach(() => {
    fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock)
    rolle.mockReturnValue({ ok: true, role: 'admin', userId: 'u1' })
    process.env.MISTRAL_API_KEY = 'm'; process.env.KI_API_KEY = 'anderer'; process.env.KI_BASE_URL = 'https://api.openai.com/v1'
  })
  it('spricht die Ansage mit der gewählten Stimme', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ audio_data: 'QUJD' }), { status: 200 }))
    const res = await POST(anfrage({ stimme: 'voice_3158' }))
    expect(await res.json()).toEqual({ success: true, audio: 'QUJD' })
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.mistral.ai/v1/audio/speech')
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.voice_id).toBe('voice_3158')
    expect(body.input).toContain('Muster Gerüstbau')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer m')
  })
  it('lehnt Nicht-Admins ab und nimmt ohne Mistral-Schlüssel keinen anderen', async () => {
    rolle.mockReturnValue({ ok: true, role: 'disponent', userId: 'u2' })
    expect((await POST(anfrage({}))).status).toBe(403)
    rolle.mockReturnValue({ ok: true, role: 'admin', userId: 'u1' })
    delete process.env.MISTRAL_API_KEY
    expect((await POST(anfrage({}))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('meldet eine Ablehnung von Mistral verständlich', async () => {
    fetchMock.mockResolvedValue(new Response('nope', { status: 401 }))
    const res = await POST(anfrage({}))
    expect(res.status).toBe(502)
    expect((await res.json()).error).toContain('401')
  })
})
