import { describe, it, expect } from 'vitest'
import { leseAngebotVersand, pruefeVersand, versandText, VERSAND_WEGE } from '@/lib/angebot-versand'

describe('Angebot-Versand von Hand eintragen', () => {
  it('liest einen gültigen Eintrag aus projects.data', () => {
    expect(leseAngebotVersand({ angebotVersand: { am: '2026-12-15', weg: 'Kundenportal' } })).toEqual({ am: '2026-12-15', weg: 'Kundenportal' })
  })
  it('ungültige oder fehlende Einträge ergeben null', () => {
    expect(leseAngebotVersand(null)).toBeNull()
    expect(leseAngebotVersand({})).toBeNull()
    expect(leseAngebotVersand({ angebotVersand: 'x' })).toBeNull()
    expect(leseAngebotVersand({ angebotVersand: { am: '15.12.2026', weg: 'Post' } })).toBeNull()
    expect(leseAngebotVersand({ angebotVersand: { am: '2026-02-31', weg: 'Post' } })).toBeNull()
  })
  it('Eingabe: Datum, Zukunft und Weg werden geprüft', () => {
    expect(pruefeVersand('2026-12-15', 'Kundenportal', '2026-12-15')).toEqual({ wert: { am: '2026-12-15', weg: 'Kundenportal' } })
    expect(pruefeVersand('2026-12-14', 'Post', '2026-12-15')).toHaveProperty('wert')
    expect(pruefeVersand('2026-12-16', 'Post', '2026-12-15')).toHaveProperty('fehler')
    expect(pruefeVersand('', 'Post', '2026-12-15')).toHaveProperty('fehler')
    expect(pruefeVersand('2026-12-15', 'Brieftaube', '2026-12-15')).toHaveProperty('fehler')
    for (const w of VERSAND_WEGE) expect(pruefeVersand('2026-12-15', w, '2026-12-15')).toHaveProperty('wert')
  })
  it('Anzeigetext mit Datum und Weg', () => {
    expect(versandText({ am: '2026-12-15', weg: 'Kundenportal' })).toBe('versendet am 15.12.2026 · Kundenportal')
    expect(versandText({ am: '2026-12-15', weg: '' })).toBe('versendet am 15.12.2026')
  })
})
