import { describe, it, expect } from 'vitest'
import { monatsGrenzen, gueltigerStichtag, baueMietVorschlaege, baueOhneRechnung, baueCockpit, hinweisAktiv } from '../monatsabrechnung'

const vh = (extra: Record<string, unknown> = {}) => ({ aktiv: true, beginn: '2026-10-01', freiTage: 0, intervall: 'woche', preis: 100, abrechnung: 'im_voraus', teilabbauten: [], ...extra })

describe('Monatsabrechnung', () => {
  it('Monatsgrenzen und Stichtag', () => {
    expect(monatsGrenzen('2026-02-10')).toEqual({ monat: '2026-02', erster: '2026-02-01', letzter: '2026-02-28' })
    expect(gueltigerStichtag('2026-12-31', '2026-12-04')).toBe('2026-12-31')
    expect(gueltigerStichtag('2027-01-02', '2026-12-04')).toBe('2026-12-04')
    expect(gueltigerStichtag('2026-12-01', '2026-12-04')).toBe('2026-12-04')
    expect(gueltigerStichtag('unsinn', '2026-12-04')).toBe('2026-12-04')
    expect(hinweisAktiv('2026-12-24')).toBe(false); expect(hinweisAktiv('2026-12-25')).toBe(true)
  })
  it('Mietvorschlag: Intervalle bis Monatsende, nichts bei abgebauten/ohne Vereinbarung', () => {
    const l = baueMietVorschlaege([
      { id: 'a', name: 'A', status: 'active', data: { step1: { name: 'Kunde A' }, vorhaltung: vh() } },
      { id: 'b', name: 'B', status: 'active', data: {} },
      { id: 'c', name: 'C', status: 'completed', data: { vorhaltung: vh() } },
    ], '2026-12-04')
    expect(l.map((x) => x.projectId)).toEqual(['a'])
    expect(l[0].bis > '2026-12-28').toBe(true)
    expect(l[0].netto).toBe(l[0].intervalle * 100)
    expect(l[0].stichtag).toBe('2026-12-31')
  })
  it('bereits bis Monatsende abgerechnet → kein Vorschlag', () => {
    const erst = baueMietVorschlaege([{ id: 'a', name: 'A', status: 'active', data: { vorhaltung: vh() } }], '2026-12-04')[0]
    const l = baueMietVorschlaege([{ id: 'a', name: 'A', status: 'active', data: { vorhaltung: vh(), vorhaltePerioden: [{ id: 'p', von: erst.von, bis: erst.bis, intervalle: erst.intervalle, netto: erst.netto, rechnungId: 'r', rechnungNr: 'R1' }] } }], '2026-12-04')
    expect(l).toHaveLength(0)
  })
  it('ohne Rechnung: Beginn erreicht, nur Vorhaltungsrechnung zählt nicht, Fehlendes wird gemeldet', () => {
    const p = [
      { id: 'a', name: 'A', status: 'active', data: { step1: { name: 'K', projektbeginn: '2026-11-20' } } },
      { id: 'b', name: 'B', status: 'active', data: { step1: { name: 'K', projektbeginn: '2026-11-20' } } },
      { id: 'c', name: 'C', status: 'active', data: { step1: { name: 'K', projektbeginn: '2027-01-01' } } },
    ]
    const r = [{ project_id: 'b', status: 'offen', invoice_type: 'standard', positions: [{ art: 'standard' }], net_amount: 10 }, { project_id: 'a', status: 'offen', positions: [{ art: 'miete' }], net_amount: 10 }]
    const l = baueOhneRechnung(p, r, new Map([['a', 2]]), '2026-12-04')
    expect(l.map((x) => x.projectId)).toEqual(['a'])
    expect(l[0].fehlt).toContain('Angebot'); expect(l[0].fehlt).toContain('Aufmaß'); expect(l[0].fehlt.some((x) => x.includes('2 Regieberichte'))).toBe(true)
  })
  it('ohne Rechnung: offene Genehmigungsgebühren erscheinen als Fehlendes (Einzahl/Mehrzahl)', () => {
    const p = [
      { id: 'a', name: 'A', status: 'active', data: { step1: { name: 'K', projektbeginn: '2026-11-20' } } },
      { id: 'b', name: 'B', status: 'active', data: { step1: { name: 'K', projektbeginn: '2026-11-20' } } },
    ]
    const l = baueOhneRechnung(p, [], new Map(), '2026-12-04', 850, new Map([['a', 1], ['b', 2]]))
    expect(l.find((x) => x.projectId === 'a')!.fehlt).toContain('1 Genehmigungsgebühr noch nicht abgerechnet')
    expect(l.find((x) => x.projectId === 'b')!.fehlt).toContain('2 Genehmigungsgebühren noch nicht abgerechnet')
    // ohne Angabe bleibt alles wie bisher
    expect(baueOhneRechnung(p, [], new Map(), '2026-12-04')[0].fehlt.some((x) => x.includes('Genehmigung'))).toBe(false)
  })
  it('Cockpit: nur laufender Monat, ohne Storno, Gutschrift abgezogen', () => {
    const c = baueCockpit([
      { invoice_date: '2026-12-02', status: 'offen', net_amount: 1000, positions: [{ art: 'standard' }] },
      { invoice_date: '2026-12-03', status: 'offen', net_amount: 300, positions: [{ art: 'miete' }] },
      { invoice_date: '2026-12-03', status: 'storniert', net_amount: 999 },
      { invoice_date: '2026-11-30', status: 'offen', net_amount: 500 },
      { invoice_date: '2026-12-03', status: 'offen', invoice_type: 'gutschrift', net_amount: 100 },
    ], [{ netto: 200 } as any], [{ angebotNetto: 5000 } as any], '2026-12-04')
    expect(c.fakturiertSonstige).toBe(900); expect(c.fakturiertMiete).toBe(300); expect(c.fakturiert).toBe(1200)
    expect(c.erwartet).toBe(1400); expect(c.potenzialOhneRechnung).toBe(5000)
  })
})
