import { describe, it, expect, beforeEach, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
let rolle = 'admin'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: '11111111-1111-4111-8111-111111111111' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }) }) }) }),
  }),
}))

const ICH = '11111111-1111-4111-8111-111111111111'
const A1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const A2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = {
    profiles: [{ id: ICH, role: 'admin', full_name: 'Jeanette', email: 'j@example.test' }],
    aufgaben: [
      { id: A1, titel: 'Termin Sicherheitsprüfung', zugewiesen_an: ICH, faellig: '2026-12-16', bezug_art: 'allgemein', erledigt: false, created_at: '2026-12-01T10:00:00Z' },
      { id: A2, titel: 'Genehmigung anfragen', zugewiesen_an: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', faellig: null, bezug_art: 'allgemein', erledigt: false, created_at: '2026-12-02T10:00:00Z' },
    ],
  }
  vi.stubGlobal('fetch', baueFakeRest(db))
})
const route = () => import('@/app/api/aufgaben/route')
const patch = async (b: unknown) => (await route()).PATCH(new Request('http://x/api/aufgaben', { method: 'PATCH', body: JSON.stringify(b) }) as never)
const get = async (q = '?scope=alle') => (await route()).GET(new NextRequest('http://x/api/aufgaben' + q))
const aufgabe = (id: string) => db.aufgaben.find((a) => a.id === id) as Record<string, unknown>

describe('Aufgabe erledigen mit Notiz', () => {
  it('speichert die Notiz beim Erledigen und liefert sie in der Liste', async () => {
    const r = await patch({ id: A1, aktion: 'erledigt', notiz: '  Termin am 20.12. um 9 Uhr bei der Prüfstelle  ' })
    expect(r.status).toBe(200)
    expect(aufgabe(A1)).toMatchObject({ erledigt: true, erledigt_von: ICH, erledigt_notiz: 'Termin am 20.12. um 9 Uhr bei der Prüfstelle' })
    const j = await (await get()).json()
    expect(j.aufgaben.find((a: { id: string }) => a.id === A1)).toMatchObject({ erledigt: true, erledigt_notiz: 'Termin am 20.12. um 9 Uhr bei der Prüfstelle' })
  })
  it('ohne Notiz bleibt das Erledigen wie bisher, eine frühere Notiz bleibt beim Wiederöffnen und beim erneuten Erledigen stehen', async () => {
    expect((await patch({ id: A1, aktion: 'erledigt' })).status).toBe(200)
    expect(aufgabe(A1).erledigt_notiz).toBeUndefined()
    await patch({ id: A1, aktion: 'wieder_offen' })
    await patch({ id: A1, aktion: 'erledigt', notiz: 'erste Notiz' })
    await patch({ id: A1, aktion: 'wieder_offen' })
    expect(aufgabe(A1)).toMatchObject({ erledigt: false, erledigt_notiz: 'erste Notiz' })
    await patch({ id: A1, aktion: 'erledigt', notiz: '   ' })
    expect(aufgabe(A1)).toMatchObject({ erledigt: true, erledigt_notiz: 'erste Notiz' })
  })
  it('kürzt zu lange Notizen auf 1000 Zeichen', async () => {
    await patch({ id: A1, aktion: 'erledigt', notiz: 'x'.repeat(1500) })
    expect(String(aufgabe(A1).erledigt_notiz)).toHaveLength(1000)
  })
  it('Mitarbeiter dürfen nur eigene Aufgaben abhaken, auch mit Notiz', async () => {
    rolle = 'mitarbeiter'
    expect((await patch({ id: A2, aktion: 'erledigt', notiz: 'fremd' })).status).toBe(403)
    expect(aufgabe(A2).erledigt).toBe(false)
    expect((await patch({ id: A1, aktion: 'erledigt', notiz: 'meine' })).status).toBe(200)
  })
  it('Datenbank ohne SQL phase-207: Liste läuft weiter, Erledigen ohne Notiz geht, mit Notiz kommt eine klare Meldung und die Aufgabe bleibt offen', async () => {
    const fake = baueFakeRest(db)
    vi.stubGlobal('fetch', async (u: string, init?: RequestInit) => {
      const betrifftNotiz = String(u).includes('select=') && String(u).includes('erledigt_notiz') || String(init?.body ?? '').includes('erledigt_notiz')
      return betrifftNotiz ? new Response('column aufgaben.erledigt_notiz does not exist', { status: 400 }) : fake(u, init)
    })
    const liste = await (await get()).json()
    expect(liste.success).toBe(true); expect(liste.aufgaben).toHaveLength(2)
    const mit = await patch({ id: A1, aktion: 'erledigt', notiz: 'Text' })
    expect(mit.status).toBe(409)
    expect((await mit.json()).error).toContain('phase-207')
    expect(aufgabe(A1).erledigt).toBe(false)
    expect((await patch({ id: A1, aktion: 'erledigt' })).status).toBe(200)
    expect(aufgabe(A1).erledigt).toBe(true)
  })
})
