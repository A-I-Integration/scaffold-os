import { describe, it, expect } from 'vitest'
import { entferntHinweis, gueltigeAuswahl } from '../entfernt-hinweis'

describe('Rückmeldung nach dem Entfernen', () => {
  it('nichts entfernt: kein Hinweis', () => {
    expect(entferntHinweis({})).toBeNull()
    expect(entferntHinweis({ kopien: 0, gesetzt: 0, berechnet: 0 })).toBeNull()
    expect(entferntHinweis({ berechnet: -3 })).toBeNull()
  })
  it('ein berechnetes Bauteil: entfernt, beide Wege zurück', () => {
    expect(entferntHinweis({ berechnet: 1 })).toBe('1 Bauteil entfernt · „Rückgängig“ oder „Entferntes zurück“ holt es wieder')
  })
  it('mehrere berechnete (z. B. ganzer Treppenturm): Mehrzahl', () => {
    expect(entferntHinweis({ berechnet: 14 })).toBe('14 Bauteile entfernt · „Rückgängig“ oder „Entferntes zurück“ holt sie wieder')
  })
  it('von Hand gesetztes Teil oder Kopie: gelöscht, nur „Rückgängig“', () => {
    expect(entferntHinweis({ gesetzt: 1 })).toBe('1 Bauteil gelöscht · „Rückgängig“ holt es wieder')
    expect(entferntHinweis({ kopien: 2 })).toBe('2 Bauteile gelöscht · „Rückgängig“ holt sie wieder')
  })
  it('gemischte Auswahl: Summe, gelöscht, beide Wege', () => {
    expect(entferntHinweis({ kopien: 1, gesetzt: 2, berechnet: 3 })).toBe('6 Bauteile gelöscht · „Rückgängig“ oder „Entferntes zurück“ holt sie wieder')
  })
})

describe('Auswahl, die es nicht mehr gibt', () => {
  const ids = ['frame-1', 'deck-2', 'kopie-9']
  it('vorhandenes Bauteil bleibt gewählt', () => { expect(gueltigeAuswahl('deck-2', ids)).toBe('deck-2') })
  it('verschwundenes Bauteil (Kopie nach Rückgängig) gilt als nicht gewählt', () => { expect(gueltigeAuswahl('kopie-10', ids)).toBeNull() })
  it('ohne Auswahl oder ohne Modell bleibt es, wie es ist', () => {
    expect(gueltigeAuswahl(null, ids)).toBeNull()
    expect(gueltigeAuswahl('frame-1', null)).toBe('frame-1')
  })
})
