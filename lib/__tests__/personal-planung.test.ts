import { describe, it, expect } from 'vitest'
import fs from 'fs'
import { istPlanbar, erfasstStunden, REST_FILTER_PLANBAR, REST_FILTER_ZEITERFASSUNG, NICHT_PLANBARE_ROLLEN, OHNE_ZEITERFASSUNG_ROLLEN } from '../personal-planung'

describe('Büro und Geschäftsführung: nicht in der Planung', () => {
  it('Rollen', () => {
    expect(istPlanbar('monteur')).toBe(true)
    expect(istPlanbar('bauleiter')).toBe(true)
    expect(istPlanbar('buero')).toBe(false)
    expect(istPlanbar('geschaeftsfuehrer')).toBe(false)
    expect(istPlanbar(null)).toBe(true)
  })
  it('Filter für die Datenbank', () => {
    expect(REST_FILTER_PLANBAR).toBe('role=not.in.(buero,geschaeftsfuehrer)')
    expect(NICHT_PLANBARE_ROLLEN).toHaveLength(2)
  })
  it.each([
    ['app/api/wochenplanung/route.ts'],
    ['app/api/wochenplanung/ki-vorschlag/route.ts'],
    ['app/api/kolonnen/route.ts'],
    ['lib/actions/employees.ts'],
  ])('%s nutzt die Planungsregel', (datei) => {
    expect(fs.readFileSync(datei, 'utf8')).toMatch(/REST_FILTER_PLANBAR|NICHT_PLANBARE_ROLLEN/)
  })
})

describe('Zeiterfassung: Büro erfasst Stunden, Geschäftsführung nicht', () => {
  it('Rollen', () => {
    expect(erfasstStunden('buero')).toBe(true)
    expect(erfasstStunden('monteur')).toBe(true)
    expect(erfasstStunden('geschaeftsfuehrer')).toBe(false)
    expect(erfasstStunden(null)).toBe(true)
  })
  it('Filter für die Datenbank', () => {
    expect(REST_FILTER_ZEITERFASSUNG).toBe('role=not.in.(geschaeftsfuehrer)')
    expect(OHNE_ZEITERFASSUNG_ROLLEN).toEqual(['geschaeftsfuehrer'])
  })
  it('Zeiterfassungs-Route nutzt die Zeiterfassungsregel, nicht die Planungsregel', () => {
    const quelle = fs.readFileSync('app/api/zeiterfassung/route.ts', 'utf8')
    expect(quelle).toContain('REST_FILTER_ZEITERFASSUNG')
    expect(quelle).not.toContain('REST_FILTER_PLANBAR')
  })
})
