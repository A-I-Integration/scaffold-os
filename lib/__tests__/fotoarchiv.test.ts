import { describe, it, expect } from 'vitest'
import { baueFotoliste, dekodiereBild, quelleOk } from '../fotoarchiv'

const B = 'https://x.test/storage/v1/object/public/project-media/'
const P = { p1: 'Haus A · Weg 1', p2: 'Haus B' }

describe('baueFotoliste', () => {
  it('nimmt nur Bilder und lässt Unterschriften weg', () => {
    const r = baueFotoliste({
      media: [
        { id: 'm1', project_id: 'p1', file_name: 'a.jpg', file_type: 'image/jpeg', storage_path: 'projects/p1/a.jpg', created_at: '2026-12-01T10:00:00Z' },
        { id: 'm2', project_id: 'p1', file_name: 'unterschrift.png', file_type: 'image/png', storage_path: 'projects/p1/u.png', created_at: '2026-12-02T10:00:00Z', metadata: { type: 'unterschrift' } },
        { id: 'm3', project_id: 'p1', file_name: 'v.pdf', file_type: 'application/pdf', storage_path: 'projects/p1/v.pdf', created_at: '2026-12-03T10:00:00Z' },
      ], ereignisse: [], bautagebuch: [], projekte: P, bucketUrl: B,
    })
    expect(r.fotos.map((f) => f.key)).toEqual(['d-m1'])
    expect(r.fotos[0].url).toBe(B + 'projects/p1/a.jpg')
    expect(r.fotos[0].projekt).toBe('Haus A · Weg 1')
  })
  it('liest Ereignis-Fotos mit url oder Pfad und überspringt Kaputtes', () => {
    const r = baueFotoliste({
      media: [], bautagebuch: [], projekte: P, bucketUrl: B,
      ereignisse: [{ id: 'e1', project_id: 'p2', type: 'demontage', created_at: '2026-12-05T09:00:00Z', photos: [{ url: 'https://a.test/1.jpg' }, { path: 'projects/p2/2.jpg' }, { nix: 1 }, 'text', { url: 'javascript:alert(1)' }] }],
    })
    expect(r.fotos.map((f) => f.url)).toEqual(['https://a.test/1.jpg', B + 'projects/p2/2.jpg'])
    expect(r.fotos[0].titel).toBe('Demontage')
  })
  it('macht aus foto_anzahl einzelne Bild-Adressen und begrenzt sie', () => {
    const r = baueFotoliste({ media: [], ereignisse: [], projekte: P, bucketUrl: B, bautagebuch: [{ id: 'b1', project_id: 'p1', datum: '2026-12-07', foto_anzahl: 3 }, { id: 'b2', project_id: 'p1', datum: '2026-12-06', foto_anzahl: 999 }] })
    expect(r.fotos.filter((f) => f.key.startsWith('b-b1')).map((f) => f.url)).toEqual(['/api/fotoarchiv/bild?id=b1&i=0', '/api/fotoarchiv/bild?id=b1&i=1', '/api/fotoarchiv/bild?id=b1&i=2'])
    expect(r.gesamt).toBe(28)
  })
  it('sortiert neueste zuerst, filtert nach Quelle und schneidet mit limit ab', () => {
    const e = { media: [{ id: 'm1', project_id: null, file_name: 'a', file_type: 'image/png', storage_path: 'a', created_at: '2026-12-01T10:00:00Z' }], ereignisse: [], bautagebuch: [{ id: 'b1', project_id: 'p1', datum: '2026-12-09', foto_anzahl: 2 }], projekte: P, bucketUrl: B }
    const alle = baueFotoliste(e)
    expect(alle.fotos[0].datum).toBe('2026-12-09')
    expect(alle.fotos.at(-1)?.projekt).toBe('Ohne Baustelle')
    expect(baueFotoliste({ ...e, quellen: ['dokumentation'] }).fotos).toHaveLength(1)
    const k = baueFotoliste({ ...e, limit: 1 })
    expect(k.fotos).toHaveLength(1)
    expect(k.gesamt).toBe(3)
  })
})

describe('Pläne', () => {
  const e = { ereignisse: [], bautagebuch: [], projekte: P, bucketUrl: B, media: [
    { id: 'm1', project_id: null, file_name: 'plan-x.jpg', file_type: 'image/jpeg', storage_path: 'temp/s/grundrisse/1.jpg', created_at: '2026-12-01T10:00:00Z' },
    { id: 'm2', project_id: 'p1', file_name: 'Gerüst.jpg', file_type: 'image/jpeg', storage_path: 'projects/p1/g.jpg', created_at: '2026-12-01T10:00:00Z' },
  ] }
  it('blendet Pläne standardmäßig aus und zeigt sie auf Wunsch', () => {
    expect(baueFotoliste(e).fotos.map((f) => f.key)).toEqual(['d-m2'])
    expect(baueFotoliste({ ...e, mitPlaenen: true }).fotos).toHaveLength(2)
  })
})

describe('dekodiereBild / quelleOk', () => {
  it('erlaubt nur Bild-Datenadressen', () => {
    expect(dekodiereBild('data:image/png;base64,iVBORw0KGgo=')?.typ).toBe('image/png')
    expect(dekodiereBild('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull()
    expect(dekodiereBild('data:text/html;base64,PGI+')).toBeNull()
    expect(dekodiereBild('data:image/png;base64,')).toBeNull()
    expect(dekodiereBild(5)).toBeNull()
  })
  it('prüft die Quelle', () => { expect(quelleOk('bautagebuch')).toBe(true); expect(quelleOk('x')).toBe(false) })
})
