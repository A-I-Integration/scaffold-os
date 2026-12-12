import { describe, expect, it } from 'vitest'
import { bereinigePositionen } from '@/lib/materialvermietung'
import { alleMjArtikel, mjArtikelNachNr } from '@/lib/mj-katalog'
import { artikelnrWieKatalog, katalogGewichtFuerArtikelnr, katalogGewichtKg, lieferscheinAusVermietung, positionAusKatalog, teilelisteAusVermietung } from '@/lib/vermietung-lieferschein'

const pos = (sku: string, bez: string, menge: number, gewicht_kg?: number) => ({ kategorie: 'fremd' as const, inventory_id: '', sku, bezeichnung: bez, einheit: 'Stk.', menge, preismodell: 'woche' as const, einzelpreis: 0, ...(gewicht_kg ? { gewicht_kg } : {}) })

describe('Lieferschein zur Vermietung', () => {
  it('Teileliste: Gewicht je Zeile = Menge × Einzelgewicht, Gesamtgewicht, Zeilen ohne Gewicht gezählt', () => {
    const t = teilelisteAusVermietung([pos('1205285', 'FG GELÄNDER 2.85 M', 21, 3.6), pos('1250000', 'FG FEDERSTECKER', 20, 0.1), pos('', 'Bauzaun', 4)])
    expect(t.zeilen.map((z) => z.gewichtKg)).toEqual([75.6, 2, null])
    expect(t.gesamtKg).toBe(77.6)
    expect(t.ohneGewicht).toBe(1)
    expect(t.zeilen[0]).toMatchObject({ pos: 1, artikelnr: '1205285', menge: 21 })
  })
  it('Positionen ohne Menge oder Bezeichnung kommen nicht auf den Lieferschein', () => {
    expect(teilelisteAusVermietung([pos('1', 'A', 0), pos('2', '  ', 3), pos('3', 'C', 2)]).zeilen).toHaveLength(1)
  })
  it('das Gewicht bleibt beim Bereinigen der Positionen erhalten, ein ungültiges wird verworfen', () => {
    const r = bereinigePositionen([{ ...pos('1', 'A', 2, 3.6) }, { ...pos('2', 'B', 1), gewicht_kg: -4 }, { ...pos('3', 'C', 1), gewicht_kg: '0,1' }])
    expect(r[0].gewicht_kg).toBe(3.6)
    expect(r[1].gewicht_kg).toBeUndefined()
    expect(r[2].gewicht_kg).toBe(0.1)
  })
  it('Lieferschein-Daten: Nummer, Kunde, Datum, Leistung Materialvermietung, keine Preise', () => {
    const l = lieferscheinAusVermietung({ nummer: 'MV-2026-001', customer_name: 'Muster GmbH', customer_address: 'Weg 1\n12345 Ort', mietbeginn: '2026-12-14' }, { company_name: 'X' })
    expect(l.ln).toMatchObject({ ls_number: 'MV-2026-001', customer_name: 'Muster GmbH', performed_date: '2026-12-14', materials: [] })
    expect(l.leistung).toBe('Materialvermietung')
  })
  it('Katalogartikel wird Fremdmaterial mit Art.-Nr. und Gewicht, Mietpreis 0', () => {
    const a = { nr: '1250.000', untertitel: 'Federstecker', gruppe: 'Modultreppe', attribute: { 'Gewicht (kg)': 0.1, 'VPE (Stk.)': 20 } }
    expect(positionAusKatalog(a)).toMatchObject({ kategorie: 'fremd', sku: '1250.000', bezeichnung: 'Federstecker', menge: 1, einzelpreis: 0, gewicht_kg: 0.1 })
    expect(katalogGewichtKg({ attribute: { 'Gewicht (kg)': '3,6' } })).toBe(3.6)
    expect(katalogGewichtKg({ attribute: { 'Länge (m)': 2 } })).toBeUndefined()
  })
  it('Art.-Nr. aus dem Hersteller-Export wird in die Schreibweise der Preisliste gebracht', () => {
    expect(artikelnrWieKatalog('1205285')).toBe('1205.285')
    expect(artikelnrWieKatalog(' 1205.285 ')).toBe('1205.285')
    expect(artikelnrWieKatalog('ABC')).toBe('ABC')
  })
  it('Gewicht aus dem Fahrgerüst-Katalog für die Teile der Beispiel-Ladeliste (Uni Standard)', () => {
    // erwartete Werte = Einzelgewichte der Layher-Ladeliste „Uni Standard Gerüst 1401109“
    const erwartet: Record<string, number> = { '1205285': 3.6, '1208285': 4.1, '1323320': 42.5, '1359200': 6.8, '1438075': 1.6, '1439285': 5.6, '1211285': 12.2 }
    for (const [nr, kg] of Object.entries(erwartet)) expect(katalogGewichtFuerArtikelnr(nr, mjArtikelNachNr), nr).toBe(kg)
    expect(katalogGewichtFuerArtikelnr('9999999', mjArtikelNachNr)).toBeUndefined()
  })
  it('Fahrgerüst-Liste ist im Katalog, mit Preis und überwiegend Gewicht', () => {
    const f = alleMjArtikel().filter((a) => a.liste === 'layher-fahrgeruest')
    expect(f.length).toBeGreaterThan(100)
    expect(f.every((a) => a.preis > 0 && a.nr.match(/^\d{4}\.\d{3}$/))).toBe(true)
    expect(f.filter((a) => katalogGewichtKg(a)).length / f.length).toBeGreaterThan(0.9)
  })
})
