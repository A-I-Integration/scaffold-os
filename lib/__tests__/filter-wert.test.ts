import { describe, it, expect } from 'vitest'
import { filterWert } from '../filter-wert'

describe('filterWert', () => {
  it('lässt UUIDs und Datumswerte unverändert', () => {
    expect(filterWert('3f2b8c1e-5a4d-4e0b-9c3a-1b2c3d4e5f60')).toBe('3f2b8c1e-5a4d-4e0b-9c3a-1b2c3d4e5f60')
    expect(filterWert('2026-12-17')).toBe('2026-12-17')
  })
  it('verhindert das Einschleusen weiterer Filter', () => {
    expect(filterWert('x&select=*')).toBe('x%26select%3D*')
    expect(filterWert('a,b')).toBe('a%2Cb')
  })
  it('macht aus null/undefined einen leeren Wert', () => {
    expect(filterWert(null)).toBe('')
    expect(filterWert(undefined)).toBe('')
  })
})
