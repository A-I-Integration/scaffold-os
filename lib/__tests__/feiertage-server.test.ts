import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/externe-dienste-server', () => ({ externerDienstAktiv: async () => false }))

const antwort = (ok: boolean, daten: unknown) => ({ ok, json: async () => daten }) as Response

async function frisch() {
  vi.resetModules()
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.test'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'
  return (await import('../feiertage-server')).firmaBundesland
}

describe('firmaBundesland: Auswahl im Firmenprofil', () => {
  beforeEach(() => { vi.unstubAllGlobals() })
  it('nimmt das eingestellte Bundesland, auch ohne PLZ und ohne Adressdienst', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => antwort(true, [{ zip: '', bundesland: 'BY' }])))
    const r = await (await frisch())()
    expect(r).toEqual({ code: 'BY', name: 'Bayern', plz: '', quelle: 'manuell' })
  })
  it('fehlt die Spalte noch, läuft die Abfrage ohne sie weiter (hier: Dienst aus → kein Bundesland)', async () => {
    const f = vi.fn(async (u: string) => (String(u).includes('bundesland') ? antwort(false, {}) : antwort(true, [{ zip: '48691' }])))
    vi.stubGlobal('fetch', f)
    expect(await (await frisch())()).toBeNull()
    expect(f).toHaveBeenCalledTimes(2)
  })
  it('ungültiger Wert in der Spalte wird ignoriert', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => antwort(true, [{ zip: '48691', bundesland: 'XX' }])))
    expect(await (await frisch())()).toBeNull()
  })
})
