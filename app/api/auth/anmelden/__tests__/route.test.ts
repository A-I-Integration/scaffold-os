import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const signIn = vi.fn()
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { signInWithPassword: signIn } }) }))

import { POST } from '../route'

const req = (body: unknown) =>
  new NextRequest('http://localhost/api/auth/anmelden', { method: 'POST', body: JSON.stringify(body), headers: { 'x-forwarded-for': '1.2.3.4' } })

const fehlerZeilen = (n: number) => Array.from({ length: n }, (_, i) => ({ zeit: new Date(Date.now() - (i + 1) * 60_000).toISOString() }))

beforeEach(() => {
  signIn.mockReset()
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'x'
})

describe('/api/auth/anmelden', () => {
  it('sperrt nach 5 Fehlversuchen, ohne das Passwort zu prüfen', async () => {
    const posts: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return new Response('', { status: 201 }) }
      return new Response(JSON.stringify(url.includes('email_hash') ? fehlerZeilen(5) : []), { status: 200 })
    }))
    const r = await POST(req({ email: 'a@b.de', password: 'x' }))
    expect(r.status).toBe(429)
    expect(signIn).not.toHaveBeenCalled()
    expect((posts[0] as { ereignis: string }).ereignis).toBe('gesperrt')
  })

  it('protokolliert Fehlversuch und Erfolg', async () => {
    const posts: { ereignis: string }[] = []
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return new Response('', { status: 201 }) }
      return new Response('[]', { status: 200 })
    }))
    signIn.mockResolvedValueOnce({ data: { user: null }, error: { message: 'Invalid login credentials' } })
    const r1 = await POST(req({ email: 'a@b.de', password: 'falsch' }))
    expect(r1.status).toBe(401)
    signIn.mockResolvedValueOnce({ data: { user: { id: 'u1' } }, error: null })
    const r2 = await POST(req({ email: 'a@b.de', password: 'richtig' }))
    expect(r2.status).toBe(200)
    expect(posts.map(p => p.ereignis)).toEqual(['fehler', 'erfolg'])
  })

  it('sperrt NICHT, wenn die Protokoll-Tabelle fehlt (Migration noch nicht eingespielt)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) =>
      init?.method === 'POST' ? new Response('', { status: 404 }) : new Response('{"message":"relation does not exist"}', { status: 404 })))
    signIn.mockResolvedValueOnce({ data: { user: { id: 'u1' } }, error: null })
    const r = await POST(req({ email: 'a@b.de', password: 'richtig' }))
    expect(r.status).toBe(200)
  })

  it('lehnt leere Eingaben ab', async () => {
    const r = await POST(req({ email: '', password: '' }))
    expect(r.status).toBe(400)
  })
})
