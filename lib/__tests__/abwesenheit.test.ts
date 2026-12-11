import { describe, it, expect } from 'vitest'
import { ABSENCE_TYPES, ABSENCE_TYPE_LABEL, ABSENCE_TYPE_BADGE, istAbsenceType, absenceLabel, planeNachGenehmigungUm, istKrankArt, istUnbezahlteArt, verbrauchtUrlaubsanspruch } from '../abwesenheit'

describe('Abwesenheitsarten', () => {
  it('jede Art hat Bezeichnung und Farbe', () => {
    for (const t of ABSENCE_TYPES) { expect(ABSENCE_TYPE_LABEL[t]).toBeTruthy(); expect(ABSENCE_TYPE_BADGE[t]).toBeTruthy() }
  })
  it('kennt Schlechtwetter und Gleitzeit, lehnt Unbekanntes ab', () => {
    expect(istAbsenceType('weather')).toBe(true)
    expect(istAbsenceType('flextime')).toBe(true)
    expect(istAbsenceType('xyz')).toBe(false)
    expect(istAbsenceType(undefined)).toBe(false)
    expect(absenceLabel('xyz')).toBe('Sonstiges')
  })
  it('Schlechtwetter wird nicht automatisch umgeplant', () => {
    expect(planeNachGenehmigungUm('weather')).toBe(false)
    expect(planeNachGenehmigungUm('vacation')).toBe(true)
    expect(planeNachGenehmigungUm('flextime')).toBe(true)
  })
  it('kennt die neuen Arten mit Bezeichnung', () => {
    expect(ABSENCE_TYPE_LABEL.vacation_unpaid).toBe('Urlaub unbezahlt')
    expect(ABSENCE_TYPE_LABEL.sick_unpaid).toBe('Krank ohne Lohnfortzahlung')
    expect(ABSENCE_TYPE_LABEL.rehab).toBe('Reha / Kur mit Entgeltfortzahlung')
    expect(ABSENCE_TYPE_LABEL.special_leave).toBe('Sonderurlaub')
    for (const t of ['vacation_unpaid', 'sick_unpaid', 'rehab', 'special_leave']) expect(istAbsenceType(t)).toBe(true)
  })
  it('Krank mit und ohne Lohnfortzahlung wirkt gleich, nur normaler Urlaub verbraucht den Anspruch', () => {
    expect(istKrankArt('sick')).toBe(true)
    expect(istKrankArt('sick_unpaid')).toBe(true)
    expect(istKrankArt('rehab')).toBe(false)
    expect(istUnbezahlteArt('vacation_unpaid')).toBe(true)
    expect(istUnbezahlteArt('sick_unpaid')).toBe(true)
    expect(istUnbezahlteArt('rehab')).toBe(false)
    expect(verbrauchtUrlaubsanspruch('vacation')).toBe(true)
    for (const t of ['vacation_unpaid', 'special_leave', 'sick', 'rehab']) expect(verbrauchtUrlaubsanspruch(t)).toBe(false)
  })
})
