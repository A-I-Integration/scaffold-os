import { describe, it, expect } from 'vitest'
import { fassungsPosten, leseFassungen, aktuellerStand, mitNeuerFassung, vergleicheAngebote, FASSUNGEN_MAX, type AngebotBetraege } from '../angebot-fassungen'

const b = (o: Partial<AngebotBetraege> = {}): AngebotBetraege => ({ basis: 10000, mieteBetrag: 0, nachtragBetrag: 0, statikBetrag: 0, kranBetrag: 0, fahrtBetrag: 0, zusatzBetrag: 0, zulagenSichtbarBetrag: 0, rabattBetrag: 0, endpreis: 10000, ...o })
const stand = (o: Partial<AngebotBetraege> = {}) => { const bb = b(o); return aktuellerStand({ betraege: bb, netto: bb.endpreis, flaecheM2: 250, preisbasis: 'ki' }) }

describe('Angebots-Fassungen', () => {
  it('Posten: nur mit Betrag, Grundpreis immer, Rabatt negativ', () => {
    const p = fassungsPosten(b({ mieteBetrag: 500, rabattBetrag: 300 }))
    expect(p.map((x) => x.schluessel)).toEqual(['basis', 'miete', 'rabatt'])
    expect(p.find((x) => x.schluessel === 'rabatt')?.betrag).toBe(-300)
    expect(fassungsPosten(b({ basis: 0, endpreis: 0 })).map((x) => x.schluessel)).toEqual(['basis'])
  })
  it('erster Versand: Fassung 1', () => {
    const f = mitNeuerFassung([], stand(), '2026-12-31', 'E-Mail')!
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ nr: 1, am: '2026-12-31', weg: 'E-Mail', netto: 10000, flaecheM2: 250 })
  })
  it('gleiches Angebot noch einmal versendet: keine neue Fassung', () => {
    const f1 = mitNeuerFassung([], stand(), '2026-12-01', 'E-Mail')!
    expect(mitNeuerFassung(f1, stand(), '2026-12-05', 'E-Mail')).toBeNull()
  })
  it('geänderte Beträge: nächste Nummer, auch bei gleichem Netto mit anderen Posten', () => {
    const f1 = mitNeuerFassung([], stand(), '2026-12-01', 'E-Mail')!
    const f2 = mitNeuerFassung(f1, stand({ basis: 11000, endpreis: 11000 }), '2026-12-10', 'E-Mail')!
    expect(f2.map((x) => x.nr)).toEqual([1, 2])
    const f3 = mitNeuerFassung(f2, stand({ basis: 10500, mieteBetrag: 500, endpreis: 11000 }), '2026-12-12', 'E-Mail')!
    expect(f3).toHaveLength(3)
  })
  it('höchstens FASSUNGEN_MAX, die ältesten fallen weg, Nummern laufen weiter', () => {
    let l = [] as ReturnType<typeof leseFassungen>
    for (let i = 1; i <= FASSUNGEN_MAX + 3; i++) l = mitNeuerFassung(l, stand({ basis: 1000 + i, endpreis: 1000 + i }), '2026-01-01', 'x')!
    expect(l).toHaveLength(FASSUNGEN_MAX)
    expect(l[l.length - 1].nr).toBe(FASSUNGEN_MAX + 3)
    expect(l[0].nr).toBe(4)
  })
  it('Vergleich: Differenz je Posten, Netto und Prozent', () => {
    const alt = { ...stand({ mieteBetrag: 500, endpreis: 10500 }), nr: 1 }
    const neu = stand({ basis: 11000, mieteBetrag: 500, statikBetrag: 200, endpreis: 11700 })
    const v = vergleicheAngebote(alt, neu)
    expect(v.differenz).toBe(1200)
    expect(v.prozent).toBe(11.4)
    expect(v.zeilen.find((z) => z.schluessel === 'basis')).toMatchObject({ alt: 10000, neu: 11000, differenz: 1000 })
    expect(v.zeilen.find((z) => z.schluessel === 'statik')).toMatchObject({ alt: 0, neu: 200, differenz: 200 })
    expect(v.zeilen.find((z) => z.schluessel === 'miete')?.differenz).toBe(0)
    expect(v.unveraendert).toBe(false)
  })
  it('Vergleich identischer Stände: unverändert', () => {
    expect(vergleicheAngebote(stand(), stand()).unveraendert).toBe(true)
    expect(vergleicheAngebote({ ...stand(), netto: 0 }, stand()).prozent).toBeNull()
  })
  it('lesen: Unlesbares wird übergangen, Reihenfolge nach Nummer', () => {
    const l = leseFassungen({ angebotFassungen: [{ nr: 2, am: '2026-02-01', weg: 'E-Mail', netto: 5, posten: [{ schluessel: 'basis', text: 'Gerüst', betrag: 5 }] }, 'x', { nr: 0 }, { nr: 1, netto: 4, posten: [{ schluessel: 'basis', text: 'Gerüst', betrag: 4 }, { foo: 1 }] }] })
    expect(l.map((x) => x.nr)).toEqual([1, 2])
    expect(l[0].posten).toHaveLength(1)
    expect(leseFassungen(null)).toEqual([])
    expect(leseFassungen({ angebotFassungen: 'kaputt' })).toEqual([])
  })
})
