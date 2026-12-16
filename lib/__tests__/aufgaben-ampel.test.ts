import { describe, expect, it } from 'vitest'
import { aufgabenAmpel } from '../aufgaben'

describe('aufgabenAmpel', () => {
  const heute = '2026-12-16'
  it('grün bis zum Fälligkeitstag, orange ab 1 Tag, rot ab 3 Tagen überfällig', () => {
    const a = aufgabenAmpel([
      { erledigt: false, faellig: '2026-12-16' }, // heute fällig: grün
      { erledigt: false, faellig: '2026-12-20' }, // später: grün
      { erledigt: false, faellig: null },         // ohne Datum: grün
      { erledigt: false, faellig: '2026-12-15' }, // 1 Tag: orange
      { erledigt: false, faellig: '2026-12-14' }, // 2 Tage: orange
      { erledigt: false, faellig: '2026-12-13' }, // 3 Tage: rot
      { erledigt: false, faellig: '2026-11-01' }, // lange: rot
      { erledigt: true, faellig: '2026-11-01' },  // erledigt: zählt nicht
    ], heute)
    expect(a).toEqual({ rot: 2, orange: 2, gruen: 3 })
  })
  it('Monatswechsel', () => {
    expect(aufgabenAmpel([{ erledigt: false, faellig: '2026-12-30' }], '2027-01-02')).toEqual({ rot: 1, orange: 0, gruen: 0 })
  })
})
