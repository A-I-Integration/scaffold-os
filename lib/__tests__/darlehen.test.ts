import { describe, it, expect } from 'vitest'
import { darlehenPlan, ereignisVorBeginn, darlehenStand, darlehenHinweis, pruefeDarlehen, pruefeDarlehenEreignis, type Darlehen } from '../darlehen'

const zinslos: Darlehen = { start_datum: '2026-01-15', start_betrag: 1000, zinssatz: 0, rate: 100, rate_ab: '2026-02' }

describe('Arbeitgeberdarlehen: Rechnung', () => {
  it('zinslos: Rate wird ab dem ersten Raten-Monat jeden Monat abgezogen, davor bleibt der Rest', () => {
    const p = darlehenPlan(zinslos, [], '2026-05')
    expect(p.map(z => [z.monat, z.rate, z.rest])).toEqual([['2026-01', 0, 1000], ['2026-02', 100, 900], ['2026-03', 100, 800], ['2026-04', 100, 700], ['2026-05', 100, 600]])
  })
  it('Stand heute: Restbetrag zu Beginn des aktuellen Monats', () => {
    expect(darlehenStand(zinslos, [], '2026-04-20')).toMatchObject({ restbetrag: 800, naechsteRate: 100, fertig: false })
    expect(darlehenStand(zinslos, [], '2026-01-20')).toMatchObject({ restbetrag: 1000, naechsteRate: 0 })
    expect(darlehenStand(zinslos, [], '2025-12-01').restbetrag).toBe(1000)
  })
  it('letzte Rate ist nur so hoch wie der Rest; danach abbezahlt', () => {
    const d = { ...zinslos, start_betrag: 250 }
    const p = darlehenPlan(d, [], '2026-12')
    expect(p.filter(z => z.rate > 0).map(z => z.rate)).toEqual([100, 100, 50])
    expect(p[p.length - 1].rest).toBe(0)
    expect(darlehenStand(d, [], '2026-09-01')).toMatchObject({ restbetrag: 0, fertig: true })
  })
  it('Aufstockung erhöht den Restbetrag ab ihrem Monat und erscheint sofort im Stand', () => {
    const ev = [{ art: 'aufstockung', datum: '2026-04-10', wert: 500 }]
    expect(darlehenStand(zinslos, ev, '2026-04-12').restbetrag).toBe(1300) // Stand Ende März 800 + Aufstockung 500; die April-Rate folgt am Monatsende
    expect(darlehenStand(zinslos, ev, '2026-03-12').restbetrag).toBe(900)
    expect(darlehenPlan(zinslos, ev, '2026-04').pop()).toMatchObject({ anfang: 1300, rest: 1200 })
  })
  it('Sondertilgung, neue Rate und neuer Zinssatz wirken ab ihrem Monat', () => {
    const ev = [{ art: 'sondertilgung', datum: '2026-03-01', wert: 300 }, { art: 'rate', datum: '2026-04-01', wert: 50 }]
    const p = darlehenPlan(zinslos, ev, '2026-05')
    expect(p.map(z => z.rest)).toEqual([1000, 900, 500, 450, 400])
    const z = darlehenPlan({ ...zinslos, zinssatz: 12 }, [{ art: 'zinssatz', datum: '2026-03-01', wert: 0 }], '2026-03')
    expect(z[1].zinsen).toBe(10) // Februar: 1000 * 12 % / 12
    expect(z[2].zinsen).toBe(0)
  })
  it('mit Zinssatz: Zinsen auf den Restbetrag, Tilgung = Rate minus Zinsen (Beispiel 400 €, 3,99 %, Rate 50 €)', () => {
    const d: Darlehen = { start_datum: '2026-08-31', start_betrag: 400, zinssatz: 3.99, rate: 50, rate_ab: '2026-09' }
    const p = darlehenPlan(d, [], '2026-10')
    expect(p[1]).toMatchObject({ monat: '2026-09', zinsen: 1.33, rate: 50, tilgung: 48.67, rest: 351.33 })
    expect(p[2]).toMatchObject({ monat: '2026-10', zinsen: 1.17, tilgung: 48.83, rest: 302.5 })
  })
  it('Hinweis, wenn die Rate die Zinsen nicht deckt; kein Hinweis bei normaler Rate oder ohne Rate', () => {
    expect(darlehenHinweis({ ...zinslos, zinssatz: 12, rate: 5 }, [])).toContain('nicht vollständig')
    expect(darlehenHinweis(zinslos, [])).toBeNull()
    expect(darlehenHinweis({ ...zinslos, rate: 0 }, [])).toBeNull()
  })
})

