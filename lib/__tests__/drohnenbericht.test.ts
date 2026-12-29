import { describe, it, expect } from 'vitest'
import { istDrohnenberichtTitel, istDrohnenbericht, leseBerichtKopf, berichtHinweis } from '@/lib/cad/drohnenbericht'

const TITEL = 'Vermessungsbericht Objekt Köveniger Str. 80, 56841 Traben-Trarbach, Deutschland Zusammenfassung Datum des Drohnenfluges: 08.10.2025 Berichterstellungsdatum: 10.10.2025 Gesamte Dachfläche (m²): 902,71 Steildach (m²): 547,57 Flachdach (m²): 300,80 Zertifiziert nach DIN SPEC 5452-5:2021-11'

describe('Drohnen-Vermessungsbericht', () => {
  it('erkennt den Bericht an Titel und zweitem Merkmal', () => {
    expect(istDrohnenbericht(TITEL)).toBe(true)
    expect(istDrohnenbericht('Vermessungsbericht')).toBe(false)
    expect(istDrohnenbericht('Grundriss Erdgeschoss 1:100 Gesamte Dachfläche')).toBe(false)
  })
  it('liest Flächen und Flugdatum der Titelseite', () => {
    const k = leseBerichtKopf(TITEL)
    expect(k.dachflaecheGesamtM2).toBeCloseTo(902.71, 2)
    expect(k.steildachM2).toBeCloseTo(547.57, 2)
    expect(k.flachdachM2).toBeCloseTo(300.8, 2)
    expect(k.flugDatum).toBe('08.10.2025')
  })
  it('Hinweis nennt, was fehlt, und enthält keine Namen Dritter', () => {
    const h = berichtHinweis(leseBerichtKopf(TITEL))
    expect(h).toMatch(/Traufhöhe/)
    expect(h).not.toMatch(/Hack|Airteam/i)
  })
  it('erkennt den Bericht am Dateititel, wenn die Seite keinen Text hat', () => {
    expect(istDrohnenberichtTitel('2025-10-08 -- Sachverständigen- und Pla...80, 56841 Traben-Trarbach, Deutschland')).toBe(true)
    expect(istDrohnenberichtTitel('2025-10-08 -- SachverstÃ¤ndigen- und Pla...80, 56841 Traben-Trarbach, Deutschland')).toBe(true) // so liefert pdf.js den Titel
    expect(istDrohnenberichtTitel('Grundriss EG Neubau')).toBe(false)
    expect(istDrohnenberichtTitel('2025-10-08 Grundriss EG')).toBe(false)
  })
})
