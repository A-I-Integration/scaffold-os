import { describe, it, expect } from 'vitest'
import { dateiErlaubt, dateienAnhaengen, dateienAusDrop } from '@/lib/datei-ablage'

const f = (name: string, size = 10, type = '') => ({ name, size, type })

describe('Dateien per Drag and Drop ablegen', () => {
  it('erlaubt nach Endung, Typ und Typgruppe, wie das accept des Dateifelds', () => {
    const accept = 'application/pdf,.pdf,.doc,.docx,image/*'
    expect(dateiErlaubt(f('Plan.PDF'), accept)).toBe(true)
    expect(dateiErlaubt(f('scan', 10, 'application/pdf'), accept)).toBe(true)
    expect(dateiErlaubt(f('foto.heic', 10, 'image/heic'), accept)).toBe(true)
    expect(dateiErlaubt(f('tabelle.xlsx', 10, 'application/vnd.ms-excel'), accept)).toBe(false)
    expect(dateiErlaubt(f('egal.zip'), '')).toBe(true)
  })
  it('hängt nur erlaubte Dateien an, lässt Dubletten weg und hält die Höchstzahl', () => {
    const r = dateienAnhaengen([f('a.pdf', 1)], [f('a.pdf', 1), f('b.pdf', 2), f('c.txt', 3), f('d.pdf', 4)], 'application/pdf,.pdf', 2)
    expect(r.dateien.map((d) => d.name)).toEqual(['a.pdf', 'b.pdf'])
    expect(r.abgelehnt).toEqual(['c.txt'])
    expect(r.zuViele).toBe(1)
  })
  it('liest Dateien aus dem Drop, Ordner und Text werden übergangen', () => {
    const a = new File(['x'], 'a.pdf'); const b = new File(['y'], 'b.pdf')
    const items = [{ kind: 'string', getAsFile: () => null }, { kind: 'file', getAsFile: () => a }, { kind: 'file', getAsFile: () => b }]
    expect(dateienAusDrop({ items, files: null })).toEqual([a, b])
    expect(dateienAusDrop({ files: [a], items: null })).toEqual([a])
    expect(dateienAusDrop(null)).toEqual([])
  })
})