describe('Arbeitgeberdarlehen: Prüfung', () => {
  it('nimmt deutsche Zahlenschreibweise und rechnet Zinssatz/Betrag sauber', () => {
    expect(pruefeDarlehen({ start_datum: '2026-12-15', start_betrag: '1.500,50', zinssatz: '3,99', rate: '100', rate_ab: '2027-01' })).toMatchObject({ ok: true, start_betrag: 1500.5, zinssatz: 3.99, rate: 100, rate_ab: '2027-01' })
    expect(pruefeDarlehen({ start_datum: '2026-12-15', start_betrag: '500', rate_ab: '2027-01' })).toMatchObject({ ok: true, zinssatz: 0, rate: 0 })
  })
  it('lehnt Ungültiges ab', () => {
    for (const e of [
      { start_datum: 'x', start_betrag: '500', rate_ab: '2027-01' },
      { start_datum: '2026-12-15', start_betrag: '0', rate_ab: '2027-01' },
      { start_datum: '2026-12-15', start_betrag: 'abc', rate_ab: '2027-01' },
      { start_datum: '2026-12-15', start_betrag: '500', zinssatz: '40', rate_ab: '2027-01' },
      { start_datum: '2026-12-15', start_betrag: '500', rate: '-5', rate_ab: '2027-01' },
      { start_datum: '2026-12-15', start_betrag: '500', rate_ab: '2027-13' },
      { start_datum: '2026-12-15', start_betrag: '500', rate_ab: '2026-11' },
    ]) expect(pruefeDarlehen(e).ok).toBe(false)
  })
  it('Änderungen: Art, Datum nicht vor Beginn, Zinssatz in Prozent, neue Rate darf 0 sein (Pause)', () => {
    expect(pruefeDarlehenEreignis({ art: 'aufstockung', datum: '2027-02-01', wert: '300' }, '2026-12-15')).toMatchObject({ ok: true, wert: 300 })
    expect(pruefeDarlehenEreignis({ art: 'rate', datum: '2027-02-01', wert: '0' }, '2026-12-15').ok).toBe(true)
    expect(pruefeDarlehenEreignis({ art: 'aufstockung', datum: '2027-02-01', wert: '0' }, '2026-12-15').ok).toBe(false)
    expect(pruefeDarlehenEreignis({ art: 'zinssatz', datum: '2027-02-01', wert: '4,5' }, '2026-12-15')).toMatchObject({ ok: true, wert: 4.5 })
    expect(pruefeDarlehenEreignis({ art: 'aufstockung', datum: '2026-10-01', wert: '300' }, '2026-12-15').ok).toBe(false)
    expect(pruefeDarlehenEreignis({ art: 'egal', datum: '2027-02-01', wert: '300' }, '2026-12-15').ok).toBe(false)
  })
})

describe('Arbeitgeberdarlehen: Darlehen ändern', () => {
  it('neuer Beginn darf nicht nach einer eingetragenen Änderung liegen', () => {
    expect(ereignisVorBeginn('2026-12-17', [{ datum: '2027-01-01' }, { datum: '2026-12-20' }])).toBeNull()
    expect(ereignisVorBeginn('2027-02-01', [{ datum: '2027-01-15' }])).toContain('Änderung')
    expect(ereignisVorBeginn('2027-01-31', [{ datum: '2027-01-02' }])).toBeNull()
    expect(ereignisVorBeginn('2026-12-17', [])).toBeNull()
  })
  it('geänderte Rate wirkt im Plan: 1.000 € ab 12/2026 mit Rate 100 € ab 01/2027 → letzte Rate 10/2027', () => {
    const d = { start_datum: '2026-12-17', start_betrag: 1000, zinssatz: 0, rate: 100, rate_ab: '2027-01' }
    const plan = darlehenPlan(d, [], '2099-12')
    const mitRate = plan.filter(z => z.rate > 0)
    expect(mitRate).toHaveLength(10); expect(mitRate[mitRate.length - 1].monat).toBe('2027-10'); expect(mitRate[mitRate.length - 1].rest).toBe(0)
  })
})

describe('Aussetzung einer Rate', () => {
  const d = { start_datum: '2026-01-01', start_betrag: 1200, zinssatz: 0, rate: 100, rate_ab: '2026-01' }
  it('im Aussetzmonat keine Rate, Rest bleibt, Laufzeit +1 Monat', () => {
    const ohne = darlehenPlan(d, [], '2027-12').filter(z => z.rate > 0)
    const mit = darlehenPlan(d, [{ art: 'aussetzung', datum: '2026-03-15', wert: 0 }], '2027-12')
    const maerz = mit.find(z => z.monat === '2026-03')!
    expect(maerz.rate).toBe(0); expect(maerz.zinsen).toBe(0); expect(maerz.rest).toBe(maerz.anfang) // zinslos: Rest bleibt
    expect(mit.filter(z => z.rate > 0)).toHaveLength(ohne.length)
    expect(mit.filter(z => z.rate > 0).at(-1)!.monat).toBe('2027-01')
    expect(ohne.at(-1)!.monat).toBe('2026-12')
  })
  it('Zinsen laufen im Aussetzmonat weiter und werden dem Restbetrag zugeschlagen', () => {
    const z = { ...d, zinssatz: 12 }
    const mit = darlehenPlan(z, [{ art: 'aussetzung', datum: '2026-02-01', wert: 0 }], '2026-04')
    const feb = mit.find(x => x.monat === '2026-02')!
    expect(feb.rate).toBe(0); expect(feb.tilgung).toBe(0)
    expect(feb.zinsen).toBe(Math.round(feb.anfang * 0.12 / 12 * 100) / 100)
    expect(feb.rest).toBe(Math.round((feb.anfang + feb.zinsen) * 100) / 100)
    expect(mit.find(x => x.monat === '2026-03')!.anfang).toBe(feb.rest)
  })
  it('vor „erste Rate ab“ gibt es auch bei Aussetzung keine Zinsen', () => {
    const z = { ...d, zinssatz: 12, rate_ab: '2026-04' }
    const mit = darlehenPlan(z, [{ art: 'aussetzung', datum: '2026-02-01', wert: 0 }], '2026-03')
    expect(mit.find(x => x.monat === '2026-02')!.zinsen).toBe(0)
  })
  it('Prüfung: Aussetzung braucht nur ein Datum, Wert 0', () => {
    expect(pruefeDarlehenEreignis({ art: 'aussetzung', datum: '2026-03-01' }, '2026-01-01')).toMatchObject({ ok: true, art: 'aussetzung', wert: 0 })
    expect(pruefeDarlehenEreignis({ art: 'aussetzung', datum: '2025-12-01' }, '2026-01-01').ok).toBe(false)
    expect(pruefeDarlehenEreignis({ art: 'aussetzung' }, '2026-01-01').ok).toBe(false)
  })
})
