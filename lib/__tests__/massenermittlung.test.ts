import { describe, it, expect } from 'vitest'
import { masseVon, mietWerte, mietBeginn, gvhEnde, mietEnde, anzeigeZeilen, summen, leereZeile, zeilenAusAbschnitten, normalisiere, pruefHinweise, LEERER_KOPF, type Massenermittlung } from '@/lib/massenermittlung'

const kopf = { ...LEERER_KOPF, mieteEndeVorlaeufig: '2026-07-31' }

describe('masseVon', () => {
  it('multipliziert die angegebenen Maße und rundet kaufmännisch', () => {
    expect(masseVon(leereZeile('POS', { laenge: 36.5, hoehe: 8.23 }))).toBe(300.4)
  })
  it('ignoriert 0 und leere Maße', () => {
    expect(masseVon(leereZeile('POS', { stueck: 2, laenge: 10, tiefe: 0, hoehe: null }))).toBe(20)
    expect(masseVon(leereZeile('POS'))).toBe(0)
  })
  it('manuelle Masse hat Vorrang, Teilköpfe haben keine Masse', () => {
    expect(masseVon(leereZeile('POS', { laenge: 5, hoehe: 5, masseManuell: 12.345 }))).toBe(12.35)
    expect(masseVon(leereZeile('TK', { laenge: 5, hoehe: 5 }))).toBe(0)
  })
})

describe('Miete', () => {
  it('300,40 m² von 17.10.2025 bis 31.07.2026 = 41,14 Wochen → 42 → 12.616,80', () => {
    const z = leereZeile('POS', { laenge: 36.5, hoehe: 8.23, aufbau: '2025-10-17' })
    const m = mietWerte(z, kopf)!
    expect(m.dauerWochen).toBe(41.14)
    expect(m.wochen).toBe(42)
    expect(m.mietmassen).toBe(12616.8)
  })
  it('209,72 m² ab 11.12.2025 = 33,29 → 34 → 7.130,48', () => {
    const z = leereZeile('POS', { masseManuell: 209.72, aufbau: '2025-12-11' })
    const m = mietWerte(z, kopf)!
    expect(m.dauerWochen).toBe(33.29)
    expect(m.wochen).toBe(34)
    expect(m.mietmassen).toBe(7130.48)
  })
  it('Grundvorhaltung verschiebt Mietbeginn, GVH-Ende = Mietbeginn − 1', () => {
    const z = leereZeile('POS', { aufbau: '2025-10-01' })
    const k = { ...kopf, grundvorhaltungWochen: 4 }
    expect(mietBeginn(z, k)).toBe('2025-10-29')
    expect(gvhEnde(z, k)).toBe('2025-10-28')
  })
  it('Mietende: Abbau der Zeile vor endgültig vor vorläufig', () => {
    const z = leereZeile('POS', { aufbau: '2025-10-01' })
    expect(mietEnde(z, kopf)).toBe('2026-07-31')
    expect(mietEnde(z, { ...kopf, mieteEndeEndgueltig: '2026-06-30' })).toBe('2026-06-30')
    expect(mietEnde({ ...z, abbau: '2026-05-01' }, { ...kopf, mieteEndeEndgueltig: '2026-06-30' })).toBe('2026-05-01')
  })
  it('genau volle Wochen werden nicht aufgerundet', () => {
    const z = leereZeile('POS', { masseManuell: 10, aufbau: '2025-10-01', abbau: '2025-10-14' })
    expect(mietWerte(z, kopf)!.wochen).toBe(2)
  })
  it('ohne Aufbau oder Ende keine Miete', () => {
    expect(mietWerte(leereZeile('POS'), kopf)).toBeNull()
    expect(mietWerte(leereZeile('POS', { aufbau: '2025-10-01' }), LEERER_KOPF)).toBeNull()
  })
})

describe('Anzeige und Summen', () => {
  const me: Massenermittlung = {
    kopf,
    zeilen: [
      leereZeile('TK', { bauteil: 'Nordseite' }),
      leereZeile('POS', { laenge: 10, hoehe: 2, aufbau: '2025-10-01' }),
      leereZeile('POS', { laenge: 5, hoehe: 2, aufbau: '2025-10-01', abbau: '2025-10-14' }),
      leereZeile('TK', { bauteil: 'Südseite' }),
      leereZeile('POS', { laenge: 4, hoehe: 4 }),
    ],
  }
  it('Teilsumme je Gruppe', () => {
    const a = anzeigeZeilen(me)
    const ts = a.filter((x) => x.art === 'TS') as Extract<(typeof a)[number], { art: 'TS' }>[]
    expect(ts.map((t) => [t.titel, t.masse])).toEqual([['Nordseite', 30], ['Südseite', 16]])
    expect(a.map((x) => x.art)).toEqual(['TK', 'POS', 'POS', 'TS', 'TK', 'POS', 'TS'])
  })
  it('Summen Aufbau/Abbau/Gesamt', () => {
    const s = summen(me)
    expect(s).toMatchObject({ aufbau: 30, abbau: 10, gesamt: 46, positionen: 3 })
  })
  it('Prüfhinweise', () => {
    const h = pruefHinweise({ kopf: LEERER_KOPF, zeilen: [leereZeile('POS', { aufbau: '2025-10-01' })] })
    expect(h.length).toBe(2)
  })
})

describe('Übernahme und Normalisierung', () => {
  it('Abschnitte aus Aufmaß Schritt 2', () => {
    const z = zeilenAusAbschnitten([{ bezeichnung: 'Ost', laenge: '12,5', hoehe: '8' }, { bezeichnung: '', laenge: '', hoehe: '' }], 'Haus')
    expect(z).toHaveLength(1)
    expect(masseVon(z[0])).toBe(100)
  })
  it('normalisiere verträgt Müll', () => {
    expect(normalisiere(null).zeilen).toEqual([])
    const n = normalisiere({ kopf: { grundvorhaltungWochen: -3, mieteEndeVorlaeufig: 'x' }, zeilen: [{ typ: 'POS', laenge: 'abc', aufbau: '2025-13-40' }] })
    expect(n.kopf.grundvorhaltungWochen).toBe(0)
    expect(n.zeilen[0].laenge).toBeNull()
    expect(n.zeilen[0].aufbau).toBe('')
  })
})
