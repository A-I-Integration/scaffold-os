import { describe, it, expect } from 'vitest'
import { faelligeVorhaltung, type Vorhaltevereinbarung } from '../vorhaltung'
import { standzeitNachberechnung } from '../miete'

// Von Hand gerechnete Beispiele: Die erwarteten Beträge stehen als Rechnung im Kommentar, nicht aus dem Code übernommen.
const basis: Vorhaltevereinbarung = { aktiv: true, beginn: '2026-03-02', freiTage: 28, intervall: 'woche', preis: 100, abrechnung: 'im_voraus', teilabbauten: [] }

describe('Handrechnung Vorhaltung', () => {
  it('Wochen, im Voraus, Teilabbau zum Intervallstart: 5×100 + 5×50 = 750', () => {
    // kostenpflichtig ab 30.03.; Wochenstarts 30.03, 06.04, 13.04, 20.04, 27.04 (100 %), 04.05, 11.05, 18.05, 25.05, 01.06 (50 %)
    const r = faelligeVorhaltung({ ...basis, teilabbauten: [{ datum: '2026-05-04', verbleibendProzent: 50, preisModus: 'anteilig' }] }, [], '2026-06-01')
    expect(r?.intervalle).toHaveLength(10)
    expect(r?.netto).toBe(750)
  })
  it('Teilabbau mitten im Intervall: dieses Intervall zählt noch voll, das nächste halb (6×100 + 4×50 = 800)', () => {
    const r = faelligeVorhaltung({ ...basis, teilabbauten: [{ datum: '2026-05-06', verbleibendProzent: 50, preisModus: 'anteilig' }] }, [], '2026-06-01')
    expect(r?.netto).toBe(800)
  })
  it('Teilabbau mit „Preis unverändert“ senkt den Preis nicht (10×100 = 1000)', () => {
    const r = faelligeVorhaltung({ ...basis, teilabbauten: [{ datum: '2026-05-04', verbleibendProzent: 50, preisModus: 'voll' }] }, [], '2026-06-01')
    expect(r?.netto).toBe(1000)
  })
  it('Schon berechnete Zeit wird nicht doppelt berechnet (Folgerechnung)', () => {
    const r1 = faelligeVorhaltung(basis, [], '2026-04-14')
    expect(r1?.intervalle).toHaveLength(3) // 30.03, 06.04, 13.04
    const r2 = faelligeVorhaltung(basis, [{ von: r1!.von, bis: r1!.bis } as never], '2026-04-28')
    expect(r2?.von).toBe(r1?.bis)
    expect(r2?.intervalle).toHaveLength(2) // 20.04, 27.04
  })
  it('Preisstufe gilt nur für Intervalle ab ihrem Datum (3×100 + 2×120 = 540)', () => {
    const r = faelligeVorhaltung({ ...basis, preisStufen: [{ ab: '2026-04-20', preis: 120 }] }, [], '2026-04-27')
    expect(r?.netto).toBe(540)
  })
  it('Nachträglich mit Abbau: angefangenes Intervall voll, danach nichts mehr (3 Wochen = 300)', () => {
    const r = faelligeVorhaltung({ ...basis, abrechnung: 'nachtraeglich', abbauDatum: '2026-04-15' }, [], '2026-05-01')
    expect(r?.netto).toBe(300)
  })
  it('Monatsintervall: 30.03, 30.04, 30.05 = 3 × 400 = 1200', () => {
    const r = faelligeVorhaltung({ ...basis, intervall: 'monat', preis: 400 }, [], '2026-06-15')
    expect(r?.netto).toBe(1200)
  })
})

describe('Handrechnung Standzeit-Nachberechnung', () => {
  it('10 Tage über → 2 Wochen; Merker auf Ende der berechneten Wochen; am Folgetag nichts neu', () => {
    const r = standzeitNachberechnung('2026-06-01', null, null, '2026-06-11')!
    expect(r.tageUeber).toBe(10); expect(r.wochen).toBe(2); expect(r.neuAbgerechnetBis).toBe('2026-06-15')
    expect(standzeitNachberechnung('2026-06-01', null, r.neuAbgerechnetBis, '2026-06-12')).toBeNull()
    expect(standzeitNachberechnung('2026-06-01', null, r.neuAbgerechnetBis, '2026-06-16')?.wochen).toBe(1)
  })
  it('Am Ende: nichts; einen Tag später: 1 Woche', () => {
    expect(standzeitNachberechnung('2026-06-01', null, null, '2026-06-01')).toBeNull()
    expect(standzeitNachberechnung('2026-06-01', null, null, '2026-06-02')?.wochen).toBe(1)
  })
  it('Verlängerung schiebt das Ende', () => {
    expect(standzeitNachberechnung('2026-06-01', '2026-06-22', null, '2026-06-20')).toBeNull()
  })
})
