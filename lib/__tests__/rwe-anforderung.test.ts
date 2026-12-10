import { describe, it, expect } from 'vitest'
import { leseAnforderung, leistungZurGeruestart, datumIso, type PdfText } from '../rwe-anforderung'

// Lage der Textteile aus der echten Anforderung „Fankel Leitschaufellager innen“ (Seite A4)
const T = (str: string, x: number, y: number): PdfText => ({ str, x, y })
const FANKEL: PdfText[] = [
  T('Anforderung Gerüstbauarbeiten', 84, 770), T('Scaffeye Bezeichnung:', 355, 700), T('Aufbaudatum', 53, 686), T('am:', 174, 686), T('.', 294, 686), T('Fankel 2026', 355, 686),
  T('Baustelle:', 53, 649), T('Zus. Gerüstausst.', 264, 649), T('Mehraufwand', 264, 625), T('Breiten:', 355, 625), T('Gerüstart:', 53, 606), T('Std.:', 264, 606), T('Lastklasse:', 355, 606),
  T('Skizze', 84, 582), T('oder/und siehe Plan bzw. Anhang:', 204, 582), T('Angefordert durch:', 53, 184), T('Angefordert am:', 297, 184), T('Sachkonto:', 53, 162), T('Kontierung:', 264, 162),
  T('Für Anforderer', 53, 149), T('Für AN', 264, 138), T('Datum:', 53, 92), T('Datum:', 264, 92),
  T('20194538', 408, 162), T('5023100000', 161, 162), T('20.10.2026', 149, 92), T('3 (2,0 kN/m²)', 458, 606), T('Elmar Kaufmann', 178, 185), T('20.10.2026', 432, 185),
  T('Bemerkung/Begründung Mehraufwand:', 53, 266), T('W06', 463, 624), T('27.10.2026', 221, 687), T('KW Fankel', 161, 649), T('Leitschaufellager innen', 133, 606),
]

describe('RWE Anforderung lesen', () => {
  it('liest alle Felder des Beispiels', () => {
    const { daten, erkannt } = leseAnforderung(FANKEL)
    expect(erkannt).toBe(true)
    expect(daten).toEqual({
      scaffeye: 'Fankel 2026', aufbaudatum: '27.10.2026', baustelle: 'KW Fankel', geruestart: 'Leitschaufellager innen', breiten: 'W06', lastklasse: '3 (2,0 kN/m²)',
      angefordert_durch: 'Elmar Kaufmann', angefordert_am: '20.10.2026', sachkonto: '5023100000', kontierung: '20194538', bemerkung: '',
    })
  })
  it('findet das Unterschriftsfeld „Für AN“', () => {
    expect(leseAnforderung(FANKEL).feld).toEqual({ fuerAnX: 264, fuerAnY: 138, datumX: 264, datumY: 92 })
  })
  it('erkennt fremde PDFs nicht und liest nichts', () => {
    const r = leseAnforderung([T('Rechnung', 10, 10), T('Summe 100,00', 10, 20)])
    expect(r.erkannt).toBe(false); expect(r.daten.kontierung).toBe('')
  })
  it('Mehraufwand und Bemerkung werden gelesen, wenn ausgefüllt', () => {
    const { daten } = leseAnforderung([...FANKEL, T('Zusätzliche Lage wegen Kabeltrasse', 60, 240)])
    expect(daten.bemerkung).toBe('Zusätzliche Lage wegen Kabeltrasse')
  })
  it('Datum nach ISO', () => { expect(datumIso('27.10.2026')).toBe('2026-10-27'); expect(datumIso('27.10.26')).toBe(''); expect(datumIso('')).toBe('') })
})

describe('Leistung zur Gerüstart', () => {
  const L = [
    { leistungstext: 'Gerüst Leitschaufellager aussen erst.' }, { leistungstext: 'Gerüst Leitschaufellager innen erst.' }, { leistungstext: 'Gerüst Laufrad erstellen' },
  ]
  it('findet genau eine passende', () => { expect(leistungZurGeruestart('Leitschaufellager innen', L)).toBe(L[1]) })
  it('rät nicht bei mehreren oder keiner', () => {
    expect(leistungZurGeruestart('Leitschaufellager', L)).toBeNull()
    expect(leistungZurGeruestart('Treppenturm', L)).toBeNull()
    expect(leistungZurGeruestart('', L)).toBeNull()
  })
})

describe('Bemerkung im selben Textstück wie die Beschriftung', () => {
  it('liest den Text hinter dem Doppelpunkt', async () => {
    const { leseAnforderung } = await import('../rwe-anforderung')
    const t = (str: string, x: number, y: number) => ({ str, x, y })
    const r = leseAnforderung([
      t('Anforderung Gerüstbauarbeiten', 84, 770),
      t('Bemerkung/Begründung Mehraufwand: Einhausen des Rollschütz.', 53, 266),
      t('Angefordert durch:', 53, 185),
    ])
    expect(r.daten.bemerkung).toBe('Einhausen des Rollschütz.')
  })
})
