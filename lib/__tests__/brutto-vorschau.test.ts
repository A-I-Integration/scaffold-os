import { describe, it, expect } from 'vitest'
import { bruttoVorschau } from '../brutto-vorschau'

const basis = {
  monat: '2026-11',
  mitarbeiter: [{ id: 'a', name: 'Alpha, Anna' }, { id: 'b', name: 'Beta, Ben' }, { id: 'c', name: 'Gamma, Gil' }],
  loehne: { a: [{ stundenlohn: 20, gueltig_ab: '2026-01-01' }, { stundenlohn: 25, gueltig_ab: '2026-11-10' }] },
  sonder: [], spesenJeMitarbeiter: {}, abwesenheiten: [],
}
const buch = (employee_id: string, work_date: string, hours: number) => ({ employee_id, project_id: 'p', work_date, hours })

describe('bruttoVorschau', () => {
  it('Lohn = Stunden × Satz am Arbeitstag (Verlauf)', () => {
    const r = bruttoVorschau({ ...basis, buchungen: [buch('a', '2026-11-03', 8), buch('a', '2026-11-12', 8)] })
    expect(r.zeilen[0]).toMatchObject({ name: 'Alpha, Anna', stunden: 16, lohn: 360, summe: 360 })
  })
  it('Stunden ohne Lohn werden nicht mit 0 € verschwiegen', () => {
    const r = bruttoVorschau({ ...basis, buchungen: [buch('b', '2026-11-03', 5)] })
    expect(r.zeilen[0]).toMatchObject({ stunden: 5, stundenOhneLohn: 5, lohn: 0 })
    expect(r.zeilen[0].hinweise.join(' ')).toMatch(/ohne hinterlegten Stundenlohn/)
  })
  it('Zulagen zählen, Vorschuss nicht, Eintrag ohne Betrag wird gemeldet', () => {
    const r = bruttoVorschau({
      ...basis, buchungen: [buch('a', '2026-11-03', 10)],
      sonder: [
        { employee_id: 'a', art: 'zulage', art_label: 'Zulage', betrag: 50 },
        { employee_id: 'a', art: 'vorschuss', art_label: 'Vorschuss', betrag: 100 },
        { employee_id: 'a', art: 'gutschein', art_label: 'Gutschein', betrag: null },
      ],
    })
    expect(r.zeilen[0]).toMatchObject({ zulagenSumme: 50, vorschuss: 100, summe: 250 })
    expect(r.zeilen[0].hinweise.join(' ')).toMatch(/ohne Betrag: Gutschein/)
  })
  it('Abzug mindert die Summe, der Grund steht in der Bezeichnung', () => {
    const r = bruttoVorschau({ ...basis, buchungen: [buch('a', '2026-11-03', 10)], sonder: [{ employee_id: 'a', art: 'abzug', art_label: 'Abzug', bezeichnung: 'Schaden am Fahrzeug', betrag: 30 }] })
    expect(r.zeilen[0].zulagen).toEqual([{ label: 'Abzug: Schaden am Fahrzeug', betrag: -30 }])
    expect(r.zeilen[0]).toMatchObject({ zulagenSumme: -30, summe: 170 })
  })
  it('neue Abwesenheitsarten erscheinen mit eigener Bezeichnung; unbezahlte Krankheit zählt auch ohne Genehmigung', () => {
    const r = bruttoVorschau({ ...basis, buchungen: [], abwesenheiten: [
      { employee_id: 'a', start_date: '2026-11-02', end_date: '2026-11-03', type: 'vacation_unpaid', status: 'approved' },
      { employee_id: 'a', start_date: '2026-11-09', end_date: '2026-11-09', type: 'sick_unpaid', status: 'pending' },
      { employee_id: 'a', start_date: '2026-11-10', end_date: '2026-11-12', type: 'rehab', status: 'approved' },
      { employee_id: 'a', start_date: '2026-11-16', end_date: '2026-11-16', type: 'special_leave', status: 'approved' },
    ] })
    expect(r.zeilen[0].abwesenheiten).toEqual(expect.arrayContaining([
      { art: 'Urlaub unbezahlt', tage: 2 }, { art: 'Krank ohne Lohnfortzahlung', tage: 1 }, { art: 'Reha / Kur mit Entgeltfortzahlung', tage: 3 }, { art: 'Sonderurlaub', tage: 1 },
    ]))
  })
  it('Spesen stehen getrennt und sind nicht in der Summe', () => {
    const r = bruttoVorschau({ ...basis, buchungen: [buch('a', '2026-11-03', 10)], spesenJeMitarbeiter: { a: 28 } })
    expect(r.zeilen[0]).toMatchObject({ spesen: 28, summe: 200 })
  })
  it('Abwesenheiten als Kalendertage im Monat, nicht bewertet; abgelehnte Urlaube zählen nicht', () => {
    const r = bruttoVorschau({
      ...basis, buchungen: [],
      abwesenheiten: [
        { employee_id: 'c', start_date: '2026-10-29', end_date: '2026-11-02', type: 'vacation', status: 'approved' },
        { employee_id: 'c', start_date: '2026-11-10', end_date: '2026-11-11', type: 'vacation', status: 'rejected' },
        { employee_id: 'c', start_date: '2026-11-20', end_date: '2026-11-20', type: 'sick', status: 'pending' },
      ],
    })
    expect(r.zeilen[0].abwesenheiten).toEqual([{ art: 'Urlaub', tage: 2 }, { art: 'Krank', tage: 1 }])
    expect(r.zeilen[0].summe).toBe(0)
  })
  it('Mitarbeiter ohne jede Daten fehlen, Hinweise nennen die Grenzen', () => {
    const r = bruttoVorschau({ ...basis, buchungen: [buch('a', '2026-11-03', 1)] })
    expect(r.zeilen).toHaveLength(1)
    expect(r.hinweise.join(' ')).toMatch(/Keine Lohnabrechnung/)
  })
})

describe('bruttoVorschau: Feiertage', () => {
  it('weist Stunden an Feiertagen als Hinweis aus, ohne den Lohn zu ändern', () => {
    // 2026-11-03 Dienstag normal, 2026-12-25 1. Weihnachtstag
    const r = bruttoVorschau({ ...basis, monat: '2026-12', buchungen: [buch('a', '2026-12-25', 6), buch('a', '2026-12-28', 8)] })
    expect(r.zeilen[0].hinweise.join(' ')).toMatch(/An Feiertagen gearbeitet: 1\. Weihnachtstag 6 Std\./)
    expect(r.zeilen[0].lohn).toBe(350)
  })
  it('kein Hinweis an normalen Tagen; Bundesland entscheidet', () => {
    const b = [buch('a', '2026-06-04', 8)] // Fronleichnam: NRW ja, Niedersachsen nein
    expect(bruttoVorschau({ ...basis, monat: '2026-06', buchungen: b }).zeilen[0].hinweise.join(' ')).toMatch(/Fronleichnam/)
    expect(bruttoVorschau({ ...basis, monat: '2026-06', buchungen: b, land: 'NI' }).zeilen[0].hinweise.join(' ')).not.toMatch(/Feiertagen gearbeitet/)
  })
})
