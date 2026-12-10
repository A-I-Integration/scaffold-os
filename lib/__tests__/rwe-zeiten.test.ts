import { describe, it, expect } from 'vitest'
import { zeitraumErweitern, zettelVorschlaege } from '../rwe-zeiten'

describe('Projektzeitraum', () => {
  it('setzt den Zeitraum aus den Einsätzen, wenn das Projekt noch keinen hat', () => {
    expect(zeitraumErweitern({}, [{ von: '2026-12-02', bis: '2026-12-08' }])).toEqual({ beginn: '2026-12-02', ende: '2026-12-08', geaendert: true })
  })
  it('erweitert, verkürzt aber nie', () => {
    expect(zeitraumErweitern({ projektbeginn: '2026-11-20', projektende: '2026-12-31' }, [{ von: '2026-12-02', bis: '2026-12-08' }])).toEqual({ beginn: '2026-11-20', ende: '2026-12-31', geaendert: false })
    expect(zeitraumErweitern({ projektbeginn: '2026-12-05', projektende: '2026-12-06' }, [{ von: '2026-12-02', bis: '2026-12-08' }])).toEqual({ beginn: '2026-12-02', ende: '2026-12-08', geaendert: true })
  })
  it('nimmt bei nur einem Datum dieses als Beginn und Ende und ignoriert Leeres', () => {
    expect(zeitraumErweitern(null, [{ von: '2026-11-04', bis: null }, { von: null, bis: null }])).toEqual({ beginn: '2026-11-04', ende: '2026-11-04', geaendert: true })
    expect(zeitraumErweitern({ projektbeginn: '2026-11-04T00:00:00Z' }, [])).toEqual({ beginn: '2026-11-04', ende: null, geaendert: false })
  })
})

describe('Regiezettel aus der Zeiterfassung', () => {
  const P = 'p1'
  const A = { first_name: 'Max', last_name: 'Muster' }, B = { first_name: 'Eva', last_name: 'Beispiel' }
  const E = [
    { project_id: P, work_date: '2026-12-02', hours: 4, end_time: 'x', employee: A },
    { project_id: P, work_date: '2026-12-02', hours: '3.5', end_time: 'x', employee: A },
    { project_id: P, work_date: '2026-12-02', hours: 8, end_time: 'x', employee: B },
    { project_id: 'anderes', work_date: '2026-12-02', hours: 8, end_time: 'x', employee: B },
    { project_id: P, work_date: '2026-12-09', hours: 8, end_time: 'x', employee: B },
    { project_id: P, work_date: '2026-12-03', hours: null, end_time: null, employee: B },
  ]
  it('summiert je Tag und Mitarbeiter, nur dieses Projekt und nur im Zeitraum, offene Einträge zählt es separat', () => {
    const r = zettelVorschlaege(E, P, '2026-12-02', '2026-12-08', [])
    expect(r.vorschlaege).toEqual([{ datum: '2026-12-02', mitarbeiter: 'Eva Beispiel', stunden: 8 }, { datum: '2026-12-02', mitarbeiter: 'Max Muster', stunden: 7.5 }])
    expect(r.offen).toBe(1); expect(r.fremd).toBe(1)
  })
  it('schlägt Vorhandenes nicht noch einmal vor', () => {
    const r = zettelVorschlaege(E, P, '2026-12-02', '2026-12-08', [{ datum: '2026-12-02', mitarbeiter: 'max muster' }])
    expect(r.vorschlaege.map((v) => v.mitarbeiter)).toEqual(['Eva Beispiel'])
  })
})
