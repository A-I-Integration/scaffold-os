import { describe, it, expect } from 'vitest'
import fs from 'fs'
import { istPlanbar, REST_FILTER_PLANBAR, NICHT_PLANBARE_ROLLEN } from '../personal-planung'

describe('Büro und Geschäftsführung: nicht in Planung und Zeiterfassung', () => {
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
    ['app/api/zeiterfassung/route.ts'],
    ['lib/actions/employees.ts'],
  ])('%s nutzt die zentrale Regel', (datei) => {
    expect(fs.readFileSync(datei, 'utf8')).toMatch(/REST_FILTER_PLANBAR|NICHT_PLANBARE_ROLLEN/)
  })
})
