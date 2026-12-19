import { describe, it, expect } from 'vitest'
import { bereinigePositionen, mietTage, mietWochen, mietMonate, positionNettoCent, herstellerWertCent, pruefeVermietung, vermietungSummen, zeitFaktor } from '../materialvermietung'
const uuid = '11111111-1111-4111-8111-111111111111'

describe('Materialvermietung – reine Logik', () => {
  it('Mietzeit in Tagen, Wochen und Monaten (inklusive)', () => {
    expect(mietTage('2026-12-01', '2026-12-07')).toBe(7)
    expect(mietTage('2026-12-01', '2026-12-08')).toBe(8)
    expect(mietTage('2026-12-01', null)).toBeNull()
    expect(mietTage('2026-12-08', '2026-12-01')).toBe(0)
    expect(mietWochen(7)).toBe(1); expect(mietWochen(8)).toBe(2); expect(mietWochen(0)).toBe(0)
    expect(mietMonate(30)).toBe(1); expect(mietMonate(31)).toBe(2)
  })
  it('Zeitfaktor je Preismodell; Pauschale ist immer 1', () => {
    expect(zeitFaktor('pauschale', null)).toBe(1)
    expect(zeitFaktor('tag', 5)).toBe(5)
    expect(zeitFaktor('woche', 8)).toBe(2)
    expect(zeitFaktor('monat', 45)).toBe(2)
    expect(zeitFaktor('tag', null)).toBeNull()
  })
  it('Position Netto je Modell, Pauschale unabhängig von der Mietzeit', () => {
    expect(positionNettoCent({ menge: 20, einzelpreis: 1.2, preismodell: 'woche' }, 14)).toBe(4800)
    expect(positionNettoCent({ menge: 1, einzelpreis: 150, preismodell: 'pauschale' }, null)).toBe(15000)
    expect(positionNettoCent({ menge: 20, einzelpreis: 1.2, preismodell: 'woche' }, null)).toBeNull()
  })
  it('Vorschau-Summen zählen offene Positionen', () => {
    const t = mietTage('2026-12-01', '2026-12-14')
    const s = vermietungSummen([
      { menge: 20, einzelpreis: 1.2, preismodell: 'woche' },
      { menge: 1, einzelpreis: 150, preismodell: 'pauschale' },
    ], t, 19)
    expect(s.nettoCent).toBe(4800 + 15000)
    expect(s.ustCent).toBe(Math.round(19800 * 0.19))
    expect(s.offenePositionen).toBe(0)
    const s2 = vermietungSummen([{ menge: 20, einzelpreis: 1.2, preismodell: 'woche' }], null, 19)
    expect(s2.nettoCent).toBe(0); expect(s2.offenePositionen).toBe(1)
  })
  it('Bereinigung: unbekannte Modelle → woche, Fremdmaterial ohne SKU zulässig', () => {
    const p = bereinigePositionen([{ kategorie: 'fremd', bezeichnung: ' Werkzeug ', menge: 2, einzelpreis: '5,50', preismodell: 'blau' }])
    expect(p[0]).toMatchObject({ kategorie: 'fremd', bezeichnung: 'Werkzeug', menge: 2, einzelpreis: 5.5, preismodell: 'woche' })
    expect(bereinigePositionen(null)).toEqual([])
  })
  it('Prüfung: Kunde, Mietbeginn, Mietende nach Beginn, Lagerartikel mit UUID, keine Doppelten', () => {
    const basis = { customer_name: 'K', mietbeginn: '2026-12-01', tax_rate: 19 }
    expect(pruefeVermietung({ ...basis, positions: [] }, true)).toContain('Bitte mindestens eine Position hinzufügen.')
    expect(pruefeVermietung({ ...basis, mietende_vorgesehen: '2026-11-30', positions: [] }, false)).toContain('Das Mietende liegt vor dem Mietbeginn.')
    const doppelt = pruefeVermietung({ ...basis, positions: [
      { kategorie: 'lager', inventory_id: uuid, sku: 'X', bezeichnung: 'Rahmen', einheit: 'Stk.', menge: 20, preismodell: 'woche', einzelpreis: 1.2 },
      { kategorie: 'lager', inventory_id: uuid, sku: 'X', bezeichnung: 'Rahmen', einheit: 'Stk.', menge: 5, preismodell: 'woche', einzelpreis: 1.2 },
    ] }, true)
    expect(doppelt.some((f) => f.includes('schon in einer'))).toBe(true)
    expect(pruefeVermietung({ ...basis, positions: [
      { kategorie: 'fremd', inventory_id: '', sku: '', bezeichnung: '', einheit: '', menge: 1, preismodell: 'tag', einzelpreis: 10 },
    ] }, true)).toContain('Position 1: Bitte die Bezeichnung des Fremdmaterials eintragen.')
    expect(pruefeVermietung({ ...basis, positions: [
      { kategorie: 'lager', inventory_id: uuid, sku: 'X', bezeichnung: 'Rahmen', einheit: 'Stk.', menge: 20, preismodell: 'woche', einzelpreis: 1.2 },
    ] }, true)).toEqual([])
  })
  it('Listenanteil: 0,625 % vom Listenpreis je Woche, Rundung je Position (Beispielangebot einer Gerüstbaufirma)', () => {
    const p = (menge: number, lp: number) => ({ menge, einzelpreis: lp, preismodell: 'listenanteil' as const, satz: 0.625 })
    // eine Woche
    expect(positionNettoCent(p(11, 64.6), 7)).toBe(444)
    expect(positionNettoCent(p(6, 48.5), 7)).toBe(182)
    expect(positionNettoCent(p(2, 292.2), 7)).toBe(365)
    expect(positionNettoCent(p(16, 16.1), 7)).toBe(161)
    // 12.03.–21.12.2026 = 285 Tage = 41 Wochen (angefangene Woche zählt voll)
    const tage = mietTage('2026-03-12', '2026-12-21')
    expect(tage).toBe(285); expect(mietWochen(tage as number)).toBe(41)
    expect(positionNettoCent(p(11, 64.6), tage)).toBe(Math.round(11 * 41 * 6460 * 0.625 / 100))
    // ohne Mietende offen; ohne satz gilt der Standardsatz
    expect(positionNettoCent(p(1, 100), null)).toBeNull()
    expect(positionNettoCent({ menge: 1, einzelpreis: 100, preismodell: 'listenanteil' }, 7)).toBe(63)
  })
  it('Bereinigung Listenanteil: Satz mit Komma, ungültig → Standard, bei anderen Modellen kein Satz', () => {
    const r = bereinigePositionen([
      { kategorie: 'fremd', bezeichnung: 'A', menge: 1, einzelpreis: 10, preismodell: 'listenanteil', satz: '0,5' },
      { kategorie: 'fremd', bezeichnung: 'B', menge: 1, einzelpreis: 10, preismodell: 'listenanteil', satz: 'x' },
      { kategorie: 'fremd', bezeichnung: 'C', menge: 1, einzelpreis: 10, preismodell: 'woche', satz: 3 },
    ])
    expect(r[0].satz).toBe(0.5); expect(r[1].satz).toBe(0.625); expect(r[2].satz).toBeUndefined()
  })
})

