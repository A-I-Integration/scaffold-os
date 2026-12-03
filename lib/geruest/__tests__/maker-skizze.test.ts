import { describe, it, expect } from 'vitest'
import { pruefeMakerSkizze, belegZahlenM } from '../maker-text'
import { makerVorlage, type MakerEingabe } from '../maker'

const MAKER_START: MakerEingabe = { systemId: 'mj-uniconnect', form: 'eckig', waende: makerVorlage('rechteck'), hoeheM: 6, breiteM: 0.73, treppe: true }

describe('Skizze → Maker', () => {
  it('Rechteck mit Beschriftungen wird übernommen', () => {
    const p = pruefeMakerSkizze({ rechteck: { laenge_m: 12, breite_m: 8 }, hoehe_m: 9, belege: ['12 m', '8 m', 'H = 9,00 m'] }, MAKER_START)
    expect(p.ok).toBe(true)
    if (p.ok) { expect(p.eingabe.waende.map((w) => w.laengeM)).toEqual([12, 8, 12, 8]); expect(p.eingabe.hoeheM).toBe(9); expect(p.belege?.length).toBe(3) }
  })
  it('eine Zahl ohne Beschriftung auf dem Bild wird abgelehnt', () => {
    const p = pruefeMakerSkizze({ rechteck: { laenge_m: 12, breite_m: 8 }, belege: ['12 m'] }, MAKER_START)
    expect(p.ok).toBe(false)
    if (!p.ok) expect(p.grund).toContain('8')
  })
  it('Zentimeter und Millimeter auf der Skizze werden als Meter erkannt', () => {
    expect(belegZahlenM(['1200 cm', '800'])).toEqual(expect.arrayContaining([12, 8]))
    const p = pruefeMakerSkizze({ rechteck: { laenge_m: 12, breite_m: 8 }, belege: ['1200 cm', '800 cm'] }, MAKER_START)
    expect(p.ok).toBe(true)
  })
  it('L-Form: sechs Seiten mit Innenecke, geschlossener Umlauf', () => {
    const seiten = [{ laenge_m: 10 }, { laenge_m: 4 }, { laenge_m: 4, ecke: 'innen' }, { laenge_m: 6 }, { laenge_m: 6 }, { laenge_m: 10 }]
    const p = pruefeMakerSkizze({ seiten, belege: ['10', '4', '6'] }, MAKER_START)
    expect(p.ok).toBe(true)
    if (p.ok) expect(p.eingabe.waende).toHaveLength(6)
  })
  it('Rückfrage der KI wird weitergereicht, kein Maß → keine Übernahme', () => {
    expect(pruefeMakerSkizze({ frage: 'Welche Seite ist die Vorderseite?' }, MAKER_START)).toEqual({ ok: false, grund: 'Welche Seite ist die Vorderseite?' })
    expect(pruefeMakerSkizze({ system_id: null }, MAKER_START).ok).toBe(false)
  })
  it('Systemwechsel ohne Beleg ist erlaubt, Höhe ohne Beleg nicht', () => {
    expect(pruefeMakerSkizze({ rechteck: { laenge_m: 5, breite_m: 5 }, hoehe_m: 7, belege: ['5 m'] }, MAKER_START).ok).toBe(false)
  })
})
