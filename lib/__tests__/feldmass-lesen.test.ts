import { describe, it, expect } from 'vitest'
import { pruefeFeldmassAntwort, pruefeFeld, pruefeKonsole, fasseBlattZusammen, haengeBlattAn } from '../feldmass-lesen'
import { berechneFeldmass, leeresFeldmass } from '../feldmass'

const roh = {
  seiten: [
    { name: 'Straßenseite', felder: [{ breite: 1.57, hoehe: 6.2, flaeche: 9.73 }, { breite: '2,57', hoehe: '8,20', flaeche: 21.07 }, { breite: 2.57, hoehe: 6.2, flaeche: 15.99 }, { breite: 2.07, hoehe: 8.2, flaeche: null }],
      konsolen: [{ bezeichnung: 'Konsole groß', anzahl: 4, breite: 2.57, lfm: 10.28 }, { bezeichnung: 'Konsole groß', anzahl: 1, breite: 2.07, lfm: 2.07 }] },
    { name: 'Rückseite', felder: [{ breite: 'x', hoehe: 6 }, { breite: 25, hoehe: 6 }, { breite: 1.09, hoehe: 100 }], konsolen: [{ anzahl: 2.5, breite: 2.57 }] },
  ],
  hinweis: 'Zeile 3 schwer lesbar',
}

describe('Feldmaß-Antwort bereinigen', () => {
  const b = pruefeFeldmassAntwort(roh)
  it('nimmt plausible Zeilen, parst Kommazahlen, verwirft den Rest und meldet es', () => {
    expect(b.seiten.map((s) => s.name)).toEqual(['Straßenseite'])
    expect(b.seiten[0].felder).toHaveLength(4)
    expect(b.seiten[0].felder[1]).toEqual({ breite: 2.57, hoehe: 8.2, flaecheBlatt: 21.07 })
    expect(b.hinweise.join(' ')).toContain('Zeile 3 schwer lesbar')
  })
  it('Müll hinein, leeres Blatt heraus', () => {
    expect(pruefeFeldmassAntwort('hallo').seiten).toEqual([])
    expect(pruefeFeldmassAntwort(null).seiten).toEqual([])
    expect(pruefeFeldmassAntwort({ seiten: [{ name: 'A', felder: [{ breite: 'x', hoehe: 'y' }] }] }).hinweise[0]).toContain('nicht übernommen')
  })
})

describe('Gegenprobe', () => {
  const b = pruefeFeldmassAntwort(roh)
  it('erkennt abweichende Fläche (2,57 × 6,20 ist 15,93, nicht 15,99)', () => {
    const [f1, f2, f3, f4] = b.seiten[0].felder
    expect(pruefeFeld(f1)).toMatchObject({ berechnet: 9.73, abweichung: false, geprueft: true })
    expect(pruefeFeld(f2).abweichung).toBe(false)
    expect(pruefeFeld(f3)).toMatchObject({ berechnet: 15.93, abweichung: true })
    expect(pruefeFeld(f4)).toMatchObject({ abweichung: false, geprueft: false })
  })
  it('Konsolen: Anzahl × Breite gegen lfm', () => {
    expect(pruefeKonsole(b.seiten[0].konsolen[0])).toMatchObject({ berechnet: 10.28, abweichung: false })
    expect(pruefeKonsole({ bezeichnung: 'K', anzahl: 4, breite: 2.57, lfmBlatt: 10.5 }).abweichung).toBe(true)
  })
  it('Zusammenfassung', () => {
    expect(fasseBlattZusammen(b)).toEqual({ felder: 4, konsolen: 2, abweichend: 1, ungeprueft: 1 })
  })
})

describe('Anhängen', () => {
  const b = pruefeFeldmassAntwort(roh)
  it('hängt neue Seiten an, bestehende Eingaben bleiben', () => {
    const vorh = { ...leeresFeldmass(), seiten: [{ name: 'Straßenseite', felder: [{ breite: '2,00', hoehe: '6,00' }], konsolen: [] }] }
    const neu = haengeBlattAn(vorh, b)
    expect(neu.seiten).toHaveLength(2)
    expect(neu.seiten[0]).toEqual(vorh.seiten[0])
    expect(neu.seiten[1].name).toBe('Straßenseite (eingelesen)')
    expect(neu.seiten[1].felder[0]).toEqual({ breite: '1,57', hoehe: '6,2' })
    expect(neu.seiten[1].konsolen[0]).toEqual({ bezeichnung: 'Konsole groß', anzahl: '4', breite: '2,57' })
    expect(berechneFeldmass(neu).seiten[1].zeilen[0].flaecheM2).toBe(9.73)
  })
})
