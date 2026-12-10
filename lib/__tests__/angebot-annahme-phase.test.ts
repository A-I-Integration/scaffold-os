import { describe, it, expect, beforeEach, vi } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'

type Zeile = { id: string; dispo_phase: string }
let projekte: Zeile[]
let protokoll: unknown[]
let antwortStatus = 200

// Minimaler REST-Ersatz: nur die Filter id=eq.… und dispo_phase=in.(…) der Phasen-Umstellung
beforeEach(() => {
  projekte = [{ id: 'p1', dispo_phase: 'anfrage' }, { id: 'p2', dispo_phase: 'angebot' }, { id: 'p3', dispo_phase: 'aufbau' }]
  protokoll = []; antwortStatus = 200
  vi.stubGlobal('fetch', async (u: string, init?: { method?: string; body?: string }) => {
    const url = new URL(u)
    if (url.pathname.endsWith('/dispo_aenderungen')) { protokoll.push(JSON.parse(init!.body!)); return new Response('', { status: 201 }) }
    if (init?.method === 'PATCH' && url.pathname.endsWith('/projects')) {
      if (antwortStatus !== 200) return new Response('column missing', { status: antwortStatus })
      const id = url.searchParams.get('id')!.replace('eq.', '')
      const erlaubt = url.searchParams.get('dispo_phase')!.replace('in.(', '').replace(')', '').split(',')
      const z = projekte.filter((p) => p.id === id && erlaubt.includes(p.dispo_phase))
      z.forEach((p) => Object.assign(p, JSON.parse(init.body!)))
      return new Response(JSON.stringify(z), { status: 200 })
    }
    return new Response('[]', { status: 200 })
  })
})

const lauf = async (id: string) => (await import('@/lib/angebot-annahme')).setzePhaseBeauftragt(id)

describe('Angebotsannahme setzt die Phase auf Beauftragt', () => {
  it('Anfrage und Angebot werden zu Beauftragt und im Änderungsprotokoll vermerkt', async () => {
    expect(await lauf('p1')).toBe(true)
    expect(await lauf('p2')).toBe(true)
    expect(projekte.map((p) => p.dispo_phase)).toEqual(['beauftragt', 'beauftragt', 'aufbau'])
    expect(protokoll).toHaveLength(2)
  })
  it('ein Projekt, das schon weiter ist, bleibt unverändert', async () => {
    expect(await lauf('p3')).toBe(false)
    expect(projekte[2].dispo_phase).toBe('aufbau')
    expect(protokoll).toHaveLength(0)
  })
  it('zweite Annahme ändert nichts mehr', async () => {
    await lauf('p1')
    expect(await lauf('p1')).toBe(false)
    expect(protokoll).toHaveLength(1)
  })
  it('fehlende Spalte (Datenbankfehler) wirft nicht', async () => {
    antwortStatus = 400
    expect(await lauf('p1')).toBe(false)
    expect(projekte[0].dispo_phase).toBe('anfrage')
  })
})
