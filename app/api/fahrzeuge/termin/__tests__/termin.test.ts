import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/import-auth', () => ({
  importUrl: 'http://sb', importHeaders: { apikey: 'k' }, importPruefeRolle: vi.fn(async () => null),
}))

const FRIST = '22222222-2222-2222-2222-222222222222'
const FAHRER = '33333333-3333-3333-3333-333333333333'
const calls: { m: string; u: string; b?: any }[] = []

function stub(opts: { vehicles?: any[]; emp?: any; spalten?: boolean; alt?: any; neu?: boolean }) {
  calls.length = 0
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const m = init?.method || 'GET'
    const b = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ m, u, b })
    const j = (x: unknown, s = 200) => new Response(JSON.stringify(x), { status: s })
    if (u.includes('select=*&limit=500')) return j(opts.alt ? [opts.alt] : [])
    if (u.includes('fahrzeug_fristen?id=eq.') && u.includes('select=*')) return j([{ id: FRIST, fahrzeug_id: 'fz1', art: 'hu', ...(opts.spalten === false ? {} : { termin_datum: null, ...(opts.neu ? { termin_modus: null } : {}) }) }])
    if (u.includes('fahrzeuge?id=eq.')) return j([{ id: 'fz1', kennzeichen: 'BOR-AB 123', kategorie: 'fahrzeug' }])
    if (u.includes('/vehicles?')) return j(opts.vehicles ?? [{ id: 'v1', license_plate: 'BOR AB 123' }])
    if (u.includes('/dispo_sperren') && m === 'POST') return j([{ id: 'sp1' }])
    if (u.includes('/employees?')) return j([opts.emp ?? { id: FAHRER, user_id: 'u1' }])
    if (u.includes('/aufgaben') && m === 'POST') return j([{ id: 'au1' }])
    return j([])
  }))
}
const req = (b: unknown) => new Request('http://x/api/fahrzeuge/termin', { method: 'POST', body: JSON.stringify(b) }) as any
const morgen = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)

describe('POST /api/fahrzeuge/termin', () => {
  beforeEach(() => { vi.resetModules() })

  it('legt Sperre und Fahrer-Aufgabe an, speichert den Termin und erledigt die offene Aufgabe', async () => {
    stub({})
    const { POST } = await import('../route')
    const res = await POST(req({ frist_id: FRIST, termin_datum: morgen, termin_ort: 'TÜV Borken', termin_uhrzeit: '09:00', termin_fahrer_id: FAHRER }))
    const j = await res.json()
    expect(j).toEqual({ success: true, sperre: 'angelegt', fahrer: 'aufgabe' })
    const sperre = calls.find((c) => c.u.includes('/dispo_sperren') && c.m === 'POST')!
    expect(sperre.b).toMatchObject({ vehicle_id: 'v1', von: morgen, bis: morgen })
    const aufgabe = calls.find((c) => c.u.includes('/aufgaben') && c.m === 'POST')!
    expect(aufgabe.b).toMatchObject({ zugewiesen_an: 'u1', faellig: morgen, bezug_id: FRIST })
    const patch = calls.find((c) => c.u.includes('fahrzeug_fristen?id=eq.') && c.m === 'PATCH')!
    expect(patch.b).toMatchObject({ termin_datum: morgen, termin_ort: 'TÜV Borken', termin_sperre_id: 'sp1', termin_fahrer_aufgabe_id: 'au1' })
    const erledigt = calls.find((c) => c.u.includes('/aufgaben?bezug_id=eq.') && c.m === 'PATCH')!
    expect(erledigt.b.erledigt).toBe(true)
  })

  it('meldet, wenn die Disposition kein Fahrzeug mit dem Kennzeichen kennt, und legt keine Sperre an', async () => {
    stub({ vehicles: [{ id: 'v9', license_plate: 'XX 1' }] })
    const { POST } = await import('../route')
    const j = await (await POST(req({ frist_id: FRIST, termin_datum: morgen, termin_ort: 'Werkstatt' }))).json()
    expect(j).toEqual({ success: true, sperre: 'kein_fahrzeug', fahrer: 'kein_fahrer' })
    expect(calls.some((c) => c.u.includes('/dispo_sperren') && c.m === 'POST')).toBe(false)
  })

  it('Fahrer ohne Benutzerkonto bekommt keine Aufgabe, das wird gemeldet', async () => {
    stub({ emp: { id: FAHRER, user_id: null } })
    const { POST } = await import('../route')
    const j = await (await POST(req({ frist_id: FRIST, termin_datum: morgen, termin_ort: 'Werkstatt', termin_fahrer_id: FAHRER }))).json()
    expect(j.fahrer).toBe('kein_konto')
    expect(calls.some((c) => c.u.includes('/aufgaben') && c.m === 'POST')).toBe(false)
  })

  it('baut einen vorhandenen Termin vor dem Neuanlegen ab (keine doppelte Sperre)', async () => {
    stub({ alt: { id: FRIST, termin_datum: morgen, termin_sperre_id: 'alt1', termin_fahrer_aufgabe_id: 'altau' } })
    const { POST } = await import('../route')
    await POST(req({ frist_id: FRIST, termin_datum: morgen, termin_ort: 'Werkstatt' }))
    expect(calls.some((c) => c.u.includes('dispo_sperren?id=eq.alt1') && c.m === 'DELETE')).toBe(true)
    expect(calls.some((c) => c.u.includes('aufgaben?id=eq.altau') && c.m === 'DELETE')).toBe(true)
  })

  it('verweist auf die SQL, wenn die Spalten fehlen, und lehnt Vergangenheit ab', async () => {
    stub({ spalten: false })
    const { POST } = await import('../route')
    const r = await POST(req({ frist_id: FRIST, termin_datum: morgen, termin_ort: 'Werkstatt' }))
    expect(r.status).toBe(409)
    const r2 = await POST(req({ frist_id: FRIST, termin_datum: '2020-01-01', termin_ort: 'Werkstatt' }))
    expect(r2.status).toBe(400)
  })
})

