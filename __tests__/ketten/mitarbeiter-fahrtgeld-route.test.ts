import { describe, it, expect, beforeEach, vi } from 'vitest'
import { baueFakeRest, type Tabellen } from './fake-rest'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
let rolle = 'admin'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: rolle } }) }) }) }),
  }),
}))

const E1 = '11111111-1111-4111-8111-111111111111'
const E2 = '22222222-2222-4222-8222-222222222222'
let db: Tabellen
beforeEach(() => {
  rolle = 'admin'
  db = {
    employees: [
      { id: E1, first_name: 'Max', last_name: 'Muster', home_address: 'Hauptstr. 1, 48691 Vreden' },
      { id: E2, first_name: 'Eva', last_name: 'Alt', home_address: null },
    ],
    company_settings: [{ id: 'c1', street: 'Ölbachstr. 48', zip: '48691', city: 'Vreden' }],
    lohn_saetze: [{ schluessel: 'kilometergeld', wert: 0.38, gueltig_ab: '2026-01-01' }],
    time_entries: [
      { id: 't1', employee_id: E1, work_date: '2026-11-02', hours: 8 },
      { id: 't2', employee_id: E1, work_date: '2026-11-02', hours: 2 },
      { id: 't3', employee_id: E1, work_date: '2026-11-03', hours: 8 },
      { id: 't4', employee_id: E1, work_date: '2026-11-04', hours: 8 },
      { id: 't5', employee_id: E1, work_date: '2026-10-30', hours: 8 },
      { id: 't6', employee_id: E2, work_date: '2026-11-02', hours: 8 },
    ],
    employee_fahrtgeld: [],
    employee_sonderzahlungen: [],
    employee_pfaendungen: [],
    pfaendung_monate: [],
    pfaendung_grenzen: [],
  }
  vi.stubGlobal('fetch', baueFakeRest(db))
})

const fgRoute = () => import('@/app/api/mitarbeiter-fahrtgeld/route')
const post = async (body: unknown) => (await fgRoute()).POST(new Request('http://x/api/mitarbeiter-fahrtgeld', { method: 'POST', body: JSON.stringify(body) }) as never)
const get = async (id = E1, monat = '2026-11') => (await fgRoute()).GET(new Request(`http://x/api/mitarbeiter-fahrtgeld?employee_id=${id}&monat=${monat}`) as never)
const lohn = async (m = '2026-11') => (await import('@/app/api/lohn-uebersicht/route')).GET(new Request('http://x/api/lohn-uebersicht?monat=' + m) as never)

describe('Route Fahrtgeld', () => {
  it('Entfernung von Hand speichern, einschalten und Vorschau mit gestempelten Tagen (3 Tage, nicht 4 Buchungen)', async () => {
    expect((await post({ employee_id: E1, entfernung_km: '12,5' })).status).toBe(200)
    expect((await post({ employee_id: E1, aktiv: true })).status).toBe(200)
    const j = await (await get()).json()
    expect(j.einstellung).toMatchObject({ aktiv: true, hin_rueck: true, entfernung_km: 12.5, entfernung_manuell: true })
    expect(j.wohnadresse).toBe('Hauptstr. 1, 48691 Vreden')
    expect(j.firmenadresse).toBe('Ölbachstr. 48, 48691 Vreden')
    expect(j.kmSatz).toBe(0.38)
    expect(j.vorschau).toMatchObject({ tage: 3, kmProTag: 25, kmGesamt: 75, betrag: 28.5 })
  })

  it('Einschalten ohne Entfernung wird abgelehnt', async () => {
    const r = await post({ employee_id: E1, aktiv: true })
    expect(r.status).toBe(400)
    expect((await r.json()).error).toMatch(/Entfernung/)
  })

  it('unsinnige Entfernung wird abgelehnt', async () => {
    expect((await post({ employee_id: E1, entfernung_km: '0' })).status).toBe(400)
    expect((await post({ employee_id: E1, entfernung_km: '5000' })).status).toBe(400)
    expect((await post({ employee_id: E1, entfernung_km: 'abc' })).status).toBe(400)
  })

  it('Berechnen ohne Wohnadresse liefert eine klare Meldung statt einer Zahl', async () => {
    const r = await post({ employee_id: E2, berechnen: true })
    expect(r.status).toBe(422)
    expect((await r.json()).error).toMatch(/Wohnadresse/)
  })

  it('nur Chef', async () => {
    rolle = 'disponent'
    expect((await get()).status).toBe(403)
    expect((await post({ employee_id: E1, entfernung_km: '10' })).status).toBe(403)
  })

  it('Lohnübersicht zählt das Fahrtgeld mit; ausgeschaltet zählt es nicht', async () => {
    await post({ employee_id: E1, entfernung_km: '10' })
    let j = await (await lohn()).json()
    expect(j.zeilen).toHaveLength(0)
    await post({ employee_id: E1, aktiv: true })
    j = await (await lohn()).json()
    expect(j.zeilen).toHaveLength(1)
    expect(j.zeilen[0].name).toBe('Muster, Max')
    expect(j.zeilen[0].zahlungen[0]).toMatchObject({ art: 'kilometergeld', betrag: 22.8, bezeichnung: 'Fahrtgeld Wohnung–Betrieb' })
    expect(j.zeilen[0].zahlungen[0].notiz).toContain('3 Tage')
  })

  it('Hin- und Rückweg abwählen halbiert den Betrag', async () => {
    await post({ employee_id: E1, entfernung_km: '10', aktiv: true, hin_rueck: false })
    const j = await (await lohn()).json()
    expect(j.zeilen[0].zahlungen[0].betrag).toBe(11.4)
  })

  it('ohne Kilometersatz: Hinweis, keine Zahlung', async () => {
    db.lohn_saetze = []
    await post({ employee_id: E1, entfernung_km: '10', aktiv: true })
    const j = await (await lohn()).json()
    expect(j.zeilen).toHaveLength(0)
    expect(j.fahrtgeldHinweise[0]).toMatch(/Kilometersatz/)
  })
})
