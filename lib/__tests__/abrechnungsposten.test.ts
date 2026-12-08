import { describe, it, expect } from 'vitest'
import { alsRechnungsPositionen, aufRechnungVorhanden, gebuehrAnzeige, offeneGenehmigungsgebuehren, zahlStand, postenNetto, pruefePosten, summierePosten } from '../abrechnungsposten'

describe('pruefePosten', () => {
  it('akzeptiert Mindestangaben, Standard: Menge 1, Stk., sonstiges', () => {
    const r = pruefePosten({ bezeichnung: ' Erschwernis Hanglage ', einzelpreis: '350,50' })
    expect(r.ok && r.werte).toMatchObject({ bezeichnung: 'Erschwernis Hanglage', menge: 1, einheit: 'Stk.', einzelpreis: 350.5, kategorie: 'sonstiges', bezug_invoice_id: null })
  })
  it('Kategorie, Menge mit Komma, Rechnungsbezug', () => {
    const r = pruefePosten({ bezeichnung: 'Transport', kategorie: 'baulage', menge: '2,5', einheit: 'h', einzelpreis: 80, bezug_invoice_id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' })
    expect(r.ok && r.werte).toMatchObject({ kategorie: 'baulage', menge: 2.5, einheit: 'h', bezug_invoice_id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' })
  })
  it('lehnt Fehler ab', () => {
    expect(pruefePosten({ bezeichnung: '', einzelpreis: 1 }).ok).toBe(false)
    expect(pruefePosten({ bezeichnung: 'x', einzelpreis: '' }).ok).toBe(false)
    expect(pruefePosten({ bezeichnung: 'x', einzelpreis: -1 }).ok).toBe(false)
    expect(pruefePosten({ bezeichnung: 'x', einzelpreis: 1, menge: 0 }).ok).toBe(false)
    expect(pruefePosten({ bezeichnung: 'x', einzelpreis: 1, kategorie: 'kaffee' }).ok).toBe(false)
    expect(pruefePosten({ bezeichnung: 'x', einzelpreis: 1, bezug_invoice_id: "1; drop table" }).ok).toBe(false)
  })
})

describe('Summen und Übernahme', () => {
  const l = [
    { id: 'a', bezeichnung: 'A', menge: 2, einheit: 'Stk.', einzelpreis: 10.005, status: 'offen' as const },
    { id: 'b', bezeichnung: 'B', menge: 1, einheit: 'h', einzelpreis: 100, status: 'offen' as const },
    { id: 'c', bezeichnung: 'C', menge: 1, einheit: 'h', einzelpreis: 999, status: 'abgerechnet' as const },
  ]
  it('summiert nur den gewünschten Status', () => {
    expect(postenNetto(l[0])).toBe(20.01)
    expect(summierePosten(l)).toEqual({ anzahl: 2, netto: 120.01 })
    expect(summierePosten(l, 'abgerechnet')).toEqual({ anzahl: 1, netto: 999 })
  })
  it('wandelt in Rechnungspositionen um', () => {
    expect(alsRechnungsPositionen([l[1]])).toEqual([{ bezeichnung: 'B', menge: 1, einheit: 'h', einzelpreis: 100 }])
  })
  it('nur Posten, die noch auf der Rechnung stehen, gelten als abgerechnet', () => {
    expect(aufRechnungVorhanden([{ id: 'a', bezeichnung: 'A' }, { id: 'b', bezeichnung: 'B' }], [{ bezeichnung: 'B ' }, { bezeichnung: 'Sonst' }])).toEqual(['b'])
    // gleiche Bezeichnung zweimal übernommen, nur einmal auf der Rechnung → nur einer zählt
    expect(aufRechnungVorhanden([{ id: 'a', bezeichnung: 'A' }, { id: 'a2', bezeichnung: 'A' }], [{ bezeichnung: 'A' }])).toEqual(['a'])
  })
})

describe('Genehmigungsgebühr als Posten', () => {
  const G = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
  it('Kategorie genehmigung und Bezug zur Genehmigung werden geprüft', () => {
    const r = pruefePosten({ bezeichnung: 'Genehmigungsgebühr Halteverbot', kategorie: 'genehmigung', einzelpreis: '120,00', genehmigung_id: G })
    expect(r.ok && r.werte).toMatchObject({ kategorie: 'genehmigung', einzelpreis: 120, genehmigung_id: G })
    expect(pruefePosten({ bezeichnung: 'x', einzelpreis: 1, genehmigung_id: 'kaputt' }).ok).toBe(false)
    const ohne = pruefePosten({ bezeichnung: 'x', einzelpreis: 1 })
    expect(ohne.ok && ohne.werte.genehmigung_id).toBe(null)
  })
  const p = (status: 'offen' | 'abgerechnet' | 'verworfen', created: string, nr: string | null = null) => ({ id: created, menge: 1, einzelpreis: 120, status, abgerechnet_invoice_number: nr, created_at: created })
  it('Anzeige: aktiver Posten vor verworfenem, abgerechnet mit Rechnungsnummer', () => {
    expect(gebuehrAnzeige([])).toBe(null)
    expect(gebuehrAnzeige([p('verworfen', '2026-12-01'), p('abgerechnet', '2026-12-02', 'R-2026-7')])).toMatchObject({ status: 'abgerechnet', netto: 120, rechnung_nr: 'R-2026-7' })
    expect(gebuehrAnzeige([p('verworfen', '2026-12-01')])?.status).toBe('verworfen')
  })
  it('zählt offene Genehmigungsgebühren je Baustelle', () => {
    const m = offeneGenehmigungsgebuehren([
      { project_id: 'a', kategorie: 'genehmigung', status: 'offen' }, { project_id: 'a', kategorie: 'genehmigung', status: 'offen' },
      { project_id: 'a', kategorie: 'genehmigung', status: 'abgerechnet' }, { project_id: 'a', kategorie: 'material', status: 'offen' }, { project_id: 'b', kategorie: 'genehmigung', status: 'verworfen' },
    ])
    expect(m.get('a')).toBe(2); expect(m.has('b')).toBe(false)
  })
})

describe('Weg bis zum Zahlungseingang', () => {
  it('offen → in Rechnung → bezahlt; Storno und verworfen', () => {
    expect(zahlStand({ status: 'offen' })).toBe('offen')
    expect(zahlStand({ status: 'abgerechnet', rechnung_status: 'offen' })).toBe('in_rechnung')
    expect(zahlStand({ status: 'abgerechnet', rechnung_status: 'ueberfaellig' })).toBe('in_rechnung')
    expect(zahlStand({ status: 'abgerechnet', rechnung_status: null })).toBe('in_rechnung')
    expect(zahlStand({ status: 'abgerechnet', rechnung_status: 'bezahlt' })).toBe('bezahlt')
    expect(zahlStand({ status: 'abgerechnet', rechnung_status: 'storniert' })).toBe('storniert')
    expect(zahlStand({ status: 'verworfen' })).toBe('verworfen')
  })
  it('Anzeige an der Genehmigung kennt den Zahlstand', () => {
    const a = gebuehrAnzeige([{ id: '1', menge: 1, einzelpreis: 120, status: 'abgerechnet', abgerechnet_invoice_number: 'R-7', created_at: '2026-12-01', rechnung_status: 'bezahlt' }])
    expect(a).toMatchObject({ zahlung: 'bezahlt', rechnung_nr: 'R-7' })
  })
})

import { weiterVorschlag, weiterAufschlag, KATEGORIE_LABEL as KL } from '@/lib/abrechnungsposten'
describe('Externe Rechnung an den Kunden weiterberechnen', () => {
  const EID = '11111111-2222-3333-4444-555555555555'
  it('Posten merkt sich die externe Rechnung; ohne Bezug bleibt der Schlüssel weg (alte Datenbank bleibt lauffähig)', () => {
    const mit = pruefePosten({ bezeichnung: 'Bauaufzug, Miete', einzelpreis: '1.250,00', kategorie: 'fremdleistung', eingangsrechnung_id: EID })
    expect(mit.ok && mit.werte).toMatchObject({ eingangsrechnung_id: EID, kategorie: 'fremdleistung', einzelpreis: 1250, menge: 1 })
    const ohne = pruefePosten({ bezeichnung: 'Zusatz', einzelpreis: '10' })
    expect(ohne.ok && 'eingangsrechnung_id' in ohne.werte).toBe(false)
    expect(pruefePosten({ bezeichnung: 'x', einzelpreis: '1', eingangsrechnung_id: 'abc' })).toEqual({ ok: false, fehler: 'Ungültiger Bezug zur externen Rechnung.' })
    expect(KL.fremdleistung).toBe('Weiterberechnung Fremdleistung')
  })
  it('Vorschlag: Nettobetrag der Rechnung, Bezeichnung ohne Namen des Lieferanten', () => {
    expect(weiterVorschlag({ netto: 1250, art: 'sonstiges' })).toEqual({ betrag: '1250,00', bezeichnung: 'Fremdleistung laut Aufwand' })
    expect(weiterVorschlag({ netto: 80.5, art: 'material' })).toEqual({ betrag: '80,50', bezeichnung: 'Material laut Aufwand' })
  })
  it('Aufschlag in Prozent', () => {
    expect(weiterAufschlag(1000, 1150)).toBe(15)
    expect(weiterAufschlag(1000, 1000)).toBe(0)
    expect(weiterAufschlag(1000, 900)).toBe(-10)
    expect(weiterAufschlag(0, 100)).toBeNull()
  })
})
