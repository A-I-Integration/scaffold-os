import { describe, it, expect } from 'vitest'
import { baueUebersicht, sollMinutenAm, pruefeTagesSoll, stundenDezimal, stundenMinuten } from '../zeit-uebersicht'

const SOLL = { mo: 8, di: 8, mi: 8, do: 8, fr: 7 }
const knippel = { id: 'k', first_name: 'Simon', last_name: 'Knippel', weekly_hours: 39, tages_soll: SOLL }
const kunz = { id: 'u', first_name: 'Tobias', last_name: 'Kunz', weekly_hours: 40, tages_soll: SOLL }
// 2026-12-07 = Montag, 04.12. = Freitag, 05./06.12. = Wochenende
const iso = (d: string, hhmm: string) => `${d}T${hhmm}:00+01:00`
const ab = (id: string, d: string, art: string, von: string, bis: string) => ({ employee_id: id, work_date: d, art, start_time: iso(d, von), end_time: iso(d, bis) })
const basis = { abwesenheiten: [], heute: '2026-12-11', von: '2026-12-01', bis: '2026-12-31' }

describe('Soll je Tag', () => {
  it('nutzt die Vorgabe je Wochentag, sonst Wochenstunden ÷ 5, am Wochenende 0', () => {
    expect(sollMinutenAm('2026-12-07', SOLL, 39)).toBe(480)
    expect(sollMinutenAm('2026-12-04', SOLL, 39)).toBe(420)
    expect(sollMinutenAm('2026-12-04', null, 40)).toBe(480)
    expect(sollMinutenAm('2026-12-05', SOLL, 39)).toBe(0)
    expect(sollMinutenAm('2026-12-07', null, null)).toBeNull()
  })
  it('prüft die Eingabe', () => {
    expect(pruefeTagesSoll({ mo: '8', fr: '7,5' })).toEqual({ ok: true, wert: { mo: 8, fr: 7.5 } })
    expect(pruefeTagesSoll({ mo: '25' }).ok).toBe(false)
    expect(pruefeTagesSoll({ mo: 'abc' }).ok).toBe(false)
    expect(pruefeTagesSoll({})).toEqual({ ok: true, wert: null })
    expect(pruefeTagesSoll(null)).toEqual({ ok: true, wert: null })
  })
})

