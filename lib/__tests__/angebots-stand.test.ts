import { describe, it, expect } from 'vitest'
import { angebotsStand } from '../auftragsliste'

const L = { erstellt: 'Angebot erstellt', versendet: 'Angebot versendet', angenommen: 'Angebot angenommen' }
describe('Stand des Angebots auf der Kundenseite', () => {
  it('ohne Angebot: null', () => { expect(angebotsStand(undefined, undefined, L)).toBeNull(); expect(angebotsStand('', null, L)).toBeNull() })
  it('Status aus dem Aufmaß hat Vorrang', () => { expect(angebotsStand('versendet', { id: 'a', status: 'entwurf', nummer: 'A-1' }, L)).toBe('Angebot versendet') })
  it('unbekannter Status wird unverändert gezeigt', () => { expect(angebotsStand('xyz', null, L)).toBe('xyz') })
  it('freies Angebot ohne Aufmaß-Status zählt als Angebot', () => {
    expect(angebotsStand(undefined, { id: 'a', status: 'entwurf', nummer: 'A-1' }, L)).toBe('Freies Angebot erstellt (A-1)')
    expect(angebotsStand(undefined, { id: 'a', status: 'versendet', nummer: 'A-2' }, L)).toBe('Angebot versendet (A-2)')
    expect(angebotsStand(undefined, { id: 'a', status: 'angenommen' }, L)).toBe('Angebot angenommen')
  })
})
