import { describe, it, expect } from 'vitest'
import { fuegeHinzu, ladeGewicht, leseLadeliste, zeileAusKatalog } from '@/lib/ladeliste'
import { filtereAutosaveData } from '@/lib/aufmass-autosave-regeln'
import { projektAblauf } from '@/lib/projektablauf'

describe('Ladeliste im Projekt', () => {
  it('liest Zeilen, Komma-Mengen und lässt Unvollständiges weg', () => {
    const l = leseLadeliste({ positionen: [
      { name: 'Stellrahmen 2,00 m', quantity: '24', articleNumber: '1700.200', weightKg: '18,5' },
      { name: 'Belag 3,07 m', quantity: '12,5', unit: 'Stk.' },
      { name: '', quantity: 3 }, { name: 'Ohne Menge', quantity: '' }, { name: 'Negativ', quantity: -1 },
    ] })
    expect(l).toEqual([
      { name: 'Stellrahmen 2,00 m', quantity: 24, unit: 'Stk.', articleNumber: '1700.200', weightKg: 18.5 },
      { name: 'Belag 3,07 m', quantity: 12.5, unit: 'Stk.' },
    ])
    expect(leseLadeliste('kaputt')).toEqual([])
  })
  it('rechnet das Gesamtgewicht und zählt Zeilen ohne Gewicht', () => {
    expect(ladeGewicht(leseLadeliste([{ name: 'A', quantity: 10, weightKg: 18.5 }, { name: 'B', quantity: 2 }]))).toEqual({ kg: 185, ohneGewicht: 1 })
  })
  it('übernimmt einen Katalogartikel mit Nummer, Länge und Gewicht', () => {
    expect(zeileAusKatalog({ nr: '004552', gruppe: 'KONSOLRIEGEL UT-AUFLAGE', untertitel: '', attribute: { 'Länge (m)': 3, 'Gewicht (kg)': 11.31 } }))
      .toEqual({ name: 'KONSOLRIEGEL UT-AUFLAGE · 3 m', quantity: 1, unit: 'Stk.', articleNumber: '004552', weightKg: 11.31 })
  })
  it('zählt denselben Artikel hoch statt ihn doppelt zu führen', () => {
    const a = { name: 'Rahmen', quantity: 1, articleNumber: '1' }
    expect(fuegeHinzu([a], { ...a, quantity: 2 })).toEqual([{ ...a, quantity: 3 }])
    expect(fuegeHinzu([a], { name: 'Belag', quantity: 1 })).toHaveLength(2)
  })
  it('wird beim stillen Speichern geprüft durchgelassen', () => {
    expect(filtereAutosaveData({ ladeliste: { positionen: [{ name: 'A', quantity: 2, fremd: 1 }, {}] } })).toEqual({ ladeliste: { positionen: [{ name: 'A', quantity: 2, unit: 'Stk.' }] } })
  })
  it('eine Ladeliste gilt im Projektablauf als Materialliste fürs Lager', () => {
    const a = projektAblauf({ projektId: 'p1', heute: '2026-12-11', data: { step1: { name: 'K', adresse: 'W 1' }, ladeliste: { positionen: [{ name: 'Rahmen', quantity: 10 }] } }, freiesAngebot: { id: 'a1', status: 'angenommen', abErstellt: true } })
    // die Ladeliste von Hand bleibt im Projekt (Block „Ladeliste für das Lager“)
    expect(a.aktionen[0]).toMatchObject({ text: 'Ladeliste für das Lager (Verladeliste)', href: '#cockpit-ladeliste' })
  })
})
