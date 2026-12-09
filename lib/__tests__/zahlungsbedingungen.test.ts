import { describe, it, expect } from 'vitest'
import { erstelleZahlungstext, pruefeZahlungsbedingungen, STANDARD_TEXT } from '../zahlungsbedingungen'

describe('Zahlungsbedingungen', () => {
  it('setzt Platzhalter ein; unbekannte bleiben stehen', () => {
    const t = erstelleZahlungstext('Bis zum {faelligkeit} ({rechnungsnummer}) · {irgendwas}', { faelligkeit: '23.12.2026', rechnungsnummer: 'RE-2026-0001' })
    expect(t).toBe('Bis zum 23.12.2026 (RE-2026-0001) · {irgendwas}')
  })
  it('leere Vorlage ergibt den Standardtext', () => {
    expect(erstelleZahlungstext('', { faelligkeit: '23.12.2026', rechnungsnummer: 'RE-1' })).toBe(STANDARD_TEXT.replace('{faelligkeit}', '23.12.2026').replace('{rechnungsnummer}', 'RE-1'))
    expect(erstelleZahlungstext(null, {})).toContain('{faelligkeit}')
  })
  it('Skonto-Platzhalter werden ersetzt', () => {
    expect(erstelleZahlungstext('{skonto_prozent} % bei Zahlung in {skonto_tage} Tagen', { skontoProzent: '2', skontoTage: '7' })).toBe('2 % bei Zahlung in 7 Tagen')
  })
  it('Validierung: Zielfrist 0–120, Skonto 0–20 %, Frist 0–60', () => {
    expect(pruefeZahlungsbedingungen({ zielTage: 14 })).toBeNull()
    expect(pruefeZahlungsbedingungen({ zielTage: -1 })).toContain('Zahlungsziel')
    expect(pruefeZahlungsbedingungen({ zielTage: 200 })).toContain('Zahlungsziel')
    expect(pruefeZahlungsbedingungen({ skontoProzent: 30 })).toContain('Skonto-Satz')
    expect(pruefeZahlungsbedingungen({ skontoTage: 90 })).toContain('Skonto-Frist')
    expect(pruefeZahlungsbedingungen({ text: 'x'.repeat(2001) })).toContain('zu lang')
  })
})