describe('Eigener Mietzeitraum je Position', () => {
  const basis = { kategorie: 'fremd' as const, inventory_id: '', sku: '', bezeichnung: 'Bauzaun', einheit: 'Stk.', menge: 1, preismodell: 'woche' as const, einzelpreis: 10 }
  it('Summe: Positionen mit eigenem Zeitraum rechnen mit ihren Tagen', () => {
    // Angebot 14 Tage = 2 Wochen, Position B eigener Zeitraum 28 Tage = 4 Wochen
    const sum = vermietungSummen([basis, { ...basis, von: '2027-02-01', bis: '2027-02-28' }], 14, 19)
    expect(sum.nettoCent).toBe(2 * 1000 + 4 * 1000)
  })
  it('bereinigePositionen behält von und bis', () => {
    const r = bereinigePositionen([{ ...basis, von: '2027-02-01', bis: '2027-02-28' }, { ...basis, von: 'kaputt' }])
    expect(r[0]).toMatchObject({ von: '2027-02-01', bis: '2027-02-28' }); expect(r[1].von).toBeUndefined()
  })
  it('derselbe Lagerartikel darf mit verschiedenen Zeiträumen mehrfach stehen', () => {
    const id = '11111111-1111-4111-8111-111111111111'
    const l = { ...basis, kategorie: 'lager' as const, inventory_id: id }
    const ok = pruefeVermietung({ customer_name: 'X', mietbeginn: '2027-01-04', positions: [l, { ...l, von: '2027-02-01', bis: '2027-02-28' }] }, true)
    expect(ok).toEqual([])
    const doppelt = pruefeVermietung({ customer_name: 'X', mietbeginn: '2027-01-04', positions: [l, l] }, true)
    expect(doppelt.join(' ')).toContain('steht schon')
  })
  it('Ende vor Beginn wird gemeldet', () => {
    expect(pruefeVermietung({ customer_name: 'X', mietbeginn: '2027-01-04', positions: [{ ...basis, von: '2027-02-10', bis: '2027-02-01' }] }, true).join(' ')).toContain('Mietende liegt vor')
  })
})

describe('Warenwert nach Herstellerpreisliste', () => {
  it('summiert Stück × Listenpreis nur bei „% vom Listenpreis“', () => {
    expect(herstellerWertCent([
      { menge: 37, einzelpreis: 113.7, preismodell: 'listenanteil' },
      { menge: 5, einzelpreis: 86.1, preismodell: 'listenanteil' },
      { menge: 2, einzelpreis: 10, preismodell: 'woche' },
    ])).toBe(Math.round(37 * 11370) + Math.round(5 * 8610))
  })
  it('ohne Listenpositionen 0', () => { expect(herstellerWertCent([{ menge: 1, einzelpreis: 5, preismodell: 'woche' }])).toBe(0) })
})
