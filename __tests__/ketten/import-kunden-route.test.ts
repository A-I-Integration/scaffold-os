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
  describe('Kundennummer: Altsoftware hat Vorrang vor App-Nummern', () => {
    const appKunde = { id: 'app1', name: 'Anderer Kunde GmbH', kundennummer: '10002', alt_nummer: null, is_active: true }
    it('der importierte Kunde behält seine Nummer, der App-Kunde bekommt die nächste freie', async () => {
      db.customers.push({ ...appKunde }, { id: 'app2', name: 'Zweiter App-Kunde', kundennummer: '10003', alt_nummer: null, is_active: true })
      const j = await (await post([
        { alt_nummer: '10002', name: 'Emil Antony Schornsteintechnik S.a.r.l.' },
        { alt_nummer: '10200', name: 'Faberhaus SARL' },
      ])).json()
      expect(j).toMatchObject({ success: true, neu: 2, importiert: 2 })
      expect((db.customers.find((c: any) => c.id === 'app1') as any).kundennummer).toBe('10201')
      expect((db.customers.find((c: any) => c.name === 'Emil Antony Schornsteintechnik S.a.r.l.') as any).kundennummer).toBe('10002')
      expect((db.customers.find((c: any) => c.name === 'Faberhaus SARL') as any).kundennummer).toBe('10200')
      expect(j.hinweise.some((h: any) => /neue Nummer 10201/.test(h.text) && /Anderer Kunde GmbH/.test(h.text))).toBe(true)
      const nummern = db.customers.map((c: any) => c.kundennummer)
      expect(new Set(nummern).size).toBe(nummern.length)
    })
    it('der Probelauf meldet die Umnummerierung, ändert aber nichts', async () => {
      db.customers.push({ ...appKunde })
      const j = await (await post([{ alt_nummer: '10002', name: 'Emil Antony Schornsteintechnik S.a.r.l.' }], true)).json()
      expect(j.hinweise.some((h: any) => /bekäme dafür die Nummer 10003/.test(h.text))).toBe(true)
      expect((db.customers[0] as any).kundennummer).toBe('10002')
      expect(db.customers).toHaveLength(1)
    })
    it('ein früher aus der Altsoftware importierter Kunde wird nie umnummeriert', async () => {
      db.customers.push({ id: 'alt1', name: 'Importiert GmbH', kundennummer: '10002', alt_nummer: '10002', is_active: true })
      const j = await (await post([{ alt_nummer: '10002', name: 'Anderer Name AG' }])).json()
      // gleiche Altsoftware-Nummer: übersprungen, nichts verändert
      expect(j).toMatchObject({ neu: 0, uebersprungen: 1 })
      expect((db.customers[0] as any).kundennummer).toBe('10002')
    })
    it('ohne Kollision bleibt alles beim Alten', async () => {
      db.customers.push({ ...appKunde })
      await post([{ alt_nummer: '10500', name: 'Neuer Kunde' }])
      expect((db.customers[0] as any).kundennummer).toBe('10002')
      expect((db.customers[1] as any).kundennummer).toBe('10500')
    })
    it('ungültige Zeile (z. B. falsche E-Mail) verdrängt keinen App-Kunden', async () => {
      db.customers.push({ ...appKunde })
      const j = await (await post([{ alt_nummer: '10002', name: 'Emil Antony', email: 'kein-mail' }])).json()
      expect(j.fehler).toHaveLength(1)
      expect((db.customers[0] as any).kundennummer).toBe('10002')
    })
  })
  describe('Sammel-Einfügen wie in der echten Datenbank (PostgREST: gleiche Felder je Zeile)', () => {
    const streng = (modus: 'felder' | 'immer') => {
      const fake = baueFakeRest(db)
      vi.stubGlobal('fetch', async (eingabe: RequestInfo | URL, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : null
        if ((init?.method ?? 'GET') === 'POST' && String(eingabe).endsWith('/rest/v1/customers') && Array.isArray(body)) {
          const schluessel = new Set(body.map((z: object) => Object.keys(z).sort().join(',')))
          if (modus === 'immer' || schluessel.size > 1) {
            return new Response(JSON.stringify({ code: 'PGRST102', message: 'All object keys must match' }), { status: 400 })
          }
          for (const z of body) db.customers.push({ id: `c${db.customers.length + 1}`, ...z })
          return new Response(null, { status: 201 })
        }
        return fake(eingabe, init)
      })
    }
    it('Zeilen mit unterschiedlich vielen Feldern werden trotzdem alle angelegt', async () => {
      streng('felder')
      const j = await (await post([
        { alt_nummer: '10124', name: 'Eins GmbH', land: 'Deutschland', zip: '54290' },
        { name: 'Zwei GmbH' },
        { alt_nummer: '10300', name: 'Drei GmbH', email: 'a@b.de' },
      ])).json()
      expect(j).toMatchObject({ importiert: 3 })
      expect(j.fehler).toHaveLength(0)
      expect(db.customers).toHaveLength(3)
    })
    it('scheitert das Einfügen, behält der App-Kunde seine Nummer und der Fehlergrund wird genannt', async () => {
      db.customers.push({ id: 'app1', name: 'Anderer Kunde GmbH', kundennummer: '10002', alt_nummer: null, is_active: true })
      streng('immer')
      const j = await (await post([{ alt_nummer: '10002', name: 'Emil Antony Schornsteintechnik S.a.r.l.' }])).json()
      expect(j.importiert).toBe(0)
      expect(j.fehler[0].grund).toMatch(/All object keys must match/)
      expect((db.customers.find((c) => c.id === 'app1') as { kundennummer?: string }).kundennummer).toBe('10002')
      expect(j.hinweise.some((h: { text: string }) => /behält die Nummer 10002/.test(h.text))).toBe(true)
    })
  })
})
