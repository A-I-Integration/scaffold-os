import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const q = readFileSync('app/api/ausschreibungen/route.ts', 'utf8')

describe('Fehlertext bei fehlender Kunden-Spalte (Phase 230)', () => {
  it('meldet die richtige SQL-Datei statt phase-171', () => {
    expect(q).toContain('phase-230-ausschreibung-kunde.sql')
    expect(q.indexOf('/customer_id/.test(t) && spalteFehlt(t)')).toBeGreaterThan(-1)
    // die Prüfung auf customer_id steht vor der allgemeinen Tabellen-Meldung
    const zeile = q.slice(q.indexOf('const migrationOder'))
    expect(zeile.indexOf('MIGRATION_230')).toBeLessThan(zeile.indexOf('fehler(MIGRATION, 503)'))
  })
})
