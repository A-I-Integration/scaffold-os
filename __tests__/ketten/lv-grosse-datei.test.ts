import { describe, it, expect, beforeEach, vi } from 'vitest'

// Große LV-Dateien: Der Browser lädt direkt in den Speicher, /api/lb-einlesen liest sie dort (JSON-Aufruf mit Pfad) und löscht sie danach.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
let eingeloggt = true
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: eingeloggt ? { id: 'u1' } : null } }) } }),
}))
vi.mock('@/lib/rate-limit', () => ({ kiRateLimitPruefen: async () => ({ ok: true }) }))
vi.mock('@/lib/ki-schalter', () => ({ kiGuard: async () => null, kiIstAktiv: async () => true, KI_AUS_MELDUNG: 'aus' }))
const geloescht: string[] = []
let speicher: Record<string, Buffer> = {}
vi.mock('@/lib/anhang-storage', () => ({
  uploadToken: async (p: string) => 'token-' + p,
  dateiLoeschen: async (p: string) => { geloescht.push(p) },
  dateiLaden: async (p: string) => { if (!speicher[p]) throw new Error('weg'); return speicher[p] },
}))

const post = async (pfad: string, body: unknown) =>
  (await import(pfad)).POST(new Request('http://x/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) as never)

async function xlsxMitLv(): Promise<Buffer> {
  const XLSX = await import('xlsx')
  const ws = XLSX.utils.aoa_to_sheet([['Pos', 'Text'], ['1', 'Gerüst Arbeitsgerüst Lastklasse 3 nach DIN EN 12811, Fassadenfläche 250 m²']])
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'LV')
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }))
}

beforeEach(() => { eingeloggt = true; geloescht.length = 0; speicher = {} })

describe('LV-Upload vorbereiten', () => {
  it('gibt Pfad im eigenen Ordner und Token zurück', async () => {
    const j = await (await post('@/app/api/lb-einlesen/vorbereiten/route', { name: 'LV Haus.pdf', size: 11_000_000 })).json()
    expect(j.success).toBe(true)
    expect(j.pfad).toMatch(/^lv-temp\/u1\/[0-9a-f-]+-LV_Haus\.pdf$/)
    expect(j.token).toBe('token-' + j.pfad)
  })
  it('lehnt zu große, unbekannte und anonyme Aufrufe ab', async () => {
    expect((await post('@/app/api/lb-einlesen/vorbereiten/route', { name: 'x.pdf', size: 16 * 1024 * 1024 })).status).toBe(400)
    expect((await post('@/app/api/lb-einlesen/vorbereiten/route', { name: 'x.exe', size: 1000 })).status).toBe(400)
    eingeloggt = false
    expect((await post('@/app/api/lb-einlesen/vorbereiten/route', { name: 'x.pdf', size: 1000 })).status).toBe(401)
  })
})

describe('LV einlesen aus dem Speicher', () => {
  it('liest eine hochgeladene Datei und löscht sie danach', async () => {
    speicher['lv-temp/u1/a-lv.xlsx'] = await xlsxMitLv()
    const res = await post('@/app/api/lb-einlesen/route', { pfad: 'lv-temp/u1/a-lv.xlsx', name: 'lv.xlsx' })
    const j = await res.json()
    expect(j.success).toBe(true)
    expect(j.typ).toBe('excel')
    expect(geloescht).toEqual(['lv-temp/u1/a-lv.xlsx'])
  })
  it('verweigert fremde Pfade und löscht nichts', async () => {
    const res = await post('@/app/api/lb-einlesen/route', { pfad: 'lv-temp/u2/a-lv.xlsx', name: 'lv.xlsx' })
    expect(res.status).toBe(400)
    expect(geloescht).toEqual([])
  })
  it('meldet eine fehlende Datei und räumt den Pfad auf', async () => {
    const res = await post('@/app/api/lb-einlesen/route', { pfad: 'lv-temp/u1/fehlt.pdf', name: 'fehlt.pdf' })
    expect(res.status).toBe(400)
    expect(geloescht).toEqual(['lv-temp/u1/fehlt.pdf'])
  })
})
