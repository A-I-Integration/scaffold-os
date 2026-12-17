/// <reference types="vite/client" />
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Routen, die früher nur "angemeldet" verlangten: Mitarbeiter ohne passende Rolle
// bekommen 403, Rollen der zugehörigen Seiten kommen durch die Rollenprüfung.

const h = vi.hoisted(() => ({ rolle: 'mitarbeiter' as string, fetchAufrufe: [] as string[] }))

vi.mock('@/lib/supabase/server', () => {
  const kette = (): unknown =>
    new Proxy(() => undefined, {
      get: (_t, prop) => {
        if (prop === 'then') return (res: (v: unknown) => void) => res({ data: null, error: null })
        if (prop === 'single' || prop === 'maybeSingle') return async () => ({ data: { role: h.rolle }, error: null })
        return kette()
      },
      apply: () => kette(),
    })
  return {
    createClient: async () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
      from: () => kette(),
      rpc: () => kette(),
      storage: { from: () => kette() },
    }),
  }
})
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }),
  headers: async () => new Headers(),
}))

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.invalid'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-geheim'

const ID = '00000000-0000-4000-8000-000000000001'
const ROUTEN: Array<[string, string[], string[]]> = [
  // [Datei, Methoden, erlaubte Rollen]
  ['/app/api/disposition/route.ts', ['POST'], ['admin', 'disponent', 'bauleiter']],
  ['/app/api/cad/ifc-import/route.ts', ['POST', 'GET'], ['admin', 'disponent', 'bauleiter']],
  ['/app/api/cad/analyze-plan/route.ts', ['POST', 'GET'], ['admin', 'disponent', 'bauleiter']],
  ['/app/api/projects/unassigned/route.ts', ['GET'], ['admin', 'disponent', 'bauleiter']],
  ['/app/api/fahrtstrecke/route.ts', ['POST'], ['admin', 'disponent', 'bauleiter']],
  ['/app/api/inventory/return-status/route.ts', ['GET'], ['admin', 'disponent']],
  ['/app/api/project-versions/route.ts', ['GET', 'POST'], ['admin', 'disponent', 'bauleiter']],
]
const ALLE = ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager']
const module_ = import.meta.glob('/app/api/**/route.ts') as Record<string, () => Promise<Record<string, unknown>>>

function anfrage(methode: string) {
  const mitKoerper = methode !== 'GET' && methode !== 'DELETE'
  return new Request(`http://localhost/api/test?id=${ID}&projectId=${ID}&project_id=${ID}`, {
    method: methode,
    headers: { 'content-type': 'application/json' },
    body: mitKoerper ? '{}' : undefined,
  })
}

describe('Rollenprüfung (Bundle 2)', () => {
  beforeEach(() => {
    h.fetchAufrufe = []
    vi.stubGlobal('fetch', vi.fn(async (u: unknown) => { h.fetchAufrufe.push(String(u)); return new Response('[]', { status: 200 }) }))
  })
  for (const [datei, methoden, erlaubt] of ROUTEN) {
    for (const m of methoden) {
      for (const rolle of ALLE) {
        it(`${datei} ${m}: ${rolle} ${erlaubt.includes(rolle) ? 'kommt durch die Rollenprüfung' : 'bekommt 403'}`, async () => {
          h.rolle = rolle
          const mod = await module_[datei]()
          const res = await (mod[m] as (r: Request, c?: unknown) => Promise<Response>)(anfrage(m), { params: Promise.resolve({ id: ID }) })
          if (erlaubt.includes(rolle)) expect(res.status).not.toBe(403)
          else {
            expect(res.status).toBe(403)
            expect(h.fetchAufrufe).toEqual([])
          }
        })
      }
    }
  }
})
