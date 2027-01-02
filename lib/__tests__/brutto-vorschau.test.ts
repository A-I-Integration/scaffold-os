import { describe, it, expect } from 'vitest'
import { bruttoVorschau, feiertagsArt } from '../brutto-vorschau'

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

describe('bruttoVorschau: Zuschläge und Lohnausgleich (Einstellungen des Betriebs)', () => {
  // Lohn von a: 20 € bis 09.11.2026, ab 10.11.2026 25 €. 2026-12-25 = Freitag (1. Weihnachtstag), 2026-12-27 = Sonntag
  const aus = { feiertag: { aktiv: false, prozent: 0, prozentSonntag: 0 }, sonntag: { aktiv: false, prozent: 0 }, lohnausgleich: { aktiv: false, tage: [] as string[] } }
  const an = { feiertag: { aktiv: true, prozent: 200, prozentSonntag: 75 }, sonntag: { aktiv: true, prozent: 50 }, lohnausgleich: { aktiv: true, tage: ['12-24', '12-25', '12-26', '12-31', '01-01'] } }
  const dez = { ...basis, monat: '2026-12' }

  it('ohne Einstellung ist alles aus: keine Zulage, aber Hinweis auf Feiertagsstunden', () => {
    const r = bruttoVorschau({ ...dez, buchungen: [buch('a', '2026-12-25', 6)] })
    expect(r.zeilen[0].zulagen).toEqual([])
    expect(r.zeilen[0].hinweise.join(' ')).toMatch(/Feiertagszuschlag ist nicht eingestellt/)
  })
  it('Feiertagszuschlag: Prozent aus der Einstellung × Stundenlohn am Tag', () => {
    const r = bruttoVorschau({ ...dez, buchungen: [buch('a', '2026-12-25', 6), buch('a', '2026-12-28', 8)], zuschlaege: { ...aus, feiertag: an.feiertag } })
    const z = r.zeilen[0]
    expect(z.lohn).toBe(350)
    expect(z.zulagen).toEqual([{ label: 'Feiertagszuschlag 200 % (1. Weihnachtstag 6 Std.)', betrag: 300 }])
    expect(z.summe).toBe(650)
  })
  it('andere Prozentwerte wirken (100 %)', () => {
    const r = bruttoVorschau({ ...dez, buchungen: [buch('a', '2026-12-25', 6)], zuschlaege: { ...aus, feiertag: { aktiv: true, prozent: 100, prozentSonntag: 0 } } })
    expect(r.zeilen[0].zulagenSumme).toBe(150)
  })
  it('ohne hinterlegten Stundenlohn: kein Betrag, Hinweis', () => {
    const r = bruttoVorschau({ ...dez, buchungen: [buch('b', '2026-12-25', 4)], zuschlaege: { ...aus, feiertag: an.feiertag } })
    expect(r.zeilen[0].zulagen).toEqual([])
    expect(r.zeilen[0].hinweise.join(' ')).toMatch(/Feiertagszuschlag nicht berechnet/)
  })
  it('Bundesland der Firma entscheidet (Fronleichnam NRW ja, Niedersachsen nein)', () => {
    const b = [buch('a', '2026-06-04', 8)]
    const mitAn = { ...basis, monat: '2026-06', buchungen: b, zuschlaege: { ...aus, feiertag: an.feiertag } }
    expect(bruttoVorschau(mitAn).zeilen[0].zulagenSumme).toBe(320)
    expect(bruttoVorschau({ ...mitAn, land: 'NI' }).zeilen[0].zulagenSumme).toBe(0)
  })
  it('Sonntagszuschlag nur an Sonntagen ohne Feiertag', () => {
    const r = bruttoVorschau({ ...dez, buchungen: [buch('a', '2026-12-27', 4), buch('a', '2026-12-28', 8)], zuschlaege: { ...aus, sonntag: an.sonntag } })
    expect(r.zeilen[0].zulagen).toEqual([{ label: 'Sonntagszuschlag 50 % (4 Std.)', betrag: 50 }])
  })
  it('Sonntagsfeiertag: übrige Feiertage mit eigenem Satz (3.10.2027 = Sonntag)', () => {
    const r = bruttoVorschau({ ...basis, monat: '2027-10', buchungen: [buch('a', '2027-10-03', 8)], zuschlaege: { ...aus, feiertag: an.feiertag, sonntag: an.sonntag } })
    expect(r.zeilen[0].zulagen[0].betrag).toBe(8 * 25 * 0.75)
  })
  it('Lohnausgleich: Tages-Soll abzüglich gearbeiteter Stunden, nur Mo–Fr, nicht bei Urlaub', () => {
    // Dezember 2026: 24.12. Do, 25.12. Fr, 26.12. Sa, 31.12. Do. Soll 8 h (40 Std./Woche)
    const a = { ...basis.mitarbeiter[0], weekly_hours: 40 }
    const eing = { ...dez, mitarbeiter: [a], buchungen: [buch('a', '2026-12-24', 3)], zuschlaege: { ...aus, lohnausgleich: an.lohnausgleich } }
    const r = bruttoVorschau(eing)
    // 24.12.: 5 h fehlen, 25.12.: 8 h, 31.12.: 8 h → 21 h × 25 €
    expect(r.zeilen[0].zulagen).toEqual([{ label: 'Lohnausgleich (3 Tage, 21 Std.)', betrag: 525 }])
    const mitUrlaub = bruttoVorschau({ ...eing, abwesenheiten: [{ employee_id: 'a', start_date: '2026-12-31', end_date: '2026-12-31', type: 'vacation', status: 'approved' }] })
    expect(mitUrlaub.zeilen[0].zulagen[0].betrag).toBe(325)
  })
  it('Lohnausgleich ohne Soll oder ohne Lohn wird nicht geraten', () => {
    const r = bruttoVorschau({ ...dez, buchungen: [buch('a', '2026-12-28', 1)], zuschlaege: { ...aus, lohnausgleich: an.lohnausgleich } })
    expect(r.zeilen[0].zulagen).toEqual([]) // a hat keine Wochenstunden hinterlegt
    const b = { ...basis.mitarbeiter[1], weekly_hours: 40 }
    const r2 = bruttoVorschau({ ...dez, mitarbeiter: [b], buchungen: [buch('b', '2026-12-28', 1)], zuschlaege: { ...aus, lohnausgleich: an.lohnausgleich } })
    expect(r2.zeilen[0].zulagen).toEqual([])
    expect(r2.zeilen[0].hinweise.join(' ')).toMatch(/Lohnausgleich für .* ohne hinterlegten Stundenlohn/)
  })
  it('feiertagsArt', () => {
    expect(feiertagsArt('2026-12-25', '1. Weihnachtstag')).toBe('hoch')
    expect(feiertagsArt('2027-05-16', 'Pfingstsonntag')).toBe('hoch')
    expect(feiertagsArt('2027-10-03', 'Tag der Deutschen Einheit')).toBe('sonntag')
    expect(feiertagsArt('2027-01-01', 'Neujahr')).toBe('hoch')
  })
})
