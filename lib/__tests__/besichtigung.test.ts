import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { baueBesichtigung, besichtigungenAusData, setzeBesichtigung, entferneBesichtigung, besichtigungKurz, istFotoUrl, BESICHTIGUNG_MAX_FOTOS } from '../besichtigung'
import { erzeugeBesichtigungPdf } from '../besichtigung-pdf'

const ID = '11111111-1111-4111-8111-111111111111'
const FOTO = 'https://abc.supabase.co/storage/v1/object/public/project-media/projects/p1/besichtigung/1_a.jpg'
const AM = '2026-12-21T10:00:00.000Z'

describe('Besichtigungsprotokoll', () => {
  it('baut ein Protokoll und säubert Eingaben', () => {
    const r = baueBesichtigung({ datum: '2026-12-20', ort: ' Nordfassade ', masse: [{ bezeichnung: 'Traufhöhe', wert: '8,5', einheit: 'm' }, { bezeichnung: '', wert: '' }], hinweise: 'Zufahrt eng', fotos: [{ url: FOTO, file_name: 'a.jpg', text: 'Giebel' }] }, 'Anna', AM, ID)
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.wert.id).toBe(ID); expect(r.wert.ort).toBe('Nordfassade'); expect(r.wert.masse).toHaveLength(1); expect(r.wert.von).toBe('Anna') }
  })
  it('lehnt falsches Datum, leeres Protokoll, fremde Foto-Adressen und zu viele Fotos ab', () => {
    expect(baueBesichtigung({ datum: 'gestern', ort: 'x' }, 'A', AM, ID).ok).toBe(false)
    expect(baueBesichtigung({ datum: '2026-12-20' }, 'A', AM, ID).ok).toBe(false)
    expect(baueBesichtigung({ datum: '2026-12-20', fotos: [{ url: 'https://evil.example/x.jpg' }] }, 'A', AM, ID).ok).toBe(false)
    expect(istFotoUrl('javascript:alert(1)')).toBe(false)
    expect(baueBesichtigung({ datum: '2026-12-20', ort: 'x', fotos: Array.from({ length: BESICHTIGUNG_MAX_FOTOS + 1 }, () => ({ url: FOTO })) }, 'A', AM, ID).ok).toBe(false)
  })
  it('behält eine vorhandene id beim Ändern, vergibt sonst die neue', () => {
    const alt = baueBesichtigung({ id: ID, datum: '2026-12-20', ort: 'x' }, 'A', AM, '22222222-2222-4222-8222-222222222222')
    expect(alt.ok && alt.wert.id).toBe(ID)
  })
  it('liest aus data, sortiert neueste zuerst, ersetzt und entfernt', () => {
    const a = baueBesichtigung({ datum: '2026-12-01', ort: 'A' }, 'x', AM, ID)
    const b = baueBesichtigung({ datum: '2026-12-10', ort: 'B' }, 'x', AM, '22222222-2222-4222-8222-222222222222')
    if (!a.ok || !b.ok) throw new Error('Aufbau')
    const liste = besichtigungenAusData({ besichtigungen: [a.wert, b.wert, { kaputt: true }] })
    expect(liste.map((x) => x.ort)).toEqual(['B', 'A'])
    expect(besichtigungenAusData(null)).toEqual([])
    const geaendert = setzeBesichtigung(liste, { ...a.wert, ort: 'A2' })
    expect(geaendert).toHaveLength(2)
    expect(entferneBesichtigung(geaendert, ID).map((x) => x.ort)).toEqual(['B'])
    expect(besichtigungKurz({ ...a.wert, masse: [{ bezeichnung: 'h', wert: '1', einheit: 'm' }], fotos: [] })).toContain('1 Maß')
  })
  it('erzeugt ein PDF', () => {
    const r = baueBesichtigung({ datum: '2026-12-20', ort: 'Hof', masse: [{ bezeichnung: 'Breite', wert: '12', einheit: 'm' }], hinweise: 'Test' }, 'Anna', AM, ID)
    if (!r.ok) throw new Error('Aufbau')
    expect(erzeugeBesichtigungPdf({ protokoll: r.wert, kunde: 'Muster GmbH' }).getNumberOfPages()).toBe(1)
  })
  it('Schnittstelle und Seite: Rollen, Einbindung, Ablage', () => {
    const api = readFileSync(join(process.cwd(), 'app/api/anfragen/[projektId]/besichtigung/route.ts'), 'utf8')
    expect(api.match(/pruefeRolle\(ROLLEN\.ADMIN_DISPO_BAULEITER\)/g)?.length).toBe(2)
    expect(api).toContain('besichtigungen: liste')
    const seite = readFileSync(join(process.cwd(), 'app/anfragen-angebote/[projektId]/page.tsx'), 'utf8')
    expect(seite).toContain('<BesichtigungProtokoll')
    expect(seite).toContain('besichtigungenAusData(p.project?.data)')
    const komp = readFileSync(join(process.cwd(), 'components/BesichtigungProtokoll.tsx'), 'utf8')
    expect(komp).toContain("quelle: 'besichtigung'")
  })
})
