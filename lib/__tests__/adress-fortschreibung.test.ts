import { describe, it, expect, vi, afterEach } from 'vitest'
import { abweichendeIds, adresseWurdeGeaendert, alteSchreibweisen, anschriftGeaendert, neueAnschrift, schreibeAdresseFort } from '../adress-fortschreibung'

const ID1 = '7c44dead-83c3-4c2e-becb-dfcc4266a8ec'
const ID2 = 'ff8169bf-ddf4-4b0a-a2c2-dcc74086edec'
afterEach(() => vi.unstubAllGlobals())

describe('Kundenadresse fortschreiben', () => {
  it('erkennt Adressänderungen', () => {
    expect(adresseWurdeGeaendert({ street: 'Neuweg 1' })).toBe(true)
    expect(adresseWurdeGeaendert({ land: 'Luxemburg' })).toBe(true)
    expect(adresseWurdeGeaendert({ phone: '123', name: 'X' })).toBe(false)
    expect(adresseWurdeGeaendert(null)).toBe(false)
  })
  it('baut die Anschrift wie die übrigen Belege', () => {
    expect(neueAnschrift({ street: 'Neuweg 1', zip: '48691', city: 'Vreden', land: null })).toBe('Neuweg 1, 48691 Vreden')
    expect(neueAnschrift({ street: 'Rue 2', zip: 'L-1234', city: 'Luxembourg', land: 'Luxemburg' })).toBe('Rue 2, L-1234 Luxembourg, Luxemburg')
    expect(neueAnschrift({})).toBe('')
  })
  it('nimmt nur Zeilen mit alter oder leerer Anschrift, von Hand geänderte bleiben', () => {
    const alt = ['Alt 1, 48691 Vreden']
    expect(abweichendeIds([
      { id: ID1, customer_address: 'Alt 1, 48691 Vreden' },
      { id: ID2, customer_address: 'Neu 1' },
      { id: '7c44dead-83c3-4c2e-becb-dfcc4266a8e0', customer_address: 'Von Hand: Lager Süd' },
      { id: 'ff8169bf-ddf4-4b0a-a2c2-dcc74086ede0', customer_address: null },
      { id: 'x', customer_address: null },
    ], 'Neu 1', alt)).toEqual([ID1, 'ff8169bf-ddf4-4b0a-a2c2-dcc74086ede0'])
  })
  it('erkennt echte Änderungen und beide alten Schreibweisen', () => {
    expect(anschriftGeaendert({ street: 'A 1', zip: '1', city: 'B' }, { street: 'A 1', zip: '1', city: 'B' })).toBe(false)
    expect(anschriftGeaendert({ street: 'A 1', zip: '1', city: 'B' }, { street: 'A 2', zip: '1', city: 'B' })).toBe(true)
    expect(anschriftGeaendert(null, { street: 'A 2' })).toBe(false)
    expect(alteSchreibweisen({ street: 'Rue 2', zip: 'L-1', city: 'Lux', land: 'Luxemburg' })).toEqual(['Rue 2, L-1 Lux, Luxemburg', 'Rue 2, L-1 Lux'])
  })
  it('schreibt nur in offene Angebote, leere Anschrift ändert nichts', async () => {
    const aufrufe: { url: string; method: string; body?: string }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      aufrufe.push({ url, method: init?.method || 'GET', body: init?.body })
      if (!init?.method) return { ok: true, json: async () => [{ id: ID1, customer_address: 'Alt 1, 48691 Vreden' }] }
      return { ok: true, json: async () => [] }
    }))
    const basis = { url: 'https://x.test', headers: { apikey: 'k' } }
    const leer = await schreibeAdresseFort(basis, { id: ID1 }, { street: 'Alt 1', zip: '48691', city: 'Vreden' })
    expect(leer.angebote).toBe(0); expect(aufrufe.length).toBe(0)
    const erg = await schreibeAdresseFort(basis, { id: ID1, street: 'Neuweg 1', zip: '48691', city: 'Vreden' }, { street: 'Alt 1', zip: '48691', city: 'Vreden' })
    expect(erg.angebote).toBe(2) // eine Zeile je Tabelle
    const patches = aufrufe.filter((a) => a.method === 'PATCH')
    expect(patches.length).toBe(2)
    expect(patches[0].url).toContain('material_sales'); expect(patches[0].url).toContain('status=in.(entwurf)')
    expect(patches[1].url).toContain('material_rentals'); expect(patches[1].url).toContain('status=in.(entwurf,angeboten)')
    expect(patches.every((p) => !p.url.includes('invoices'))).toBe(true)
    expect(JSON.parse(patches[0].body!).customer_address).toBe('Neuweg 1, 48691 Vreden')
  })
  it('Tabelle fehlt: kein Abbruch', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => [] })))
    const erg = await schreibeAdresseFort({ url: 'https://x.test', headers: {} }, { id: ID1, street: 'A 1', city: 'B' }, { street: 'A 0', city: 'B' })
    expect(erg.angebote).toBe(0); expect(erg.fehler.length).toBe(2)
  })
})
