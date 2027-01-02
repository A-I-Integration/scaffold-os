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
  const aus = { feiertag: { aktiv: false, prozent: 0, prozentSonntag: 0 }, sonntag: { aktiv: false, prozent: 0 }, nacht: { aktiv: false, prozent: 0, von: '20:00', bis: '05:00' }, mehrarbeit: { aktiv: false, prozent: 0, grenzeStunden: null as number | null }, lohnausgleich: { aktiv: false, tage: [] as string[] } }
  const an = { feiertag: { aktiv: true, prozent: 200, prozentSonntag: 75 }, sonntag: { aktiv: true, prozent: 50 }, nacht: { aktiv: true, prozent: 20, von: '20:00', bis: '05:00' }, mehrarbeit: { aktiv: true, prozent: 25, grenzeStunden: 39 as number | null }, lohnausgleich: { aktiv: true, tage: ['12-24', '12-25', '12-26', '12-31', '01-01'] } }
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
  // Stempelzeiten: Dezember 2026 läuft in Berlin auf MEZ (UTC+1)
  const stempel = (employee_id: string, work_date: string, start: string, ende: string, hours: number) => ({ employee_id, project_id: 'p', work_date, hours, start_time: start, end_time: ende })
  it('Nachtzuschlag aus den Stempelzeiten (18:00–02:00 Berlin: 6 Nachtstunden von 8 Netto-Stunden)', () => {
    const r = bruttoVorschau({ ...dez, buchungen: [stempel('a', '2026-12-08', '2026-12-08T17:00:00Z', '2026-12-09T01:00:00Z', 8)], zuschlaege: { ...aus, nacht: an.nacht } })
    expect(r.zeilen[0].zulagen).toEqual([{ label: 'Nachtzuschlag 20 % (6 Std., 20:00–05:00 Uhr)', betrag: 6 * 25 * 0.2 }])
  })
  it('Nachtstunden sind höchstens die Netto-Stunden; ohne Beginn/Ende keine Nacht', () => {
    const r = bruttoVorschau({ ...dez, buchungen: [stempel('a', '2026-12-08', '2026-12-08T19:00:00Z', '2026-12-09T03:00:00Z', 5), buch('a', '2026-12-09', 8)], zuschlaege: { ...aus, nacht: an.nacht } })
    expect(r.zeilen[0].zulagen[0].label).toMatch(/\(5 Std\./)
  })
  it('Mehrarbeit: Stunden einer Kalenderwoche über der Grenze (5 × 9 Std. bei Grenze 39 → 6 Std.)', () => {
    // 2026-12-07 (Mo) bis 2026-12-11 (Fr)
    const b = ['07', '08', '09', '10', '11'].map((d) => buch('a', `2026-12-${d}`, 9))
    const r = bruttoVorschau({ ...dez, buchungen: b, zuschlaege: { ...aus, mehrarbeit: an.mehrarbeit } })
    expect(r.zeilen[0].zulagen).toEqual([{ label: 'Mehrarbeitszuschlag 25 % (6 Std. über 39 Std./Woche)', betrag: 6 * 25 * 0.25 }])
  })
  it('Mehrarbeit: Grenze leer = Wochenstunden des Mitarbeiters; ohne beides Hinweis', () => {
    const b = ['07', '08', '09', '10', '11'].map((d) => buch('a', `2026-12-${d}`, 9))
    const mitWoche = { ...basis.mitarbeiter[0], weekly_hours: 40 }
    const z = { ...aus, mehrarbeit: { aktiv: true, prozent: 25, grenzeStunden: null } }
    expect(bruttoVorschau({ ...dez, mitarbeiter: [mitWoche], buchungen: b, zuschlaege: z }).zeilen[0].zulagen[0].label).toMatch(/5 Std\. über 40/)
    expect(bruttoVorschau({ ...dez, buchungen: b, zuschlaege: z }).zeilen[0].hinweise.join(' ')).toMatch(/keine Wochenstunden hinterlegt/)
  })
  it('Mehrarbeit über die Monatsgrenze: nur Stunden im Monat zählen, Woche aus dem Umfeld', () => {
    // Woche Mo 28.12.2026 – So 03.01.2027, Monat Januar 2027: Mo–Mi im Dezember (je 10 Std.), Do 31.12.; Fr 01.01. und Sa 02.01. im Januar
    const umfeld = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'].map((d) => buch('a', d, 10))
    const r = bruttoVorschau({ ...basis, monat: '2027-01', buchungen: [buch('a', '2027-01-01', 10)], buchungenUmfeld: umfeld, zuschlaege: { ...aus, mehrarbeit: an.mehrarbeit } })
    // 50 Std. in der Woche, Grenze 39 → 11 Std. Mehrarbeit, davon am 31.12. 1 Std. (Dez.) und am 01.01. 10 Std. (Jan.)
    expect(r.zeilen[0].zulagen[0].label).toMatch(/\(10 Std\./)
  })
  it('feiertagsArt', () => {
    expect(feiertagsArt('2026-12-25', '1. Weihnachtstag')).toBe('hoch')
    expect(feiertagsArt('2027-05-16', 'Pfingstsonntag')).toBe('hoch')
    expect(feiertagsArt('2027-10-03', 'Tag der Deutschen Einheit')).toBe('sonntag')
    expect(feiertagsArt('2027-01-01', 'Neujahr')).toBe('hoch')
  })
})
