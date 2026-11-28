import { describe, it, expect } from 'vitest'
import { leseLb, lbTypVonName, blockAusPdfText, bloeckeAusGaebPositionen } from '../lb-einlesen'

const b = (text: string) => [{ text, fundstelle: 'Test' }]

describe('leseLb', () => {
  it('liest nur ausdrücklich genannte Werte mit Fundstelle', () => {
    const r = leseLb(b('Fassadengerüst, Lastklasse 3, Breitenklasse W09, Gerüsthöhe ca. 12,5 m, Traufhöhe: 9,80 m. Satteldach.'))
    const f = Object.fromEntries(r.funde.map((x) => [x.feld, x.wert]))
    expect(f).toMatchObject({ lastklasse: 3, breitenklasse: 'W09', hoehe: 12.5, traufhoehe: 9.8, dachform: 'Satteldach' })
    expect(r.funde.every((x) => x.zitat.length > 0)).toBe(true)
    expect(r.nichtGefunden).toContain('Breite/Tiefe des Gebäudes')
  })
  it('erfindet nichts bei leerem Text', () => {
    const r = leseLb(b('Allgemeine Vertragsbedingungen, Zahlung 30 Tage.'))
    expect(r.funde).toHaveLength(0)
  })
  it('uneindeutige Werte werden nicht übernommen', () => {
    const r = leseLb(b('Gerüsthöhe 8 m.\nSpäter: Gerüsthöhe 12 m.'))
    expect(r.funde.find((x) => x.feld === 'hoehe')).toBeUndefined()
    expect(r.uneindeutig[0].werte).toHaveLength(2)
  })
  it('Lastklasse außerhalb 1–6 wird ignoriert', () => {
    expect(leseLb(b('Lastklasse 9')).funde).toHaveLength(0)
  })
  it('Hausmaß liefert Länge und Breite', () => {
    const r = leseLb(b('Hausmaß 12,00 x 9,50 m'))
    expect(r.funde.map((x) => [x.feld, x.wert])).toEqual(expect.arrayContaining([['laenge', 12], ['breite', 9.5]]))
  })
  it('Länge wird aus Fläche ÷ Höhe nur als gerechnet markiert', () => {
    const r = leseLb(b('Gerüsthöhe 10 m\n01.01.0010 Fassadengerüst Arbeitsgerüst 1.250,00 m²'))
    const l = r.funde.find((x) => x.feld === 'laenge')
    expect(l?.wert).toBe(125)
    expect(l?.abgeleitet).toBe(true)
  })
  it('keine Ableitung bei mehreren Flächenpositionen', () => {
    const r = leseLb(b('Gerüsthöhe 10 m\n01.01.0010 Fassadengerüst Nord 500,00 m²\n01.01.0020 Fassadengerüst Süd 300,00 m²'))
    expect(r.funde.find((x) => x.feld === 'laenge')).toBeUndefined()
  })
  it('liest Positionen mit Menge', () => {
    const r = leseLb(b('02.03 Gerüst-Treppenturm 4,00 Stk'))
    expect(r.positionen[0]).toMatchObject({ nr: '02.03', menge: 4 })
  })
})

describe('Quellformate', () => {
  it('Dateityp', () => {
    expect(lbTypVonName('LB.PDF')).toBe('pdf')
    expect(lbTypVonName('a.x83')).toBe('gaeb')
    expect(lbTypVonName('a.xlsx')).toBe('excel')
    expect(lbTypVonName('a.docx')).toBe('unbekannt')
  })
  it('PDF-Seiten und GAEB-Positionen werden zu Blöcken', () => {
    expect(blockAusPdfText('a\fb', 'x.pdf')).toHaveLength(2)
    expect(bloeckeAusGaebPositionen([{ oz: '01.01', menge: 5, einheit: 'm²', text: 'Gerüst' }], 'x.x83')[0].text).toContain('5 m²')
  })
})
