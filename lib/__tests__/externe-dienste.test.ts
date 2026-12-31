import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { dienstAktivAusWert, pruefeExterneDienste, normalisiereExterneDienste, externeDiensteSpalteFehlt, dienstAusMeldung, EXTERNE_DIENSTE } from '../externe-dienste'

describe('Externe Dienste: Logik', () => {
  it('ohne Eintrag oder Spalte ist alles an; nur ausdrückliches false schaltet aus', () => {
    for (const w of [null, undefined, {}, [], 'x', 5]) expect(dienstAktivAusWert(w, 'autodesk')).toBe(true)
    expect(dienstAktivAusWert({ autodesk: false }, 'autodesk')).toBe(false)
    expect(dienstAktivAusWert({ autodesk: false }, 'osm_dienste')).toBe(true)
    expect(dienstAktivAusWert({ autodesk: 0 }, 'autodesk')).toBe(true)
  })
  it('Prüfung: nur bekannte Dienste mit ja/nein', () => {
    expect(pruefeExterneDienste({ google_karten: false, osm_dienste: true })).toBeNull()
    expect(pruefeExterneDienste({})).toBeNull()
    expect(pruefeExterneDienste({ foo: true })).toContain('unbekannt')
    expect(pruefeExterneDienste({ autodesk: 'nein' })).toContain('an oder aus')
    expect(pruefeExterneDienste(null)).not.toBeNull()
    expect(pruefeExterneDienste([true])).not.toBeNull()
  })
  it('Normalisieren: alle drei Dienste mit ja/nein', () => {
    expect(normalisiereExterneDienste({ osm_dienste: false })).toEqual({ google_karten: true, osm_dienste: false, autodesk: true })
    expect(normalisiereExterneDienste(null)).toEqual({ google_karten: true, osm_dienste: true, autodesk: true })
  })
  it('Spalte-fehlt-Erkennung und Meldung', () => {
    expect(externeDiensteSpalteFehlt('column company_settings.externe_dienste does not exist')).toBe(true)
    expect(externeDiensteSpalteFehlt('column x.ki_aktiv does not exist')).toBe(false)
    expect(dienstAusMeldung('autodesk')).toContain('Autodesk')
    expect(EXTERNE_DIENSTE).toHaveLength(3)
  })
})

describe('Externe Dienste: Server-Schalter', () => {
  const alt = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY }
  beforeEach(() => { vi.resetModules(); process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k' })
  afterEach(() => { vi.unstubAllGlobals(); process.env.NEXT_PUBLIC_SUPABASE_URL = alt.url; process.env.SUPABASE_SERVICE_ROLE_KEY = alt.key })
  const lade = async () => (await import('../externe-dienste-server'))

  it('liest den Wert und schaltet gezielt aus', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([{ externe_dienste: { osm_dienste: false } }]), { status: 200 })))
    const s = await lade()
    expect(await s.externerDienstAktiv('osm_dienste')).toBe(false)
    expect(await s.externerDienstAktiv('autodesk')).toBe(true)
  })
  it('Spalte fehlt: an', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('column company_settings.externe_dienste does not exist', { status: 400 })))
    expect(await (await lade()).externerDienstAktiv('autodesk')).toBe(true)
  })
  it('Lesefehler ohne bekannten Wert: aus (Datenschutz vor Verfügbarkeit)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })))
    expect(await (await lade()).externerDienstAktiv('autodesk')).toBe(false)
  })
  it('Lesefehler nach bekanntem Wert: der zuletzt bekannte gilt', async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify([{ externe_dienste: { autodesk: true } }]), { status: 200 })).mockResolvedValue(new Response('boom', { status: 500 }))
    vi.stubGlobal('fetch', f)
    const s = await lade()
    expect(await s.externerDienstAktiv('autodesk')).toBe(true)
    s.externeDiensteCacheLeeren()
    expect(await s.externerDienstAktiv('autodesk')).toBe(true)
  })
  it('ohne Datenbankzugang: an', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    expect(await (await lade()).externerDienstAktiv('google_karten')).toBe(true)
  })
})