describe('POST /api/fahrzeuge/termin: abstellen und warten', () => {
  beforeEach(() => { vi.resetModules() })
  const spaeter = new Date(Date.now() + 8 * 86400000).toISOString().slice(0, 10)

  it('Fahrzeug abstellen: Fahrzeug bis zur Abholung gesperrt, Fahrer nicht gesperrt', async () => {
    stub({ neu: true })
    const { POST } = await import('../route')
    const j = await (await POST(req({ frist_id: FRIST, termin_datum: morgen, termin_ort: 'Werkstatt', termin_fahrer_id: FAHRER, termin_abholung: spaeter }))).json()
    expect(j.success).toBe(true)
    const sperren = calls.filter((c) => c.u.includes('/dispo_sperren') && c.m === 'POST')
    expect(sperren).toHaveLength(1)
    expect(sperren[0].b).toMatchObject({ vehicle_id: 'v1', von: morgen, bis: spaeter })
    expect(sperren[0].b.employee_id).toBeUndefined()
    const patch = calls.find((c) => c.u.includes('fahrzeug_fristen?id=eq.') && c.m === 'PATCH')!
    expect(patch.b).toMatchObject({ termin_abholung: spaeter, termin_modus: null, termin_fahrer_sperre_id: null })
  })

  it('Fahrer wartet: Fahrzeug und Fahrer nur im Zeitfenster gesperrt', async () => {
    stub({ neu: true })
    const { POST } = await import('../route')
    const j = await (await POST(req({ frist_id: FRIST, termin_datum: morgen, termin_uhrzeit: '08:00', termin_ort: 'Werkstatt', termin_fahrer_id: FAHRER, termin_modus: 'warten', termin_wartezeit_min: 90 }))).json()
    expect(j.success).toBe(true)
    const sperren = calls.filter((c) => c.u.includes('/dispo_sperren') && c.m === 'POST').map((c) => c.b)
    expect(sperren).toHaveLength(2)
    expect(sperren.find((b) => b.vehicle_id)).toMatchObject({ von: morgen, bis: morgen, von_zeit: '08:00', bis_zeit: '09:30' })
    expect(sperren.find((b) => b.employee_id)).toMatchObject({ employee_id: FAHRER, von_zeit: '08:00', bis_zeit: '09:30' })
    expect(calls.find((c) => c.u.includes('/aufgaben') && c.m === 'POST')!.b.titel).toContain('bringen und warten')
    expect(calls.find((c) => c.u.includes('fahrzeug_fristen?id=eq.') && c.m === 'PATCH')!.b).toMatchObject({ termin_modus: 'warten', termin_wartezeit_min: 90, termin_fahrer_sperre_id: 'sp1' })
  })

  it('ohne SQL phase-216 wird „warten“ abgelehnt und nichts angelegt', async () => {
    stub({})
    const { POST } = await import('../route')
    const res = await POST(req({ frist_id: FRIST, termin_datum: morgen, termin_ort: 'Werkstatt', termin_modus: 'warten', termin_wartezeit_min: 60 }))
    expect(res.status).toBe(409)
    expect(calls.some((c) => c.m === 'POST' || c.m === 'DELETE')).toBe(false)
  })
})
