import { describe, it, expect } from 'vitest'
import { parsePreis, katalogAusTabelle, istDoppelt, katalogAlsPosition, KATALOG_VORLAGE, normalisiereKatalog, normalisiereEinheit, schlageKategorieVor } from '@/lib/leistungskatalog'

describe('parsePreis', () => {
  it('deutsche und englische Schreibweise, Euro, leer', () => {
    expect(parsePreis('8,50')).toBe(8.5); expect(parsePreis('1.234,50 €')).toBe(1234.5); expect(parsePreis('8.5')).toBe(8.5); expect(parsePreis(12)).toBe(12)
    expect(parsePreis('')).toBeNull(); expect(parsePreis('nach Aufwand')).toBeNull(); expect(parsePreis('auf Anfrage')).toBeNull(); expect(parsePreis('-3')).toBeNull()
  })
})
describe('katalogAusTabelle', () => {
  it('erkennt Spalten mit anderen Namen, übernimmt Kategorie nach unten, überspringt leere Zeilen', () => {
    const r = katalogAusTabelle([['Titel', 'Leistungsbezeichnung', 'EH', 'EP'], ['Fassade', 'Aufbau', 'm²', '8,50'], ['', 'Abbau', 'm²', '4,20'], ['', '', '', ''], ['Zusatz', 'Treppenturm', 'Stück', 'auf Anfrage']])
    expect(r.eintraege).toHaveLength(3)
    expect(r.eintraege[0]).toMatchObject({ kategorie: 'Fassade', bezeichnung: 'Aufbau', einheit: 'm²', preis: 8.5 })
    expect(r.eintraege[1].kategorie).toBe('Fassade')
    expect(r.eintraege[2]).toMatchObject({ kategorie: 'Zusatz', preis: null })
    expect(r.hinweise.join(' ')).toContain('ohne Preis')
  })
  it('ohne Bezeichnungsspalte: keine Einträge und klare Meldung', () => {
    const r = katalogAusTabelle([['A', 'B'], ['x', 'y']])
    expect(r.eintraege).toEqual([]); expect(r.hinweise[0]).toContain('Leistung')
  })
})
describe('Rest', () => {
  it('Vorlage ohne erfundene Preise, Dubletten, Position', () => {
    expect(KATALOG_VORLAGE.every((e) => e.preis === null)).toBe(true)
    expect(istDoppelt({ bezeichnung: ' Gerüst  abbauen', einheit: 'M²' }, KATALOG_VORLAGE)).toBe(true)
    expect(katalogAlsPosition({ kategorie: '', bezeichnung: 'X', einheit: 'm²', preis: null }, 3)).toEqual({ bezeichnung: 'X', menge: 3, einheit: 'm²', einzelpreis: 0 })
    expect(normalisiereKatalog([{ bezeichnung: 'A', preis: '2.5' }, { bezeichnung: '' }])).toHaveLength(1)
  })
})

