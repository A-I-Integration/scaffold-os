import { describe, it, expect } from 'vitest'
import { genehmigungBetreff, genehmigungText, pruefeDokumentAnhaenge, MAX_DOKUMENTE, MAX_DOKUMENT_BYTES } from '@/lib/genehmigung-anfrage'

describe('Genehmigung anfragen', () => {
  it('Betreff nennt das Bauvorhaben, ohne Namen bleibt er allgemein', () => {
    expect(genehmigungBetreff('Neubau Hauptstr. 5')).toBe('Anfrage Genehmigung: Neubau Hauptstr. 5')
    expect(genehmigungBetreff('')).toBe('Anfrage Genehmigung')
  })
  it('Text enthält Vorhaben, Adresse und gewählte Art', () => {
    const t = genehmigungText({ projektName: 'Neubau', adresse: 'Hauptstr. 5, Ahaus', art: 'verkehrsanordnung' })
    expect(t).toContain('„Neubau“ (Hauptstr. 5, Ahaus)')
    expect(t).toContain('Verkehrsrechtliche Anordnung')
    expect(t).toContain('Angebot')
  })
  it('Text kommt ohne Namen und Adresse aus', () => {
    expect(genehmigungText({ art: 'halteverbot' })).toContain('für ein Bauvorhaben')
  })
  it('Dokumente: Anzahl, gesperrte Typen, leer, Größe', () => {
    expect(pruefeDokumentAnhaenge([{ name: 'a.pdf', bytes: 1000 }])).toBeNull()
    expect(pruefeDokumentAnhaenge(Array.from({ length: MAX_DOKUMENTE + 1 }, (_, i) => ({ name: `a${i}.pdf`, bytes: 1 })))).toMatch(/höchstens/)
    expect(pruefeDokumentAnhaenge([{ name: 'x.exe', bytes: 10 }])).toMatch(/gesperrt/)
    expect(pruefeDokumentAnhaenge([{ name: 'a.pdf', bytes: 0 }])).toMatch(/leer/)
    expect(pruefeDokumentAnhaenge([{ name: 'a.pdf', bytes: MAX_DOKUMENT_BYTES }, { name: 'b.pdf', bytes: 1 }])).toMatch(/zu groß/)
  })
})
