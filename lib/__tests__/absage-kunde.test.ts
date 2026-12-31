import { describe, it, expect } from 'vitest'
import { absageKennzahlen, absageHinweis, absageScoreAbzug } from '../absage-kunde'
import { berechneScore } from '../kunden-score'

const nb = (grund: string, extra: Record<string, unknown> = {}) => ({ data: { nichtBeauftragt: { grund, notiz: 'x', am: '2026-01-01', ...extra } } })
const auftrag = { data: { angebotsStatus: 'angenommen' } }
const offen = { data: { angebotsStatus: 'versendet' } }

describe('Absagen je Kunde', () => {
  it('zählt Absagen und Aufträge, nicht „kein Angebot“ oder offene', () => {
    const k = absageKennzahlen([nb('absage_kunde'), nb('submission'), nb('kein_angebot'), nb('sonstiges'), auftrag, offen, null, {}])
    expect(k).toMatchObject({ absagen: 2, auftraege: 1, entschieden: 3, belastbar: true })
    expect(k.quote).toBeCloseTo(2 / 3)
  })
  it('Preisabstand-Mittel nur über vorhandene Angaben, häufigster Grund', () => {
    const k = absageKennzahlen([nb('absage_kunde', { preisabstandProzent: 8 }), nb('absage_kunde', { preisabstandProzent: 4 }), nb('submission')])
    expect(k.preisabstandMittel).toBe(6)
    expect(k.preisabstandAnzahl).toBe(2)
    expect(k.haeufigsterGrund).toMatchObject({ anzahl: 2 })
  })
  it('leer: keine Quote, nicht belastbar', () => {
    const k = absageKennzahlen([])
    expect(k.quote).toBeNull(); expect(k.belastbar).toBe(false); expect(k.haeufigsterGrund).toBeNull(); expect(k.preisabstandMittel).toBeNull()
  })
  it('Hinweis nur belastbar und mit Absagen', () => {
    expect(absageHinweis(absageKennzahlen([nb('absage_kunde'), auftraege()]))).toBeNull()
    const h = absageHinweis(absageKennzahlen([nb('absage_kunde', { preisabstandProzent: 8 }), nb('absage_kunde', { preisabstandProzent: 6 }), auftrag]))!
    expect(h).toContain('2 von 3'); expect(h).toContain('67 %'); expect(h).toContain('+7 %'); expect(h).toContain('wir waren teurer')
    expect(absageHinweis(absageKennzahlen([auftrag, auftrag, auftrag]))).toBeNull()
  })
  it('Score-Abzug: 0 / 5 / 10 nach Quote, nur belastbar', () => {
    expect(absageScoreAbzug(absageKennzahlen([nb('absage_kunde'), auftrag, auftrag]))).toBe(0)
    expect(absageScoreAbzug(absageKennzahlen([nb('absage_kunde'), nb('absage_kunde'), auftrag]))).toBe(5)
    expect(absageScoreAbzug(absageKennzahlen([nb('absage_kunde'), nb('absage_kunde'), nb('absage_kunde'), auftrag]))).toBe(10)
    expect(absageScoreAbzug(absageKennzahlen([nb('absage_kunde'), nb('absage_kunde')]))).toBe(0)
    expect(absageScoreAbzug(null)).toBe(0)
  })
  it('fließt in den Zahlungs-Score ein', () => {
    const basis = { rechnungen: 3, ueberfaellig: 0, mahnungen: 0, zahlungsdauerTage: null, offen: 0, beauftragtNetto: 0, kreditlimit: null, vorkasse: false, bewertung: null }
    expect(berechneScore(basis).score).toBe(100)
    const mit = berechneScore({ ...basis, absageAbzug: 10, absageText: 'Absagequote 75 %' })
    expect(mit.score).toBe(90)
    expect(mit.posten.find((p) => p.schluessel === 'absagen')?.abzug).toBe(10)
  })
})
function auftraege() { return auftrag }
