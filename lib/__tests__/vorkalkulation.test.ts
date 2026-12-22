import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'fs'
import { NextRequest, NextResponse } from 'next/server'
import { berechneSollIst, hatVorkalkulation, LEERE_VORKALKULATION, normalisiereVorkalkulation, pruefeVorkalkulation } from '../vorkalkulation'

const PID = '22222222-2222-4222-8222-222222222222'
let erlaubt = true
vi.mock('@/lib/auth', () => ({
  pruefeRolle: vi.fn(async () => erlaubt ? { ok: true, userId: 'u', role: 'admin' } : { ok: false, response: NextResponse.json({ success: false }, { status: 403 }) }),
  serverErrorResponse: () => NextResponse.json({ success: false }, { status: 500 }),
}))
const json = (body: unknown, ok = true) => ({ ok, json: async () => body, text: async () => JSON.stringify(body) })

const ist = { stunden: 120, personalkosten: 4800, spesen: 300, fremdkosten: 1000, kostenGesamt: 6100 }
const vk = { sollStunden: 100, sollSatz: 40, sollSpesen: 250, sollFremdkosten: 1200 }

describe('Eingabe', () => {
  it('liest deutsche Zahlen, leer = nicht eingetragen, negativ/Unsinn wird gemeldet', () => {
    expect(normalisiereVorkalkulation({ sollStunden: '1.250,5', sollSatz: '42,5', sollSpesen: '', sollFremdkosten: null })).toEqual({ sollStunden: 1250.5, sollSatz: 42.5, sollSpesen: null, sollFremdkosten: null })
    expect(normalisiereVorkalkulation(null)).toEqual(LEERE_VORKALKULATION)
    expect(pruefeVorkalkulation({ sollStunden: 'abc' })).toMatch(/Soll-Stunden/)
    expect(pruefeVorkalkulation({ sollSatz: '-3' })).toMatch(/Stundensatz/)
    expect(pruefeVorkalkulation({ sollSatz: '1001' })).toMatch(/höchstens/)
    expect(pruefeVorkalkulation({ sollStunden: '', sollSatz: '40' })).toBeNull()
    expect(hatVorkalkulation(LEERE_VORKALKULATION)).toBe(false)
    expect(hatVorkalkulation({ ...LEERE_VORKALKULATION, sollSpesen: 0 })).toBe(true)
  })
})

describe('Soll-Ist', () => {
  it('rechnet Abweichung, Prozent, Ampel und Soll-Ergebnis', () => {
    const r = berechneSollIst(vk, ist, 10000, 50)
    const z = (k: string) => r.zeilen.find((x) => x.schluessel === k)!
    expect(z('stunden')).toMatchObject({ soll: 100, ist: 120, differenz: 20, prozent: 120, ampel: 'rot' })
    expect(z('personal')).toMatchObject({ soll: 4000, ist: 4800, differenz: 800, prozent: 120, ampel: 'rot' })
    expect(z('spesen')).toMatchObject({ soll: 250, differenz: 50, prozent: 120, ampel: 'rot' })
    expect(z('fremd')).toMatchObject({ soll: 1200, differenz: -200, ampel: 'ok' })
    expect(z('kosten')).toMatchObject({ soll: 5450, ist: 6100, differenz: 650 })
    expect(z('ergebnis')).toMatchObject({ soll: 4550, ist: 3900, differenz: -650 })
    expect(r.unvollstaendig).toBe(false)
  })
  it('Ampel: genau 100 % ist ok, bis 115 % gelb', () => {
    const z = (stunden: number) => berechneSollIst({ ...LEERE_VORKALKULATION, sollStunden: 100 }, { ...ist, stunden }, 0, null).zeilen[0].ampel
    expect(z(100)).toBe('ok'); expect(z(101)).toBe('gelb'); expect(z(115)).toBe('gelb'); expect(z(116)).toBe('rot')
  })
  it('ohne Stundensatz gibt es kein Soll für Personal, Gesamtkosten bleiben offen', () => {
    const r = berechneSollIst({ ...LEERE_VORKALKULATION, sollStunden: 100 }, ist, 10000, null)
    expect(r.zeilen.find((x) => x.schluessel === 'personal')!.soll).toBeNull()
    expect(r.zeilen.find((x) => x.schluessel === 'kosten')!.soll).toBeNull()
    expect(r.zeilen.find((x) => x.schluessel === 'ergebnis')!.soll).toBeNull() // unvollständiges Soll: kein Soll-Ergebnis
  })
  it('Hochrechnung nur zwischen 10 und 100 % Abrechnung', () => {
    expect(berechneSollIst(vk, ist, 10000, 50).prognose).toEqual({ kosten: 12200, ergebnis: -2200 })
    expect(berechneSollIst(vk, ist, 10000, 9).prognose).toBeNull()
    expect(berechneSollIst(vk, ist, 10000, 101).prognose).toBeNull()
    expect(berechneSollIst(vk, ist, 10000, null).prognose).toBeNull()
    expect(berechneSollIst(vk, { ...ist, kostenGesamt: 0 }, 10000, 50).prognose).toBeNull()
  })
})

