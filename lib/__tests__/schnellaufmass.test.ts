import { describe, it, expect } from 'vitest'
import { leseZeilen, mengeVon, pruefeZeilen, rechenweg, summeFlaeche, zuAngebotsPositionen } from '@/lib/schnellaufmass'
import { bereinigePositionen } from '@/lib/freies-angebot'

describe('Aufmaß als Positionsliste', () => {
  const roh = [
    { text: 'Fassadengerüst Nord', art: 'flaeche', laenge: '20,5', hoehe: '8', anzahl: '' },
    { text: 'Fassadengerüst Giebel', art: 'flaeche', laenge: 10, hoehe: 6, anzahl: 2 },
    { text: 'Konsole 0,30 m', art: 'laenge', laenge: '28,5', anzahl: '5' },
    { text: 'Treppenturm', art: 'stueck', anzahl: '1' },
    { text: 'Auf- und Abbau Fahrgerüst', art: 'pauschal' },
    { text: '', art: 'flaeche' },
  ]
  it('rechnet die Menge je Art und lässt leere Zeilen weg', () => {
    const z = leseZeilen(roh)
    expect(z).toHaveLength(5)
    expect(z.map(mengeVon)).toEqual([164, 120, 142.5, 1, 1])
    expect(summeFlaeche(z)).toBe(284)
  })
  it('zeigt den Rechenweg nur, wo gerechnet wurde', () => {
    const z = leseZeilen(roh)
    expect(z.map(rechenweg)).toEqual(['20,50 m × 8,00 m', '2 × 10,00 m × 6,00 m', '5 × 28,50 m', '', ''])
  })
  it('meldet die erste Lücke', () => {
    expect(pruefeZeilen([])).toBe('Bitte mindestens eine Position eintragen.')
    expect(pruefeZeilen(leseZeilen([{ text: 'Gerüst', art: 'flaeche', laenge: 5 }]))).toBe('Zeile 1: Länge oder Höhe fehlt.')
    expect(pruefeZeilen(leseZeilen([{ text: '', art: 'stueck', anzahl: 2 }]))).toBe('Zeile 1: Bitte die Leistung beschreiben.')
    expect(pruefeZeilen(leseZeilen(roh))).toBe('')
  })
  it('übergibt Menge und Einheit ans Angebot, der Preis bleibt offen; das Angebot nimmt die Positionen an', () => {
    const p = zuAngebotsPositionen(leseZeilen(roh))
    expect(p[0]).toEqual({ text: 'Fassadengerüst Nord\n20,50 m × 8,00 m', menge: 164, einheit: 'm²', ep: 0, eventual: false })
    expect(p[4]).toMatchObject({ text: 'Auf- und Abbau Fahrgerüst', menge: 1, einheit: 'Psch.' })
    const b = bereinigePositionen(p)
    expect(b.ok && b.positionen.length).toBe(5)
  })
  it('liest die gespeicherte Form und übersteht beschädigte Daten', () => {
    expect(leseZeilen({ zeilen: [{ text: 'A', art: 'stueck', anzahl: 3 }] })).toHaveLength(1)
    expect(leseZeilen('kaputt')).toEqual([])
    expect(leseZeilen([{ text: 'A', art: 'unbekannt', laenge: -5, hoehe: 'x' }])[0]).toMatchObject({ art: 'flaeche', laenge: null, hoehe: null })
  })
})

import { filtereAutosaveData } from '@/lib/aufmass-autosave-regeln'
describe('Positionsliste beim stillen Speichern', () => {
  it('wird durchgelassen und dabei geprüft; anderes bleibt verworfen', () => {
    const r = filtereAutosaveData({ schnellaufmass: { zeilen: [{ text: 'A', art: 'stueck', anzahl: 2, fremd: 'x' }, {}] }, angebotsStatus: 'angenommen' })
    expect(r).toEqual({ schnellaufmass: { zeilen: [{ text: 'A', art: 'stueck', laenge: null, hoehe: null, anzahl: 2 }] } })
  })
})
