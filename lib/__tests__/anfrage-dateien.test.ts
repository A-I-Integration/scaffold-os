import { describe, it, expect, vi, beforeEach } from 'vitest'

const upload = vi.fn()
vi.mock('@/lib/vertrag-upload-client', () => ({ uploadVertragsdokument: (...a: unknown[]) => upload(...a) }))

import { haengeAnfrageDateienAn } from '@/lib/anfrage-neu'

const datei = (name: string) => new File(['x'], name, { type: 'application/pdf' })

describe('haengeAnfrageDateienAn', () => {
  beforeEach(() => { upload.mockReset(); vi.restoreAllMocks() })

  it('lädt jede Datei in „dokumente“ der Baustelle hoch und trägt sie als Dokument ein', async () => {
    upload.mockImplementation(async (f: File) => ({ storage_path: `projects/p1/dokumente/${f.name}`, file_name: f.name, file_type: 'application/pdf' }))
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }))
    vi.stubGlobal('fetch', fetchMock)
    const r = await haengeAnfrageDateienAn('p1', [datei('Keller.pdf'), datei('Erdgeschoss.pdf')])
    expect(r).toEqual({ ok: 2, fehlgeschlagen: [] })
    expect(upload).toHaveBeenCalledWith(expect.any(File), 'p1', 'dokumente')
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body)
    expect(body).toMatchObject({ project_id: 'p1', file_name: 'Keller.pdf', metadata: { kind: 'dokument' } })
  })

  it('meldet fehlgeschlagene Dateien, ohne die übrigen zu stoppen', async () => {
    upload.mockImplementation(async (f: File) => {
      if (f.name === 'kaputt.pdf') throw new Error('Datei zu groß')
      return { storage_path: 'p', file_name: f.name, file_type: 'application/pdf' }
    })
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) })))
    const r = await haengeAnfrageDateienAn('p1', [datei('kaputt.pdf'), datei('gut.pdf')])
    expect(r.ok).toBe(1)
    expect(r.fehlgeschlagen).toEqual([{ name: 'kaputt.pdf', grund: 'Datei zu groß' }])
  })

  it('meldet einen Fehler, wenn der Eintrag in project_media abgelehnt wird', async () => {
    upload.mockResolvedValue({ storage_path: 'p', file_name: 'a.pdf', file_type: 'application/pdf' })
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({ error: 'Keine Berechtigung' }) })))
    const r = await haengeAnfrageDateienAn('p1', [datei('a.pdf')])
    expect(r.ok).toBe(0)
    expect(r.fehlgeschlagen[0].grund).toBe('Keine Berechtigung')
  })
})