describe('Tagesübersicht', () => {
  it('zeigt Fortbildung ohne Stempelzeit als Arbeitszeit und erreicht das Soll (Mo–Do 8 h, Fr 7 h)', () => {
    const { tage } = baueUebersicht({ ...basis, mitarbeiter: [knippel], eintraege: [], von: '2026-12-01', bis: '2026-12-11', employeeIds: ['k'],
      abschnitte: [ab('k', '2026-12-10', 'fortbildung', '07:00', '15:00'), ab('k', '2026-12-04', 'fortbildung', '07:00', '14:00')] })
    const do10 = tage.find(t => t.datum === '2026-12-10')!
    expect(do10).toMatchObject({ stempelMin: 0, fortbildungMin: 480, summeMin: 480, sollMin: 480, differenzMin: 0, leer: false })
    const fr4 = tage.find(t => t.datum === '2026-12-04')!
    expect(fr4).toMatchObject({ summeMin: 420, sollMin: 420, differenzMin: 0 })
  })
  it('zeigt, wie viel zum Soll fehlt, minutengenau (6,43 h → 1,57 h)', () => {
    const { tage, summen } = baueUebersicht({ ...basis, mitarbeiter: [kunz], eintraege: [{ employee_id: 'u', work_date: '2026-12-07', hours: 6.43 }, { employee_id: 'u', work_date: '2026-12-08', hours: 6.5 }], abschnitte: [], von: '2026-12-07', bis: '2026-12-08' })
    expect(tage[0]).toMatchObject({ summeMin: 386, differenzMin: -94 })
    expect(stundenDezimal(-tage[0].differenzMin!)).toBe(1.57)
    expect(stundenMinuten(-tage[0].differenzMin!)).toBe('1:34')
    expect(tage[1].differenzMin).toBe(-90)
    expect(summen[0]).toMatchObject({ tage: 2, fehltMin: 184 })
  })
  it('Schlechtwetter füllt die Lücke auf', () => {
    const { tage } = baueUebersicht({ ...basis, mitarbeiter: [kunz], eintraege: [{ employee_id: 'u', work_date: '2026-12-07', hours: 6.5 }], abschnitte: [ab('u', '2026-12-07', 'schlechtwetter', '13:30', '15:00')], von: '2026-12-07', bis: '2026-12-07' })
    expect(tage[0]).toMatchObject({ stempelMin: 390, schlechtwetterMin: 90, summeMin: 480, differenzMin: 0 })
  })
  it('zählt Fortbildung mit Stempelzeit nicht doppelt', () => {
    const { tage } = baueUebersicht({ ...basis, mitarbeiter: [kunz], eintraege: [{ employee_id: 'u', work_date: '2026-12-07', hours: 8 }], abschnitte: [ab('u', '2026-12-07', 'fortbildung', '07:00', '15:00')], von: '2026-12-07', bis: '2026-12-07' })
    expect(tage[0]).toMatchObject({ stempelMin: 480, fortbildungMin: 480, summeMin: 480 })
  })
  it('nichts erfasste Werktage bis heute erscheinen, Wochenende und Zukunft nicht', () => {
    const { tage } = baueUebersicht({ ...basis, mitarbeiter: [kunz], eintraege: [], abschnitte: [], von: '2026-12-03', bis: '2026-12-14', heute: '2026-12-11' })
    expect(tage.map(t => t.datum)).toEqual(['2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'])
    expect(tage.every(t => t.leer && t.differenzMin !== null && t.differenzMin < 0)).toBe(true)
  })
  it('genehmigter Urlaub setzt das Soll auf 0, nicht genehmigter nicht', () => {
    const { tage } = baueUebersicht({ ...basis, mitarbeiter: [kunz], eintraege: [], abschnitte: [], von: '2026-12-07', bis: '2026-12-08', abwesenheiten: [
      { employee_id: 'u', start_date: '2026-12-07', end_date: '2026-12-07', type: 'vacation', status: 'approved' },
      { employee_id: 'u', start_date: '2026-12-08', end_date: '2026-12-08', type: 'vacation', status: 'pending' }] }, (t) => (t === 'vacation' ? 'Urlaub' : t))
    expect(tage[0]).toMatchObject({ abwesenheit: 'Urlaub', sollMin: 0, differenzMin: 0 })
    expect(tage[1]).toMatchObject({ abwesenheit: null, sollMin: 480, leer: true })
  })
  it('ohne Soll (keine Wochenstunden, keine Vorgabe) gibt es keine Differenz', () => {
    const { tage } = baueUebersicht({ ...basis, mitarbeiter: [{ id: 'x', first_name: 'A', last_name: 'B' }], eintraege: [{ employee_id: 'x', work_date: '2026-12-07', hours: 5 }], abschnitte: [], von: '2026-12-07', bis: '2026-12-07' })
    expect(tage[0]).toMatchObject({ sollMin: null, differenzMin: null })
  })
  it('Auswahl filtert die Mitarbeiter', () => {
    const { tage } = baueUebersicht({ ...basis, mitarbeiter: [kunz, knippel], eintraege: [{ employee_id: 'u', work_date: '2026-12-07', hours: 8 }, { employee_id: 'k', work_date: '2026-12-07', hours: 8 }], abschnitte: [], von: '2026-12-07', bis: '2026-12-07', employeeIds: ['k'] })
    expect(tage.map(t => t.employee_id)).toEqual(['k'])
  })
})

describe('Tagesübersicht: Feiertage', () => {
  // 2026-05-01 = Freitag (Tag der Arbeit)
  const m = { ...kunz }
  const e = { mitarbeiter: [m], eintraege: [] as any[], abschnitte: [] as any[], abwesenheiten: [] as any[], von: '2026-05-01', bis: '2026-05-08', heute: '2026-05-20' }
  it('Feiertag ohne Daten wird nicht als „nichts erfasst“ aufgeführt', () => {
    const { tage } = baueUebersicht(e)
    expect(tage.find((t) => t.datum === '2026-05-01')).toBeUndefined()
    expect(tage.find((t) => t.datum === '2026-05-04')!.leer).toBe(true)
  })
  it('Feiertag mit Arbeit: Soll 0, Differenz = Summe, Name gesetzt', () => {
    const { tage } = baueUebersicht({ ...e, eintraege: [{ employee_id: 'u', work_date: '2026-05-01', hours: 5 }] })
    const t = tage.find((x) => x.datum === '2026-05-01')!
    expect(t.feiertag).toBe('Tag der Arbeit')
    expect(t.sollMin).toBe(0)
    expect(t.differenzMin).toBe(300)
  })
})
