import { describe, it, expect } from 'vitest'
import { objektartAusData, objektartText, pruefeObjektart, OBJEKTARTEN } from '@/lib/objektart'
import { projektAusManuellerAnfrage, LEERE_BAUSTELLE } from '@/lib/anfrage-neu'
import { wertAbsagenAus } from '@/lib/absage-auswertung'

describe('Objektart', () => {
  it('liest nur bekannte Werte aus data', () => {
    expect(objektartAusData({ objektart: 'gewerbe' })).toBe('gewerbe')
    expect(objektartAusData({ objektart: 'x' })).toBeNull()
    expect(objektartAusData({ objektart: null })).toBeNull()
    expect(objektartAusData(undefined)).toBeNull()
    expect(OBJEKTARTEN).toHaveLength(5)
    expect(objektartText('oeffentlich')).toBe('Öffentlich')
    expect(objektartText('')).toBe('')
  })
  it('prüft die Eingabe: leer entfernt, Unbekanntes wird abgelehnt', () => {
    expect(pruefeObjektart('')).toEqual({ ok: true, wert: null })
    expect(pruefeObjektart('wohnbau')).toEqual({ ok: true, wert: 'wohnbau' })
    expect(pruefeObjektart('hotel').ok).toBe(false)
  })
  it('neue Anfrage speichert die Objektart nur, wenn sie gültig ist', () => {
    const k = { id: 'k', name: 'X' }
    expect(projektAusManuellerAnfrage({ ...LEERE_BAUSTELLE(), adresse: 'Weg 1', objektart: 'industrie' }, k).data.objektart).toBe('industrie')
    expect(projektAusManuellerAnfrage({ ...LEERE_BAUSTELLE(), adresse: 'Weg 1', objektart: 'quatsch' }, k).data).not.toHaveProperty('objektart')
    expect(projektAusManuellerAnfrage({ ...LEERE_BAUSTELLE(), adresse: 'Weg 1' }, k).data).not.toHaveProperty('objektart')
  })
  it('Auswertung nach Objektart, fehlende zählen als „nicht angegeben“', () => {
    const nb = { grund: 'sonstiges' as const, text: 'Zu teuer', am: '2026-03-01' }
    const a = wertAbsagenAus([
      { kunde: 'A', angebotNetto: 1000, objektart: 'wohnbau', nichtBeauftragt: nb },
      { kunde: 'B', angebotNetto: 2000, objektart: 'wohnbau', nichtBeauftragt: nb },
      { kunde: 'C', angebotNetto: 500, nichtBeauftragt: nb },
    ])
    expect(a.nachObjektart).toEqual([{ schluessel: 'Wohnbau', anzahl: 2, summeNetto: 3000 }, { schluessel: 'nicht angegeben', anzahl: 1, summeNetto: 500 }])
  })
})
