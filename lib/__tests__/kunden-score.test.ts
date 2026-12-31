import { describe, it, expect } from 'vitest'
import { berechneScore, type ScoreEingabe } from '../kunden-score'

const basis: ScoreEingabe = { rechnungen: 3, ueberfaellig: 0, mahnungen: 0, zahlungsdauerTage: 20, offen: 0, beauftragtNetto: 0, kreditlimit: null, vorkasse: false, bewertung: null }

describe('Zahlungs-Score', () => {
  it('ohne Auffälligkeit: 100 und grün', () => {
    expect(berechneScore(basis)).toEqual({ score: 100, ampel: 'gruen', posten: [] })
  })
  it('ohne Daten: grau, kein Score', () => {
    expect(berechneScore({ ...basis, rechnungen: 0, zahlungsdauerTage: null })).toEqual({ score: null, ampel: 'grau', posten: [] })
  })
  it('nur Bewertung C ohne Rechnungen zählt als Datenlage', () => {
    const r = berechneScore({ ...basis, rechnungen: 0, zahlungsdauerTage: null, bewertung: 'C' })
    expect(r.score).toBe(70)
    expect(r.ampel).toBe('orange')
  })
  it('überfällig und Mahnungen ziehen ab, Mahnungen sind gedeckelt', () => {
    const r = berechneScore({ ...basis, ueberfaellig: 500, offen: 5000, mahnungen: 5 })
    expect(r.posten.map((p) => p.schluessel)).toEqual(['ueberfaellig', 'mahnungen'])
    expect(r.score).toBe(100 - 20 - 30)
    expect(r.ampel).toBe('orange')
  })
  it('Zahlungsdauer in Stufen', () => {
    expect(berechneScore({ ...basis, zahlungsdauerTage: 29 }).score).toBe(100)
    expect(berechneScore({ ...basis, zahlungsdauerTage: 30 }).score).toBe(95)
    expect(berechneScore({ ...basis, zahlungsdauerTage: 60 }).score).toBe(85)
    expect(berechneScore({ ...basis, zahlungsdauerTage: 120 }).score).toBe(75)
  })
  it('Limit-Auslastung zählt offen plus beauftragt', () => {
    expect(berechneScore({ ...basis, kreditlimit: 20000, offen: 5000, beauftragtNetto: 5000 }).score).toBe(100)
    expect(berechneScore({ ...basis, kreditlimit: 20000, offen: 6000, beauftragtNetto: 10000 }).score).toBe(90)
    const r = berechneScore({ ...basis, kreditlimit: 20000, offen: 0, beauftragtNetto: 23378 })
    expect(r.score).toBe(75)
    expect(r.posten[0].text).toBe('Kreditlimit zu 117 % ausgelastet')
  })
  it('Vorkasse und alles zusammen führt zu rot, nie unter 0', () => {
    const r = berechneScore({ ...basis, ueberfaellig: 1, mahnungen: 9, zahlungsdauerTage: 100, kreditlimit: 100, offen: 1000, vorkasse: true, bewertung: 'C' })
    expect(r.score).toBe(0)
    expect(r.ampel).toBe('rot')
  })
  it('Grenzen der Ampel: 75 grün, 74 orange, 50 orange, 49 rot', () => {
    expect(berechneScore({ ...basis, ueberfaellig: 1, vorkasse: true, bewertung: 'A' }).score).toBe(65)
    expect(berechneScore({ ...basis, kreditlimit: 100, offen: 100 }).ampel).toBe('gruen')
    expect(berechneScore({ ...basis, ueberfaellig: 1, mahnungen: 3 }).score).toBe(50)
    expect(berechneScore({ ...basis, ueberfaellig: 1, mahnungen: 3 }).ampel).toBe('orange')
    expect(berechneScore({ ...basis, ueberfaellig: 1, mahnungen: 3, zahlungsdauerTage: 30 }).ampel).toBe('rot')
  })
  it('alles überfällig und hoher Betrag (Fall Kunde mit 187.346,99 € überfällig) ist rot', () => {
    const r = berechneScore({ ...basis, ueberfaellig: 187346.99, offen: 187346.99 })
    expect(r.posten.map((p) => p.schluessel)).toEqual(['ueberfaellig', 'ueberfaellig-anteil', 'ueberfaellig-betrag'])
    expect(r.score).toBe(45)
    expect(r.ampel).toBe('rot')
  })
  it('kleiner überfälliger Betrag bei großer offener Forderung bleibt nur beim Grundabzug', () => {
    const r = berechneScore({ ...basis, ueberfaellig: 500, offen: 50000 })
    expect(r.posten.map((p) => p.schluessel)).toEqual(['ueberfaellig'])
    expect(r.score).toBe(80)
  })
  it('Betragsstufen 10.000 und 50.000', () => {
    expect(berechneScore({ ...basis, ueberfaellig: 10000, offen: 100000 }).score).toBe(70)
    expect(berechneScore({ ...basis, ueberfaellig: 50000, offen: 500000 }).score).toBe(60)
  })
})
