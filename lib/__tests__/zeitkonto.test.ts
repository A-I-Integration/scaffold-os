import { describe, it, expect } from 'vitest'
import { berechneZeitkonto, fmtSaldo, sollMinutenJeTag, ausgleichszeitraumEnde, MAX_SCHULD_MIN } from '../zeitkonto'

const basis = { wochenstunden: 40, von: '2026-12-01', bis: '2026-12-31', heute: '2026-12-10', kontoAb: '2026-12-01' }

describe('Zeitkonto', () => {
  it('Soll = Wochenstunden ÷ 5 je Werktag', () => { expect(sollMinutenJeTag(40)).toBe(480); expect(sollMinutenJeTag(35)).toBe(420) })
  it('ohne „Arbeitszeitkonto ab“: Ist und Soll, aber nie ein Saldo', () => {
    const r = berechneZeitkonto({ ...basis, kontoAb: null, abwesenheiten: [], buchungen: [{ work_date: '2026-12-01', hours: 6 }] })
    expect(r.aktiv).toBe(false)
    expect(r.monat.saldo_min).toBe(0)
    expect(r.gesamt_min).toBe(0)
    expect(r.uebertrag_min).toBe(0)
    expect(r.monat.soll_min).toBeGreaterThan(0)
    expect(r.ausgleich_bis).toBeNull()
  })
  it('Ist minus Soll je Tag, Wochenende ohne Soll, heute und Zukunft ohne Minus', () => {
    const r = berechneZeitkonto({ ...basis, abwesenheiten: [], buchungen: [
      { work_date: '2026-12-01', hours: 9 }, { work_date: '2026-12-02', hours: 7.5 }, { work_date: '2026-12-05', hours: 2 },
    ] })
    const t = (d: string) => r.tage.find((x) => x.datum === d)!
    expect(t('2026-12-01').saldo_min).toBe(60)
    expect(t('2026-12-02').saldo_min).toBe(-30)
    expect(t('2026-12-05').soll_min).toBe(0)
    expect(t('2026-12-05').saldo_min).toBe(120)
    expect(t('2026-12-03').saldo_min).toBe(-480)
    expect(t('2026-12-10').saldo_min).toBe(0)
    expect(t('2026-12-10').laeuft).toBe(true)
    expect(t('2026-12-15').soll_min).toBe(0)
  })
  it('vor „Konto ab“ entsteht kein Minus', () => {
    const r = berechneZeitkonto({ ...basis, kontoAb: '2026-12-08', abwesenheiten: [], buchungen: [] })
    expect(r.tage.find((x) => x.datum === '2026-12-03')!.saldo_min).toBe(0)
    expect(r.tage.find((x) => x.datum === '2026-12-08')!.saldo_min).toBe(-480)
    expect(r.monat.saldo_min).toBe(-960) // 8. und 9.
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
    expect(t('2026-12-07').saldo_min).toBe(-480)
  })
  it('Übertrag aus Vormonaten', () => {
    const r = berechneZeitkonto({ wochenstunden: 40, von: '2026-12-01', bis: '2026-12-31', heute: '2026-12-10', abwesenheiten: [], kontoAb: '2026-11-30',
      buchungen: [{ work_date: '2026-11-30', hours: 10 }, ...['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-07','2026-12-08','2026-12-09'].map((d) => ({ work_date: d, hours: 8 }))] })
    expect(r.uebertrag_min).toBe(120)
    expect(r.gesamt_min).toBe(120)
  })
  it('Warnung bei mehr als 30 Stunden Arbeitszeitschuld, Ausgleichszeitraum 12 Monate', () => {
    const r = berechneZeitkonto({ ...basis, heute: '2026-12-31', abwesenheiten: [], buchungen: [] }) // 21 Werktage ohne Buchung = −168 h
    expect(r.gesamt_min).toBeLessThan(-MAX_SCHULD_MIN)
    expect(r.schuld_ueber_grenze).toBe(true)
    expect(r.ausgleich_bis).toBe('2027-11-30')
    expect(ausgleichszeitraumEnde('2026-01-15', '2026-06-01')).toBe('2027-01-14'); expect(ausgleichszeitraumEnde('2026-01-15', '2027-02-01')).toBe('2028-01-14')
  })
  it('Anzeige', () => { expect(fmtSaldo(90)).toBe('+1:30'); expect(fmtSaldo(-45)).toBe('−0:45'); expect(fmtSaldo(0)).toBe('+0:00') })
})

describe('Zeitkonto: Feiertage', () => {
  // 2026-05-01 = Freitag (Tag der Arbeit), 2026-06-04 = Donnerstag (Fronleichnam: NRW ja, Niedersachsen nein)
  const mai = { wochenstunden: 40, von: '2026-05-01', bis: '2026-05-31', heute: '2026-06-15', kontoAb: '2026-05-01', abwesenheiten: [] as any[] }
  it('Feiertag unter der Woche hat Soll 0: kein Minus ohne Buchung', () => {
    const r = berechneZeitkonto({ ...mai, buchungen: [] })
    const t = r.tage.find((x) => x.datum === '2026-05-01')!
    expect(t.soll_min).toBe(0)
    expect(t.saldo_min).toBe(0)
    expect(t.feiertag).toBe('Tag der Arbeit')
  })
  it('wer am Feiertag arbeitet, bekommt die Stunden als Plus', () => {
    const r = berechneZeitkonto({ ...mai, buchungen: [{ work_date: '2026-05-01', hours: 6 }] })
    expect(r.tage.find((x) => x.datum === '2026-05-01')!.saldo_min).toBe(360)
  })
  it('normaler Werktag bleibt unverändert, Feiertag am Wochenende hat kein Label', () => {
    const r = berechneZeitkonto({ ...mai, buchungen: [] })
    expect(r.tage.find((x) => x.datum === '2026-05-04')!.soll_min).toBe(480)
    expect(r.tage.find((x) => x.datum === '2026-05-04')!.feiertag).toBeNull()
  })
  it('Bundesland entscheidet: Fronleichnam in NRW frei, in Niedersachsen Werktag', () => {
    const juni = { ...mai, von: '2026-06-01', bis: '2026-06-30', buchungen: [] as any[] }
    expect(berechneZeitkonto({ ...juni, land: 'NW' }).tage.find((x) => x.datum === '2026-06-04')!.soll_min).toBe(0)
    expect(berechneZeitkonto({ ...juni, land: 'NI' }).tage.find((x) => x.datum === '2026-06-04')!.soll_min).toBe(480)
    expect(berechneZeitkonto({ ...juni }).tage.find((x) => x.datum === '2026-06-04')!.soll_min).toBe(0)
  })
  it('Übertrag aus früheren Monaten berücksichtigt Feiertage', () => {
    const r = berechneZeitkonto({ ...mai, von: '2026-06-01', bis: '2026-06-30', buchungen: [] })
    // Mai 2026: 21 Mo–Fr-Tage, 2 davon Feiertag in NRW (01.05., 14.05.); 25.05. Pfingstmontag = 3
    expect(r.uebertrag_min).toBe(-(21 - 3) * 480)
  })
})
