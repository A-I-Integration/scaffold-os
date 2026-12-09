import { describe, expect, it } from 'vitest'
import { probezeitEnde, probezeitStand, pruefeAkteInfo, pruefeNotiz } from '../akte'

describe('Mitarbeiterakte', () => {
  it('Probezeit endet am Tag vor dem Monatstag des Eintritts', () => {
    expect(probezeitEnde('2026-03-01', 6)).toBe('2026-08-31')
    expect(probezeitEnde('2026-03-15', 3)).toBe('2026-06-14')
    expect(probezeitEnde('2026-08-31', 6)).toBe('2027-02-27') // Februar hat keinen 31.: Ende des Monats minus 1 Tag
    expect(probezeitEnde('2026-03-15', 0)).toBeNull(); expect(probezeitEnde('kaputt', 6)).toBeNull()
  })
  it('Stand der Probezeit', () => {
    expect(probezeitStand('2026-03-01', 6, '2026-06-01')).toMatchObject({ ende: '2026-08-31', status: 'laeuft', tageRest: 91 })
    expect(probezeitStand('2026-03-01', 6, '2026-08-31')!.status).toBe('endet_heute')
    expect(probezeitStand('2026-03-01', 6, '2026-09-01')!.status).toBe('beendet')
    expect(probezeitStand('2026-03-01', 6, '2026-02-01')!.status).toBe('noch_nicht_begonnen')
  })
  it('Kündigung prüfen', () => {
    expect(pruefeAkteInfo({})).toEqual({ ok: true, werte: { probezeit_monate: null, kuendigung_am: null, kuendigung_durch: null, beendigung_zum: null, kuendigung_notiz: null } })
    expect(pruefeAkteInfo({ probezeit_monate: '6', kuendigung_am: '2026-12-01', kuendigung_durch: 'arbeitgeber', beendigung_zum: '2026-12-31' })).toMatchObject({ ok: true, werte: { probezeit_monate: 6, beendigung_zum: '2026-12-31' } })
    expect(pruefeAkteInfo({ kuendigung_am: '2026-12-01' })).toMatchObject({ ok: false })
    expect(pruefeAkteInfo({ kuendigung_am: '2026-12-10', kuendigung_durch: 'arbeitnehmer', beendigung_zum: '2026-12-01' })).toMatchObject({ ok: false })
    expect(pruefeAkteInfo({ probezeit_monate: 13 })).toMatchObject({ ok: false })
    expect(pruefeAkteInfo({ kuendigung_am: '2026-02-30', kuendigung_durch: 'arbeitgeber' })).toMatchObject({ ok: false })
  })
  it('Notiz prüfen', () => {
    expect(pruefeNotiz('  Gespräch am Montag ')).toEqual({ ok: true, text: 'Gespräch am Montag' })
    expect(pruefeNotiz('   ')).toMatchObject({ ok: false }); expect(pruefeNotiz('x'.repeat(4001))).toMatchObject({ ok: false })
  })
})