describe('Import aus Warenwirtschaft (Kurztext, mehrzeilig, uneinheitliche Einheiten)', () => {
  const kopf = ['Suchbegriff', 'Leistungs-Nr.', 'Kurztext', 'Katalogtyp', 'Einheit', 'Rohstoff-Basispreis']
  it('Kurztext ist die Bezeichnung: erste Zeile = Bezeichnung, Rest = Beschreibung, Leerzeichen zusammengezogen', () => {
    const r = katalogAusTabelle([kopf,
      ['Abstützen', '', 'Abstützen des Gerüstes\nfreistehende Gerüststellung.\nBitte Platzbedarf beachten', 'Leistung', 'm²', 0],
      ['LV', '8451000', 'LV-Mischstundensatz                  -BW', 'Leistung', 'Std.', 0],
    ])
    expect(r.eintraege[0]).toMatchObject({ bezeichnung: 'Abstützen des Gerüstes', beschreibung: 'freistehende Gerüststellung.\nBitte Platzbedarf beachten', einheit: 'm²', preis: null })
    expect(r.eintraege[1].bezeichnung).toBe('LV-Mischstundensatz -BW')
    expect(r.hinweise.join(' ')).toContain('mehrere Textzeilen')
  })
  it('Preise aus „Rohstoff-Basispreis“ (0) werden nicht als Preis gelesen', () => {
    const r = katalogAusTabelle([kopf, ['A', '', 'Bauzaun', 'Leistung', 'LFM', 0]])
    expect(r.eintraege[0].preis).toBeNull()
  })
  it('Einheiten: gleiche Schreibweisen vereinheitlicht, Unbekanntes unverändert, leer = Stk. mit Hinweis', () => {
    expect(['Stck', 'STK', 'Stk ', 'Stück', 'Stk.'].map(normalisiereEinheit)).toEqual(['Stk.', 'Stk.', 'Stk.', 'Stk.', 'Stk.'])
    expect(['qm', 'm2', 'M²', 'Std', 'Psch', 'LFM', 'Meter'].map(normalisiereEinheit)).toEqual(['m²', 'm²', 'm²', 'Std.', 'Pauschale', 'lfm', 'm'])
    expect(normalisiereEinheit('stgm')).toBe('stgm')
    const r = katalogAusTabelle([kopf, ['A', '', 'Planen', 'Leistung', '', 0]])
    expect(r.eintraege[0].einheit).toBe('Stk.')
    expect(r.hinweise.join(' ')).toContain('ohne Einheit')
  })
  it('Doppelte in der Datei werden einmal übernommen', () => {
    const r = katalogAusTabelle([kopf, ['A', '', 'Bauzaun', 'L', 'LFM', 0], ['B', '', 'Bauzaun', 'L', 'lfm', 0]])
    expect(r.eintraege).toHaveLength(1); expect(r.uebersprungen).toBe(1)
  })
  it('Kategorie wird nur vorgeschlagen, wenn die Datei keine hat; mit Kategoriespalte gilt diese', () => {
    expect(schlageKategorieVor('Treppenturm - 4 Wochen')).toBe('Treppen und Leitern')
    expect(schlageKategorieVor('Gerüstbaumonteur')).toBe('Stundensätze und Personal')
    expect(schlageKategorieVor('Fußgängertunnel')).toBe('')
    expect(katalogAusTabelle([kopf, ['A', '', 'Konsole 1,09', 'L', 'LFM', 0]]).eintraege[0].kategorie).toBe('Konsolen, Träger und Schutz')
    const mit = katalogAusTabelle([['Kategorie', 'Leistung', 'Einheit'], ['Meine Gruppe', 'Konsole 1,09', 'lfm']])
    expect(mit.eintraege[0].kategorie).toBe('Meine Gruppe')
  })
})

describe('Freitext beim Einfügen', () => {
  it('Katalogeintrag mit Freitext-Häkchen: bleibt beim Lesen erhalten und kennzeichnet die Position', () => {
    const [e] = normalisiereKatalog([{ id: 'a', bezeichnung: 'Sondernutzung Stadt Trier', einheit: 'Stck', preis: null, freitext: true }])
    expect(e.freitext).toBe(true)
    expect(katalogAlsPosition(e, 1)).toMatchObject({ bezeichnung: 'Sondernutzung Stadt Trier', freitext: true })
  })
  it('ohne Häkchen kein Freitext-Kennzeichen, auch wenn die Spalte fehlt oder falsch befüllt ist', () => {
    for (const roh of [{}, { freitext: false }, { freitext: 'ja' }, { freitext: null }]) {
      const [e] = normalisiereKatalog([{ bezeichnung: 'Aufbau', einheit: 'm²', preis: 8, ...roh }])
      expect(e.freitext).toBeUndefined()
      expect(katalogAlsPosition(e)).not.toHaveProperty('freitext')
    }
  })
})

describe('Leistungs-Nr. als Artikelnummer', () => {
  const kopf = ['Suchbegriff', 'Leistungs-Nr.', 'Kurztext', 'Einheit']
  it('liest „Leistungs-Nr.“ als Artikelnummer, ignoriert Herkunftsvermerke und Leerwerte', () => {
    const r = katalogAusTabelle([kopf, ['a', '00450', 'Bauzaun', 'LFM'], ['b', 'Optimus', 'Arbeitsbühne', 'Stk'], ['c', '', 'Planen', 'm²'], ['d', 21054766, 'Absperrung', 'Meter']])
    expect(r.eintraege.map((e) => e.artikelnummer)).toEqual(['00450', undefined, undefined, '21054766'])
  })
})

