import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { pruefeAnruf, type Anruf } from '@/lib/telefon-anruf'

// Ganzer Ablauf mit nachgestellter Datenbank: welche Einträge entstehen je Anruf?
vi.mock('@/lib/anfragen-server', () => ({
  sbUrl: () => 'http://db', sbHeaders: () => ({}), benachrichtige: vi.fn(async () => ({ ok: true })), schreibeProtokoll: vi.fn(async () => {}),
}))

type Zeile = Record<string, unknown>
let db: Record<string, Zeile[]>

beforeEach(() => {
  db = { customers: [{ id: 'k1', name: 'Dachbau Nord', phone: '02564 12345' }], customer_contacts: [], projects: [], externe_anfragen: [], aufgaben: [], kunden_notizen: [], telefon_anrufe: [], telefon_einstellungen: [{ rueckruf_an: 'u1' }] }
  let n = 0
  vi.stubGlobal('fetch', async (url: string, init?: { method?: string; body?: string }) => {
    const u = new URL(url)
    const tabelle = u.pathname.split('/').pop()!
    const gleich = [...u.searchParams].filter(([, v]) => v.startsWith('eq.'))
    const treffer = db[tabelle].filter((z) => gleich.every(([k, v]) => String(z[k]) === v.slice(3)))
    if (init?.method === 'POST') {
      const z = { id: `neu${++n}`, ...JSON.parse(init.body!) }
      db[tabelle].push(z)
      return new Response(JSON.stringify([z]))
    }
    if (init?.method === 'PATCH') { treffer.forEach((z) => Object.assign(z, JSON.parse(init.body!))); return new Response('[]') }
    return new Response(JSON.stringify(treffer))
  })
})
afterEach(() => { vi.unstubAllGlobals() })

const anruf = (o: Zeile): Anruf => (pruefeAnruf({ extern_id: 'x1', ...o }, '2026-12-22T08:00:00.000Z') as { wert: Anruf }).wert
const lauf = async (o: Zeile) => (await import('@/lib/telefon-server')).verarbeiteAnruf(anruf(o))

describe('verarbeiteAnruf', () => {
  it('bekannter Kunde: Anfrage, Aufgabe und Notiz hängen an der Kundenakte', async () => {
    await lauf({ nummer: '+49 2564 12345', anliegen: 'anfrage', zusammenfassung: 'Fassade' })
    expect(db.customers).toHaveLength(1)
    expect(db.externe_anfragen[0]).toMatchObject({ customer_id: 'k1', status: 'neu' })
    expect(db.aufgaben[0]).toMatchObject({ zugewiesen_an: 'u1', bezug_art: 'anfrage' })
    expect(db.kunden_notizen[0]).toMatchObject({ customer_id: 'k1', art: 'telefon' })
    expect(db.telefon_anrufe[0]).toMatchObject({ zuordnung: 'kunde', status: 'offen' })
  })
  it('unbekannte Nummer mit Anfrage: Interessent wird angelegt', async () => {
    await lauf({ nummer: '030 7654321', name: 'Erika Beispiel', anliegen: 'anfrage' })
    expect(db.customers[1]).toMatchObject({ name: 'Erika Beispiel', kundenkategorie: 'Interessent' })
    expect(db.telefon_anrufe[0]).toMatchObject({ zuordnung: 'neu' })
  })
  it('ähnlicher Name: kein zweiter Kunde, Anruf wird geprüft', async () => {
    await lauf({ nummer: '030 7654321', firma: 'Dachbau Nord GmbH', anliegen: 'anfrage' })
    expect(db.customers).toHaveLength(1)
    expect(db.telefon_anrufe[0]).toMatchObject({ zuordnung: 'aehnlich', status: 'zu_pruefen' })
  })
  it('Lieferant: nur Aufgabe, keine Anfrage und kein Kunde', async () => {
    await lauf({ nummer: '030 1111111', name: 'Lager AG', anliegen: 'lieferant' })
    expect([db.customers.length, db.externe_anfragen.length, db.aufgaben.length]).toEqual([1, 0, 1])
  })
  it('derselbe Anruf zweimal legt nichts doppelt an', async () => {
    await lauf({ nummer: '030 1111111', anliegen: 'rueckruf' })
    expect((await lauf({ nummer: '030 1111111', anliegen: 'rueckruf' })).doppelt).toBe(true)
    expect(db.aufgaben).toHaveLength(1)
  })
})
