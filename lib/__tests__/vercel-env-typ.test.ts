import { describe, it, expect, vi, afterEach } from 'vitest'
import { vercelEnvVariablen, createVercelProject } from '@/lib/provision/vercel'

const vars = [
  { key: 'NEXT_PUBLIC_SUPABASE_URL', value: 'https://x.supabase.co', secret: false },
  { key: 'SUPABASE_SERVICE_ROLE_KEY', value: 'geheim', secret: true },
  { key: 'CRON_SECRET', value: 'zufall' },
]

describe('Vercel-Variablen beim Anlegen eines Kundenprojekts', () => {
  it('Geheimnisse werden sensitive, öffentliche Werte plain', () => {
    const r = vercelEnvVariablen(vars)
    expect(r.find((v) => v.key === 'NEXT_PUBLIC_SUPABASE_URL')?.type).toBe('plain')
    expect(r.find((v) => v.key === 'SUPABASE_SERVICE_ROLE_KEY')?.type).toBe('sensitive')
    expect(r.find((v) => v.key === 'CRON_SECRET')?.type).toBe('sensitive')
  })

  it('Ziele sind nur production und preview', () => {
    for (const v of vercelEnvVariablen(vars)) expect(v.target).toEqual(['production', 'preview'])
  })

  it('Rückfall auf encrypted ist möglich', () => {
    expect(vercelEnvVariablen(vars, 'encrypted').find((v) => v.key === 'CRON_SECRET')?.type).toBe('encrypted')
  })
})

describe('createVercelProject', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  it('versucht es mit encrypted noch einmal, wenn sensitive abgelehnt wird', async () => {
    vi.stubEnv('VERCEL_TOKEN', 'test')
    const typen: string[] = []
    const fetchMock = vi.fn(async (_url: string, init: any) => {
      const body = JSON.parse(init.body)
      const t = body.environmentVariables.find((v: any) => v.key === 'CRON_SECRET').type
      typen.push(t)
      if (t === 'sensitive') return { ok: false, json: async () => ({ error: { message: 'invalid environment variable type' } }) }
      return { ok: true, json: async () => ({ id: 'prj_1' }) }
    })
    vi.stubGlobal('fetch', fetchMock)
    const id = await createVercelProject('test', vars)
    expect(id).toBe('prj_1')
    expect(typen).toEqual(['sensitive', 'encrypted'])
  })

  it('gibt andere Fehler unverändert weiter', async () => {
    vi.stubEnv('VERCEL_TOKEN', 'test')
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({ error: { message: 'Name already taken' } }) })))
    await expect(createVercelProject('test', vars)).rejects.toThrow('Name already taken')
  })
})
