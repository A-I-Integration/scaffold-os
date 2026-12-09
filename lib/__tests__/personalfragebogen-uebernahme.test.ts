import { describe, it, expect } from 'vitest'
import { aenderungen } from '../personalfragebogen-uebernahme'

const stamm = { employees: { first_name: 'Max', last_name: 'Muster', personalnummer: null }, personal: { ort: 'Vreden', plz: '48691', steuerklasse: 3, iban: null } }
describe('Übernahme in den Personalstamm', () => {
  it('bietet nur abweichende, nicht leere Angaben an', () => {
    const a = aenderungen({ vorname: 'Max', ort: 'Vreden', plz: '48683', iban: 'de89 3704 0044 0532 0130 00', steuerklasse: '3' }, {}, stamm)
    expect(a.map((x) => x.key).sort()).toEqual(['iban', 'plz'])
    expect(a.find((x) => x.key === 'iban')!.wert).toBe('DE89370400440532013000')
  })
  it('Zahlen werden verglichen wie gespeichert (Steuerklasse 3 = „3“, 1,5 Kinderfreibeträge)', () => {
    expect(aenderungen({ steuerklasse: '3' }, {}, stamm)).toEqual([])
    const k = aenderungen({ kinderfreibetraege: '1,5' }, {}, stamm)
    expect(k[0].wert).toBe(1.5)
  })
  it('ungültige Angaben werden mit Fehler gemeldet, nicht still übernommen', () => {
    const a = aenderungen({ steuer_id: '123' }, {}, stamm)
    expect(a[0].fehler).toMatch(/11 Ziffern/)
  })
  it('Arbeitgeber-Felder: Personalnummer und Eintritt', () => {
    const a = aenderungen({}, { personalnummer: '4711', eintrittsdatum: '2026-11-03' }, stamm)
    expect(a.map((x) => `${x.tabelle}.${x.spalte}`).sort()).toEqual(['employee_personal.eintrittsdatum', 'employees.personalnummer'])
    expect(a.find((x) => x.key === 'eintrittsdatum')!.neu).toBe('03.11.2026')
  })
  it('leerer Fragebogen ändert nichts', () => { expect(aenderungen({}, {}, stamm)).toEqual([]) })
})
