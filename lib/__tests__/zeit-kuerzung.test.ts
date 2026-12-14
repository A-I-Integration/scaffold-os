import { describe, it, expect } from 'vitest'
import { wendeKuerzungAn, kuerzungText } from '../zeit-kuerzung'

describe('wendeKuerzungAn', () => {
  it('rechnet Original minus Kürzung, deutsches Komma erlaubt', () => {
    expect(wendeKuerzungAn({ basisStunden: 8, kuerzung: '1,5', grund: ' Leistung ' })).toEqual({ ok: true, hours: 6.5, kuerzung_stunden: 1.5, kuerzung_grund: 'Leistung' })
  })
  it('0 / leer hebt die Kürzung auf und löscht den Grund', () => {
    expect(wendeKuerzungAn({ basisStunden: 8, kuerzung: '', grund: 'alt' })).toEqual({ ok: true, hours: 8, kuerzung_stunden: 0, kuerzung_grund: null })
  })
  it('verlangt einen Grund, lehnt zu große und negative Kürzung ab', () => {
    expect(wendeKuerzungAn({ basisStunden: 8, kuerzung: 1, grund: '' }).ok).toBe(false)
    expect(wendeKuerzungAn({ basisStunden: 8, kuerzung: 8.01, grund: 'x' }).ok).toBe(false)
    expect(wendeKuerzungAn({ basisStunden: 8, kuerzung: 8, grund: 'x' })).toMatchObject({ ok: true, hours: 0 })
    expect(wendeKuerzungAn({ basisStunden: 8, kuerzung: -1, grund: 'x' }).ok).toBe(false)
    expect(wendeKuerzungAn({ basisStunden: 8, kuerzung: 'abc', grund: 'x' }).ok).toBe(false)
  })
  it('kuerzungText nur bei Kürzung > 0', () => {
    expect(kuerzungText({ kuerzung_stunden: 0 })).toBeNull()
    expect(kuerzungText({ kuerzung_stunden: 1.5, kuerzung_grund: 'Leistung' })).toBe('gekürzt um 1,50 h: Leistung')
  })
})
