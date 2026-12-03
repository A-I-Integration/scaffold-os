import { describe, it, expect } from 'vitest'
import { berechneZeitkonto, fmtSaldo, sollMinutenJeTag } from '../zeitkonto'

const basis = { wochenstunden: 40, von: '2026-12-01', bis: '2026-12-31', heute: '2026-12-10' }

describe('Zeitkonto', () => {
  it('Soll = Wochenstunden ÷ 5 je Werktag', () => { expect(sollMinutenJeTag(40)).toBe(480); expect(sollMinutenJeTag(35)).toBe(420) })
  it('Ist minus Soll je Tag, Wochenende ohne Soll, heute und Zukunft ohne Minus', () => {
    const r = berechneZeitkonto({ ...basis, abwesenheiten: [], buchungen: [
      { work_date: '2026-12-01', hours: 9 }, { work_date: '2026-12-02', hours: 7.5 }, { work_date: '2026-12-05', hours: 2 },
    ] })
    const t = (d: string) => r.tage.find((x) => x.datum === d)!
    expect(t('2026-12-01').saldo_min).toBe(60)
    expect(t('2026-12-02').saldo_min).toBe(-30)
    expect(t('2026-12-05').soll_min).toBe(0) // Samstag
    expect(t('2026-12-05').saldo_min).toBe(120)
    expect(t('2026-12-03').saldo_min).toBe(-480) // Werktag ohne Buchung
    expect(t('2026-12-10').saldo_min).toBe(0) // heute läuft
    expect(t('2026-12-10').laeuft).toBe(true)
    expect(t('2026-12-15').soll_min).toBe(0)
  })
  it('genehmigter Urlaub und Krankheit: kein Minus; Gleitzeit: Soll bleibt', () => {
    const r = berechneZeitkonto({ ...basis, buchungen: [{ work_date: '2026-12-01', hours: 8 }], abwesenheiten: [
      { start_date: '2026-12-02', end_date: '2026-12-03', type: 'vacation', status: 'approved' },
      { start_date: '2026-12-04', end_date: '2026-12-04', type: 'flextime', status: 'approved' },
      { start_date: '2026-12-07', end_date: '2026-12-07', type: 'vacation', status: 'pending' },
    ] })
    const t = (d: string) => r.tage.find((x) => x.datum === d)!
    expect(t('2026-12-02').saldo_min).toBe(0)
    expect(t('2026-12-04').saldo_min).toBe(-480)
    expect(t('2026-12-07').saldo_min).toBe(-480) // offener Antrag zählt noch nicht
  })
  it('Übertrag aus Vormonaten und Kontobeginn am ersten Buchungstag', () => {
    const r = berechneZeitkonto({ wochenstunden: 40, von: '2026-12-01', bis: '2026-12-31', heute: '2026-12-10', abwesenheiten: [],
      buchungen: [{ work_date: '2026-11-30', hours: 10 }, ...['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-07','2026-12-08','2026-12-09'].map((d) => ({ work_date: d, hours: 8 }))] })
    expect(r.konto_start).toBe('2026-11-30')
    expect(r.uebertrag_min).toBe(120)
    expect(r.gesamt_min).toBe(120)
    const leer = berechneZeitkonto({ ...basis, abwesenheiten: [], buchungen: [] })
    expect(leer.gesamt_min).toBe(0)
  })
  it('Anzeige', () => { expect(fmtSaldo(90)).toBe('+1:30'); expect(fmtSaldo(-45)).toBe('−0:45'); expect(fmtSaldo(0)).toBe('+0:00') })
})
