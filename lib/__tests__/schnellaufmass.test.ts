import { describe, it, expect } from 'vitest'
import { artAusEinheit, leseZeilen, mengeVon, pruefeZeilen, rechenweg, summeFlaeche, zuAngebotsPositionen } from '@/lib/schnellaufmass'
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

import { zeilenAusFassaden } from '@/lib/schnellaufmass'
describe('Fassaden aus dem Aufmaß in die Positionsliste', () => {
  const fassaden = [
    { name: 'Hauptfassade (Seite oben im Plan 1)', laengeM: 29.71, hoeheM: 9.5 },
    { name: 'Fassade Seite rechts im Plan 1', laengeM: 6.72, hoeheM: null },
    { name: 'Rückseite', laengeM: null, hoeheM: 9.5 },
  ]
  it('legt je Fassade mit Länge eine Flächenposition an; fehlende Höhe bleibt offen', () => {
    const r = zeilenAusFassaden(fassaden, [])
    expect(r).toMatchObject({ neu: 2, ohneHoehe: 1, ohneLaenge: 1 })
    expect(r.zeilen[0]).toEqual({ text: 'Fassadengerüst Hauptfassade (Seite oben im Plan 1)', art: 'flaeche', laenge: 29.71, hoehe: 9.5, anzahl: null })
    expect(mengeVon(r.zeilen[0])).toBe(282.25)
    expect(mengeVon(r.zeilen[1])).toBeNull()
    expect(pruefeZeilen(r.zeilen)).toBe('Zeile 2: Länge oder Höhe fehlt.')
  })
  it('lässt vorhandene Zeilen stehen und legt nichts doppelt an', () => {
    const erste = zeilenAusFassaden(fassaden, leseZeilen([{ text: 'Treppenturm', art: 'stueck', anzahl: 1 }]))
    expect(erste.zeilen.map((z) => z.text)[0]).toBe('Treppenturm')
    const zweite = zeilenAusFassaden(fassaden, erste.zeilen)
    expect(zweite.neu).toBe(0)
    expect(zweite.zeilen).toHaveLength(3)
  })
})

import { setzeFehlendeHoehen } from '@/lib/schnellaufmass'
describe('Höhe für alle Positionen ohne Höhe', () => {
  const zeilen = leseZeilen([{ text: 'A', art: 'flaeche', laenge: 10 }, { text: 'B', art: 'flaeche', laenge: 5, hoehe: 4 }, { text: 'C', art: 'laenge', laenge: 20 }, { text: 'D', art: 'stueck', anzahl: 2 }])
  it('füllt nur Flächenpositionen ohne Höhe; vorhandene Höhen und andere Arten bleiben', () => {
    const r = setzeFehlendeHoehen(zeilen, 9.5)
    expect(r.gesetzt).toBe(1)
    expect(r.zeilen.map((z) => z.hoehe)).toEqual([9.5, 4, null, null])
    expect(mengeVon(r.zeilen[0])).toBe(95)
  })
  it('eine ungültige Höhe ändert nichts', () => {
    expect(setzeFehlendeHoehen(zeilen, 0)).toEqual({ zeilen, gesetzt: 0 })
    expect(setzeFehlendeHoehen(zeilen, null).gesetzt).toBe(0)
  })
  it('rechnet mit zwei Höhen (Mittelwert) und mit Kubikmetern', () => {
    const z = leseZeilen([
      { text: 'Giebelwand', art: 'flaeche', laenge: 10, hoehe: 6, hoehe2: 10 },
      { text: 'Raum', art: 'volumen', laenge: '5', breite: '4', hoehe: '3', anzahl: 2 },
      { text: 'Raum ohne Breite', art: 'volumen', laenge: 5, hoehe: 3 },
    ])
    expect(z.map(mengeVon)).toEqual([80, 120, null])
    expect(rechenweg(z[0])).toBe('10,00 m × (6,00 m + 10,00 m) / 2')
    expect(rechenweg(z[1])).toBe('2 × 5,00 m × 4,00 m × 3,00 m')
    expect(pruefeZeilen(z)).toBe('Zeile 3: Länge, Breite oder Höhe fehlt.')
    expect(zuAngebotsPositionen(z.slice(0, 2)).map((p) => p.einheit)).toEqual(['m²', 'm³'])
  })
  it('übernimmt den Preis aus dem Katalog ins Angebot und erkennt die Art an der Einheit', () => {
    const z = leseZeilen([{ text: 'Fangschutz', art: 'laenge', laenge: 20, ep: '12,5' }])
    expect(zuAngebotsPositionen(z)[0]).toMatchObject({ menge: 20, einheit: 'm', ep: 12.5 })
    expect(['m²', 'm', 'lfm', 'm³', 'Stück', 'Pauschale', 'Std.'].map(artAusEinheit)).toEqual(['flaeche', 'laenge', 'laenge', 'volumen', 'stueck', 'pauschal', 'flaeche'])
  })
})