describe('API /api/vorkalkulation', () => {
  beforeEach(() => { erlaubt = true; vi.resetModules() })
  const put = (b: unknown) => new NextRequest('http://x/api/vorkalkulation', { method: 'PUT', body: JSON.stringify(b) })
  const get = (id = PID) => new NextRequest(`http://x/api/vorkalkulation?project_id=${id}`)

  it('speichert normalisierte Werte', async () => {
    const f = vi.fn(async () => json([{ id: PID }]))
    vi.stubGlobal('fetch', f)
    const { PUT } = await import('@/app/api/vorkalkulation/route')
    const j = await (await PUT(put({ project_id: PID, sollStunden: '100', sollSatz: '42,5', sollSpesen: '', sollFremdkosten: '1.200' }))).json()
    expect(j.vorkalkulation).toEqual({ sollStunden: 100, sollSatz: 42.5, sollSpesen: null, sollFremdkosten: 1200 })
    expect(JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body)).toEqual({ vorkalkulation: j.vorkalkulation })
  })
  it('lehnt Unsinn, ungültige ID, unbekannte Baustelle und fehlende Rechte ab', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json([])))
    const { PUT, GET } = await import('@/app/api/vorkalkulation/route')
    expect((await PUT(put({ project_id: PID, sollStunden: 'x' }))).status).toBe(400)
    expect((await PUT(put({ project_id: 'abc' }))).status).toBe(400)
    expect((await PUT(put({ project_id: PID, sollStunden: '5' }))).status).toBe(404)
    expect((await GET(get())).status).toBe(404)
    erlaubt = false
    expect((await PUT(put({ project_id: PID }))).status).toBe(403)
    expect((await GET(get())).status).toBe(403)
  })
  it('liest gespeicherte Werte und meldet eine fehlende Spalte freundlich', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json([{ vorkalkulation: { sollStunden: 80 } }])))
    let m = await import('@/app/api/vorkalkulation/route')
    expect((await (await m.GET(get())).json()).vorkalkulation.sollStunden).toBe(80)
    vi.resetModules()
    vi.stubGlobal('fetch', vi.fn(async () => json({ message: 'column projects.vorkalkulation does not exist' }, false)))
    m = await import('@/app/api/vorkalkulation/route')
    const j = await (await m.GET(get())).json()
    expect(j.success).toBe(true); expect(j.spalteFehlt).toBe(true)
    expect((await m.PUT(put({ project_id: PID, sollStunden: '5' }))).status).toBe(503)
  })
})

describe('Einbindung', () => {
  it('Karte hängt in der Baustellen-Ansicht, SQL vorhanden', () => {
    const s = readFileSync('components/Auftragsstand.tsx', 'utf8')
    expect(s).toContain('<SollIstKalkulation')
    expect(s).toContain('Ergebnis der Baustelle (Erlös minus Personal- und Fremdkosten)')
    expect(readFileSync('supabase/phase-239-vorkalkulation.sql', 'utf8')).toContain('add column if not exists vorkalkulation jsonb')
  })
})
