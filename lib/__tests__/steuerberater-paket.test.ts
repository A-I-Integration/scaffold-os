import { describe, it, expect } from 'vitest'
import { stundenCsv, zulagenCsv, abwesenheitenCsv, rechnungslisteCsv, baueMonatspaket, pnrVon } from '@/lib/steuerberater-paket'
import { neuesToken, hashToken, tokenFormOk } from '@/lib/steuerberater-token'

const ma = [{ id: 'aaaaaaaa-1111-4111-8111-111111111111', first_name: 'Anna', last_name: 'Beispiel' }, { id: 'bbbbbbbb-2222-4222-8222-222222222222', first_name: 'Ben', last_name: 'Muster' }]

describe('Stunden-CSV (Format wie bisheriger DATEV-Lohn-Download)', () => {
  it('Kopf, Zeilen, Komma-Dezimal, Anführungszeichen, ohne leere Einträge', () => {
    const r = stundenCsv(ma, { [ma[0].id]: [{ employee_id: ma[0].id, work_date: '2026-11-03', hours: 7.5, note: 'Er sagte "ok"' }, { employee_id: ma[0].id, work_date: '2026-11-04', hours: 0 }, { employee_id: ma[0].id, work_date: '2026-11-05', hours: null }] })
    expect(r.zeilen).toBe(1)
    expect(r.csv.split('\r\n')).toEqual(['Personalnummer;Nachname;Vorname;Datum;Stunden;Bemerkung', `"AAAAAAAA";"Beispiel";"Anna";03.11.2026;7,5;"Er sagte ""ok"""`])
  })
  it('Personalnummer wie bisher: erste 8 Zeichen der ID', () => expect(pnrVon(ma[1].id)).toBe('BBBBBBBB'))
})

describe('Zulagen, Abwesenheiten, Rechnungen', () => {
  it('Zulagen mit Klartext-Art', () => {
    const r = zulagenCsv(ma, [{ employee_id: ma[0].id, monat: '2026-11', art: 'gutschein', betrag: 50 }], { gutschein: 'Sachbezug Gutschein' })
    expect(r.csv.split('\r\n')[0]).toBe('Personalnummer;Nachname;Vorname;Monat;Art;Bezeichnung;Betrag (EUR);Menge;Satz;Notiz;Steuerliche Behandlung')
    expect(r.csv.split('\r\n')[1]).toBe('"AAAAAAAA";"Beispiel";"Anna";11/2026;"Sachbezug Gutschein";"";50;;;"";""')
  })
  it('Fahrtgeld trägt die steuerliche Behandlung in die eigene Spalte', () => {
    const r = zulagenCsv(ma, [{ employee_id: ma[0].id, monat: '2026-11', art: 'kilometergeld', bezeichnung: 'Fahrtgeld Wohnung–Betrieb', betrag: 152, menge: 400, satz: 0.38, notiz: '20 Tage', behandlung: 'Pauschal versteuert 15 %, sozialversicherungsfrei' }], { kilometergeld: 'Kilometergeld' })
    expect(r.csv.split('\r\n')[1]).toBe('"AAAAAAAA";"Beispiel";"Anna";11/2026;"Kilometergeld";"Fahrtgeld Wohnung–Betrieb";152;400;0,38;"20 Tage";"Pauschal versteuert 15 %, sozialversicherungsfrei"')
  })
  it('Abwesenheiten: nur die in den Monat reichen, Kalendertage im Monat gekürzt', () => {
    const r = abwesenheitenCsv(ma, [
      { employee_id: ma[0].id, start_date: '2026-10-28', end_date: '2026-11-03', type: 'vacation', status: 'approved' },
      { employee_id: ma[1].id, start_date: '2026-12-01', end_date: '2026-12-05', type: 'sick' },
    ], '2026-11')
    expect(r.zeilen).toBe(1)
    expect(r.csv.split('\r\n')[1]).toContain('"Urlaub";28.10.2026;03.11.2026;3;"approved"')
  })
  it('Rechnungsliste sortiert nach Datum und Nummer, mit Art', () => {
    const r = rechnungslisteCsv([
      { invoice_number: 'RE-2026-0002', invoice_date: '2026-11-10', customer_name: 'B', net_amount: 100, tax_rate: 19, tax_amount: 19, gross_amount: 119, status: 'offen', invoice_type: 'schluss' },
      { invoice_number: 'RE-2026-0001', invoice_date: '2026-11-02', customer_name: 'A', net_amount: 50.5, tax_rate: 19, tax_amount: 9.6, gross_amount: 60.1, status: 'bezahlt' },
    ])
    const z = r.csv.split('\r\n')
    expect(z[1]).toContain('"RE-2026-0001";02.11.2026;"Rechnung";"A";50,5;19;9,6;60,1;"bezahlt"')
    expect(z[2]).toContain('"Schlussrechnung"')
  })
})

describe('Monatspaket', () => {
  it('lässt Dateien ohne Daten weg und meldet sie', () => {
    const p = baueMonatspaket({ monat: '2026-11', employees: ma, eintraege: [{ employee_id: ma[0].id, work_date: '2026-11-03', hours: 8 }], spesenTage: [], auszahlung: null, sonder: [], abwesenheiten: [], rechnungen: [] })
    expect(p.dateien.map((d) => d.name)).toEqual(['stunden_2026-11.csv'])
    expect(p.leer).toEqual(['Ausgangsrechnungen', 'Spesen', 'Zulagen und Sonderzahlungen', 'Krank, Urlaub, Gleitzeit'])
  })
  it('Spesen von Hand aus der Zeiterfassung kommen in die Spesen-Datei', () => {
    const p = baueMonatspaket({ monat: '2026-11', employees: ma, eintraege: [{ employee_id: ma[0].id, work_date: '2026-11-03', hours: 8, spesen_euro: 14 }], spesenTage: [], auszahlung: '2026-12', sonder: [], abwesenheiten: [], rechnungen: [] })
    const sp = p.dateien.find((d) => d.name.startsWith('spesen'))!
    expect(sp.inhalt).toContain('14')
  })
})

describe('Token', () => {
  it('lang, einmalig, Hash ist nicht das Token', () => {
    const t = neuesToken()
    expect(tokenFormOk(t)).toBe(true); expect(t).not.toBe(neuesToken())
    expect(hashToken(t)).not.toBe(t); expect(hashToken(t)).toBe(hashToken(t))
    expect(tokenFormOk('kurz')).toBe(false); expect(tokenFormOk(null)).toBe(false)
  })
})
