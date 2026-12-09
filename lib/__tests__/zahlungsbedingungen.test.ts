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

import { bedingungenDerFirma, bedingungKurz, normalisiereBedingungen, waehleBedingung } from '../zahlungsbedingungen'

describe('Mehrere Zahlungsbedingungen', () => {
  it('normalisiert: Namen Pflicht, Grenzen, eindeutige ids, genau ein Standard', () => {
    const l = normalisiereBedingungen([{ id: 'a', name: ' 14 Tage ', zielTage: 14 }, { id: 'a', name: 'Skonto', zielTage: 500, skontoProzent: 99, skontoTage: 10, standard: true }, { name: '' }, 'x', { id: 'c', name: 'Dritte', standard: true }])
    expect(l.map((b) => b.name)).toEqual(['14 Tage', 'Skonto', 'Dritte'])
    expect(new Set(l.map((b) => b.id)).size).toBe(3)
    expect(l[1]).toMatchObject({ zielTage: 120, skontoProzent: 20, skontoTage: 10 })
    expect(l.map((b) => b.standard)).toEqual([false, true, false])
    expect(normalisiereBedingungen([{ name: 'Einzige' }])[0].standard).toBe(true)
    expect(normalisiereBedingungen(null)).toEqual([])
  })
  it('ohne gespeicherte Liste: Standard aus den bisherigen Feldern', () => {
    const l = bedingungenDerFirma({ default_zahlungsziel_tage: 21, default_zahlungstext: 'T', default_skonto_prozent: 2, default_skonto_tage: 7 })
    expect(l).toEqual([{ id: 'standard', name: 'Standard', zielTage: 21, skontoProzent: 2, skontoTage: 7, text: 'T', standard: true }])
    expect(bedingungenDerFirma(null)[0].zielTage).toBe(14)
    expect(bedingungenDerFirma({ zahlungsbedingungen: [{ id: 'x', name: 'Eigene', zielTage: 30 }], default_zahlungsziel_tage: 21 })[0].name).toBe('Eigene')
  })
  it('Auswahl: nach id, sonst Standard', () => {
    const l = normalisiereBedingungen([{ id: 'a', name: 'A' }, { id: 'b', name: 'B', standard: true }])
    expect(waehleBedingung(l, 'a')?.name).toBe('A'); expect(waehleBedingung(l, 'gibtsnicht')?.name).toBe('B'); expect(waehleBedingung(l, null)?.name).toBe('B'); expect(waehleBedingung([], 'a')).toBeNull()
  })
  it('Kurzbeschreibung', () => {
    const [a, b, c] = normalisiereBedingungen([{ name: 'A', zielTage: 14 }, { name: 'B', zielTage: 30, skontoProzent: 2.5, skontoTage: 10 }, { name: 'C', zielTage: 0 }])
    expect(bedingungKurz(a)).toBe('14 Tage netto'); expect(bedingungKurz(b)).toBe('30 Tage, 2,5 % Skonto bei Zahlung in 10 Tagen'); expect(bedingungKurz(c)).toBe('sofort fällig netto')
  })
})

import { skontoAngabe } from '../zahlungsbedingungen'
describe('Skonto-Angabe', () => {
  it('rechnet Frist, Skonto und Zahlbetrag', () => {
    expect(skontoAngabe(1190, '2026-12-09', 2, 10)).toEqual({ bisIso: '2026-12-19', skontoEur: 23.8, zahlbetragEur: 1166.2, prozent: 2 })
    expect(skontoAngabe(1000, '2026-12-28', 3, 7)?.bisIso).toBe('2027-01-04')
  })
  it('ohne Skonto, ohne Frist oder bei Gutschrift: nichts', () => {
    expect(skontoAngabe(1190, '2026-12-09', 0, 10)).toBeNull(); expect(skontoAngabe(1190, '2026-12-09', 2, 0)).toBeNull(); expect(skontoAngabe(-50, '2026-12-09', 2, 10)).toBeNull(); expect(skontoAngabe(100, '', 2, 10)).toBeNull()
  })
})
