import { describe, it, expect, beforeEach, vi } from 'vitest'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: 'admin' } }) }) }) }),
  }),
}))

let db: Tabellen
// Der Fake kennt nur Einzel-Inserts; der Import schreibt in Blöcken (Array-Body)
beforeEach(() => {
  db = { customers: [], import_protokoll: [] }
  const fake = baueFakeRest(db)
  vi.stubGlobal('fetch', async (eingabe: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null
    if ((init?.method ?? 'GET') === 'POST' && String(eingabe).endsWith('/rest/v1/customers') && Array.isArray(body)) {
      for (const z of body) db.customers.push({ id: `c${db.customers.length + 1}`, ...z })
      return new Response(null, { status: 201 })
    }
    return fake(eingabe, init)
  })
})
const post = async (rows: unknown[], dryRun = false) => {
  const { POST } = await import('@/app/api/import/kunden/route')
  return POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ rows, dryRun }) }) as never)
}

describe('Kundenimport aus der Altsoftware', () => {
  it('bereinigt mehrzeilige Namen, übernimmt z.Hd. als Ansprechpartner und das Land', async () => {
    const r = await post([
      { alt_nummer: '10124', name: 'Feldstr. 5\nz.Hd. Frau Pia Root', street: 'Feldstr. 5', zip: '54290', city: 'Trier', land: 'Deutschland' },
      { alt_nummer: '10200', name: 'Faberhaus SARL', zip: '6689', city: 'Mertert', land: 'Luxemburg', contact_person: 'Herr Weber' },
      { alt_nummer: '10300', name: 'Kleusberg GmbH & Co.KG\n', email: 'a@b.de' },
    ])
    const j = await r.json()
    expect(j).toMatchObject({ success: true, neu: 3, importiert: 3, uebersprungen: 0 })
    expect(db.customers[0]).toMatchObject({ name: 'Feldstr. 5', contact_person: 'Frau Pia Root', land: 'Deutschland', alt_nummer: '10124' })
    expect(db.customers[1]).toMatchObject({ name: 'Faberhaus SARL', contact_person: 'Herr Weber', land: 'Luxemburg' })
    expect(db.customers[2]).toMatchObject({ name: 'Kleusberg GmbH & Co.KG' })
  })
  it('ein zweiter Import legt nichts doppelt an; der Probelauf schreibt nichts', async () => {
    const zeilen = [{ alt_nummer: '1', name: 'A GmbH' }]
    expect((await (await post(zeilen, true)).json()).neu).toBe(1)
    expect(db.customers).toHaveLength(0)
    await post(zeilen)
    const j = await (await post(zeilen)).json()
    expect(j).toMatchObject({ neu: 0, uebersprungen: 1 })
    expect(db.customers).toHaveLength(1)
  })
  it('ungültiges Land wird nicht übernommen, der Kunde trotzdem angelegt', async () => {
    const j = await (await post([{ alt_nummer: '5', name: 'B GmbH', land: '<x>' }])).json()
    expect(j.importiert).toBe(1)
    expect((db.customers[0] as any).land).toBeUndefined()
    expect(j.hinweise.some((h: any) => /Land nicht übernommen/.test(h.text))).toBe(true)
  })
  it('übernimmt Mobil, Webseite, Branche und Anrede', async () => {
    const j = await (await post([{ alt_nummer: '7', name: 'C GmbH', mobil: ' 0170 99 ', webseite: 'www.c.de', branche: 'Bau', anrede: 'Firma' }])).json()
    expect(j.importiert).toBe(1)
    expect(db.customers[0]).toMatchObject({ mobil: '0170 99', webseite: 'www.c.de', branche: 'Bau', anrede: 'Firma' })
  })
})
