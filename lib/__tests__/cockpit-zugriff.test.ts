import { describe, it, expect } from 'vitest'
import { darfCockpitVerwalten } from '../cockpit-zugriff-server'

describe('Cockpit-Zugriff verwalten', () => {
  it('nur Admin; Ersteinrichtung solange niemand freigeschaltet ist', () => {
    expect(darfCockpitVerwalten('admin', 'a', new Set())).toBe(true)
    expect(darfCockpitVerwalten('disponent', 'a', new Set())).toBe(false)
  })
  it('danach nur Freigeschaltete', () => {
    expect(darfCockpitVerwalten('admin', 'a', new Set(['a', 'b']))).toBe(true)
    expect(darfCockpitVerwalten('admin', 'c', new Set(['a', 'b']))).toBe(false)
  })
  it('Tabelle fehlt: niemand', () => {
    expect(darfCockpitVerwalten('admin', 'a', null)).toBe(false)
  })
})
