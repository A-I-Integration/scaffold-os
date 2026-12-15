import { describe, it, expect } from 'vitest'
import { bereinigeStaffel, staffelStufe, positionAusPreisliste, pruefePreislisteEintrag } from '../miet-preisliste'

const STAFFEL = [{ ab: 1, preis: 62.08 }, { ab: 5, preis: 51.81 }, { ab: 15, preis: 42.61 }, { ab: 30, preis: 39.95 }]
const breit = { art: 'geruest' as const, gruppe: 'Uni Breit P2', bezeichnung: 'max. 4,35 m', staffel: STAFFEL }

describe('Staffelpreis nach Mietdauer', () => {
  it('nimmt die höchste erreichte Stufe, der Preis gilt für alle Tage', () => {
    expect([1, 4, 5, 14, 15, 29, 30, 90].map((t) => staffelStufe(STAFFEL, t)?.preis)).toEqual([62.08, 62.08, 51.81, 51.81, 42.61, 42.61, 39.95, 39.95])
  })
  it('offenes Mietende: erste Stufe', () => {
    expect(staffelStufe(STAFFEL, null)?.preis).toBe(62.08)
    expect(staffelStufe(STAFFEL, 0)?.preis).toBe(62.08)
  })
  it('leere Staffel: keine Stufe, keine Position', () => {
    expect(staffelStufe([], 5)).toBeNull()
    expect(positionAusPreisliste({ ...breit, staffel: [] }, 5)).toBeNull()
  })
  it('sortiert, entfernt doppelte und ungültige Stufen', () => {
    expect(bereinigeStaffel([{ ab: 5, preis: 2 }, { ab: 1, preis: 3 }, { ab: 5, preis: 9 }, { ab: 0, preis: 1 }, { ab: 7, preis: -1 }, { ab: 'x', preis: 1 }])).toEqual([{ ab: 1, preis: 3 }, { ab: 5, preis: 2 }])
  })
})

describe('Position aus der Preisliste', () => {
  it('Gerüst: Preis je Tag nach Staffel, Bezeichnung mit Standhöhe und Stufe', () => {
    const p = positionAusPreisliste(breit, 20)!
    expect(p).toMatchObject({ kategorie: 'fremd', preismodell: 'tag', einzelpreis: 42.61, menge: 1 })
    expect(p.bezeichnung).toBe('Uni Breit P2, Standhöhe max. 4,35 m (Staffelpreis ab 15 Miettagen)')
  })
  it('Gerüst bei einem Miettag: Einzahl', () => {
    expect(positionAusPreisliste(breit, 1)!.bezeichnung).toContain('ab 1 Miettag)')
  })
  it('Anlieferung: Pauschale für Hin- und Rückfahrt', () => {
    const p = positionAusPreisliste({ art: 'anlieferung', gruppe: 'Anlieferung', bezeichnung: 'bis 10 km', staffel: [{ ab: 1, preis: 57.98 }] }, 3)!
    expect(p).toMatchObject({ preismodell: 'pauschale', einzelpreis: 57.98, einheit: 'Pausch.' })
    expect(p.bezeichnung).toBe('Anlieferung bis 10 km (Hin- und Rückfahrt)')
  })
})

describe('pruefePreislisteEintrag', () => {
  it('nimmt Komma-Preise und lässt leere Stufen weg', () => {
    const r = pruefePreislisteEintrag({ art: 'geruest', gruppe: ' ZIFA P2 ', bezeichnung: 'max. 0,90 m', staffel: [{ ab: 1, preis: '24,37' }, { ab: 5, preis: '16,64' }] })
    expect(r).toMatchObject({ ok: true, eintrag: { gruppe: 'ZIFA P2', staffel: [{ ab: 1, preis: 24.37 }, { ab: 5, preis: 16.64 }] } })
  })
  it('verlangt Art, Gerüst, Standhöhe und einen Preis', () => {
    expect(pruefePreislisteEintrag({ art: 'x', bezeichnung: 'a', staffel: [{ ab: 1, preis: 1 }] }).ok).toBe(false)
    expect(pruefePreislisteEintrag({ art: 'geruest', gruppe: '', bezeichnung: 'a', staffel: [{ ab: 1, preis: 1 }] }).ok).toBe(false)
    expect(pruefePreislisteEintrag({ art: 'geruest', gruppe: 'G', bezeichnung: '', staffel: [{ ab: 1, preis: 1 }] }).ok).toBe(false)
    expect(pruefePreislisteEintrag({ art: 'geruest', gruppe: 'G', bezeichnung: 'a', staffel: [] }).ok).toBe(false)
    expect(pruefePreislisteEintrag({ art: 'geruest', gruppe: 'G', bezeichnung: 'a', staffel: [{ ab: 1, preis: 'abc' }] }).ok).toBe(false)
  })
  it('Anlieferung hat genau einen Pauschalpreis', () => {
    expect(pruefePreislisteEintrag({ art: 'anlieferung', bezeichnung: 'bis 10 km', staffel: [{ ab: 1, preis: 57.98 }] })).toMatchObject({ ok: true, eintrag: { gruppe: 'Anlieferung' } })
    expect(pruefePreislisteEintrag({ art: 'anlieferung', bezeichnung: 'bis 10 km', staffel: [{ ab: 1, preis: 1 }, { ab: 5, preis: 2 }] }).ok).toBe(false)
  })
})
