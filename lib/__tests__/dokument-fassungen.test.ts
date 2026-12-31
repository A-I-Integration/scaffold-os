import { describe, it, expect } from 'vitest'
import { normalisiereDokumentName, gruppiereFassungen, fassungsSchluessel } from '../dokument-fassungen'

const d = (id: string, name: string, datum: string | null, projektId: string | null = 'p1', art = 'dokument') => ({ id, name, datum, projektId, art })
const lies = (x: ReturnType<typeof d>) => ({ projektId: x.projektId, name: x.name, datum: x.datum, art: x.art })

describe('Dokument-Fassungen', () => {
  it('Namen: Endung, Groß/Klein, (2), _v2 zählen nicht', () => {
    expect(normalisiereDokumentName('Vertrag.PDF')).toBe('vertrag')
    expect(normalisiereDokumentName('Vertrag (2).pdf')).toBe('vertrag')
    expect(normalisiereDokumentName('Vertrag_v2.pdf')).toBe('vertrag')
    expect(normalisiereDokumentName('Vertrag-V3 (2).docx')).toBe('vertrag')
    expect(normalisiereDokumentName('Vertrag 2025.pdf')).toBe('vertrag 2025')
    expect(normalisiereDokumentName('Angebot 2.pdf')).toBe('angebot 2')
  })
  it('ohne Projekt wird nicht gruppiert', () => {
    expect(fassungsSchluessel({ projektId: null, name: 'a.pdf', datum: null })).toBeNull()
    const g = gruppiereFassungen([d('1', 'a.pdf', '2026-01-01', null), d('2', 'a.pdf', '2026-02-01', null)], lies)
    expect(g).toHaveLength(2)
    expect(g.every((x) => x.fassung === 1 && x.frueher.length === 0)).toBe(true)
  })
  it('neueste Fassung oben, frühere abrufbar, Nummern stimmen', () => {
    const g = gruppiereFassungen([d('3', 'Vertrag_v3.pdf', '2026-03-01'), d('2', 'Vertrag (2).pdf', '2026-02-01'), d('1', 'Vertrag.pdf', '2026-01-01'), d('9', 'Plan.pdf', '2026-02-15')], lies)
    expect(g).toHaveLength(2)
    expect(g[0].aktuell.id).toBe('3')
    expect(g[0].fassung).toBe(3)
    expect(g[0].frueher.map((f) => [f.eintrag.id, f.fassung])).toEqual([['2', 2], ['1', 1]])
    expect(g[1].aktuell.id).toBe('9')
  })
  it('bestimmt die neueste nach Datum, nicht nach Listenplatz', () => {
    const g = gruppiereFassungen([d('a', 'x.pdf', '2026-01-01'), d('b', 'x.pdf', '2026-05-01')], lies)
    expect(g[0].aktuell.id).toBe('b')
    expect(g[0].frueher[0].eintrag.id).toBe('a')
  })
  it('ohne Datum gilt als älteste; gleiches Datum: weiter vorn in der Liste = neuer', () => {
    const g = gruppiereFassungen([d('a', 'x.pdf', null), d('b', 'x.pdf', '2026-05-01')], lies)
    expect(g[0].aktuell.id).toBe('b')
    const h = gruppiereFassungen([d('n', 'x.pdf', '2026-05-01'), d('o', 'x.pdf', '2026-05-01')], lies)
    expect(h[0].aktuell.id).toBe('n')
  })
  it('gleicher Name in anderem Projekt oder anderer Art ist ein anderes Dokument', () => {
    const g = gruppiereFassungen([d('1', 'x.pdf', '2026-01-01', 'p1'), d('2', 'x.pdf', '2026-02-01', 'p2'), d('3', 'x.pdf', '2026-03-01', 'p1', 'vertrag')], lies)
    expect(g).toHaveLength(3)
  })
})
