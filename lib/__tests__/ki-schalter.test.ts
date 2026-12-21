import { describe, it, expect, vi, beforeEach } from 'vitest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'

const antwort = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })

async function frisch() {
  vi.resetModules()
  return await import('../ki-schalter')
}

describe('KI-Schalter: Werte', () => {
  it('nur ein ausdrückliches false schaltet aus', async () => {
    const { kiAktivAusWert } = await frisch()
    expect(kiAktivAusWert(false)).toBe(false)
    for (const v of [true, null, undefined, 0, '']) expect(kiAktivAusWert(v)).toBe(true)
  })
  it('erkennt eine fehlende Spalte', async () => {
    const { kiSpalteFehlt } = await frisch()
    expect(kiSpalteFehlt('column company_settings.ki_aktiv does not exist')).toBe(true)
    expect(kiSpalteFehlt('{"code":"PGRST204","message":"Could not find the \'ki_aktiv\' column of \'company_settings\' in the schema cache"}')).toBe(true)
    expect(kiSpalteFehlt('permission denied')).toBe(false)
  })
})

describe('KI-Schalter: Lesen aus der Datenbank', () => {
  const fetchMock = vi.fn()
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })

  it('an bei true und bei leer, aus bei false', async () => {
    const m = await frisch()
    fetchMock.mockResolvedValueOnce(antwort(200, [{ ki_aktiv: false }]))
    expect(await m.kiIstAktiv()).toBe(false)
    m.kiCacheLeeren()
    fetchMock.mockResolvedValueOnce(antwort(200, [{ ki_aktiv: null }]))
    expect(await m.kiIstAktiv()).toBe(true)
    m.kiCacheLeeren()
    fetchMock.mockResolvedValueOnce(antwort(200, []))
    expect(await m.kiIstAktiv()).toBe(true)
  })
  it('merkt sich den Wert und liest erst nach dem Leeren neu', async () => {
    const m = await frisch()
    fetchMock.mockResolvedValue(antwort(200, [{ ki_aktiv: false }]))
    await m.kiIstAktiv(); await m.kiIstAktiv()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    m.kiCacheLeeren()
    fetchMock.mockResolvedValue(antwort(200, [{ ki_aktiv: true }]))
    expect(await m.kiIstAktiv()).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('ohne die Spalte (SQL 228 fehlt) gilt an', async () => {
    const m = await frisch()
    fetchMock.mockResolvedValueOnce(antwort(400, '{"code":"42703","message":"column company_settings.ki_aktiv does not exist"}'))
    expect(await m.kiIstAktiv()).toBe(true)
  })
  it('bei anderem Lesefehler: ohne bekannten Wert aus, mit bekanntem Wert dieser', async () => {
    const m = await frisch()
    fetchMock.mockResolvedValueOnce(antwort(500, 'boom'))
    expect(await m.kiIstAktiv()).toBe(false)
    m.kiCacheLeeren()
    fetchMock.mockResolvedValueOnce(antwort(200, [{ ki_aktiv: true }]))
    expect(await m.kiIstAktiv()).toBe(true)
    m.kiCacheLeeren()
    fetchMock.mockRejectedValueOnce(new Error('netz'))
    expect(await m.kiIstAktiv()).toBe(true)
  })
  it('kiGuard: bei aus eine 403-Antwort mit Meldung, bei an nichts', async () => {
    const m = await frisch()
    fetchMock.mockResolvedValueOnce(antwort(200, [{ ki_aktiv: false }]))
    const r = await m.kiGuard()
    expect(r?.status).toBe(403)
    const j = await r!.json()
    expect(j).toMatchObject({ success: false, kiAus: true, error: m.KI_AUS_MELDUNG })
    m.kiCacheLeeren()
    fetchMock.mockResolvedValueOnce(antwort(200, [{ ki_aktiv: true }]))
    expect(await m.kiGuard()).toBeNull()
  })
})

describe('KI-Schalter: Sperre in kiFetchMitRetry', () => {
  const fetchMock = vi.fn()
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); vi.resetModules() })

  it('schickt bei „aus“ nichts an den KI-Dienst', async () => {
    fetchMock.mockResolvedValueOnce(antwort(200, [{ ki_aktiv: false }]))
    const { kiFetchMitRetry } = await import('../ki-fetch')
    const res = await kiFetchMitRetry('https://ki.example/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [] }) })
    expect(res.status).toBe(403)
    expect(fetchMock).toHaveBeenCalledTimes(1) // nur das Lesen des Schalters
    expect(String(fetchMock.mock.calls[0][0])).toContain('company_settings')
  })
  it('ruft bei „an“ den KI-Dienst auf', async () => {
    fetchMock.mockResolvedValueOnce(antwort(200, [{ ki_aktiv: true }]))
    fetchMock.mockResolvedValueOnce(antwort(200, { ok: 1 }))
    const { kiFetchMitRetry } = await import('../ki-fetch')
    const res = await kiFetchMitRetry('https://ki.example/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'mistral-small-latest', messages: [] }) })
    expect(res.status).toBe(200)
    expect(String(fetchMock.mock.calls[1][0])).toBe('https://ki.example/v1/chat/completions')
  })
})
