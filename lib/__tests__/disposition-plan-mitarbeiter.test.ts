import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { ROLE_ACCESS } from '../seiten-rollen'

const lies = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('Disposition: Mitarbeiter sehen nur den Plan (lesen)', () => {
  it('Mitarbeiter dürfen die Seite öffnen', () => {
    expect(ROLE_ACCESS['/disposition']).toContain('mitarbeiter')
  })
  it('die Lese-API liefert keine Abwesenheiten, Aufgaben, Material oder Fahrzeuge', () => {
    const q = lies('app/api/disposition/plan-lesen/route.ts')
    expect(q).not.toMatch(/absences|dispo_aufgaben|dispo_materialbewegungen|vehicles|dispo_sperren/)
    expect(q).not.toMatch(/method:\s*'(POST|PATCH|DELETE|PUT)'/)
    expect(q).toContain("'mitarbeiter'")
  })
  it('die Schreib-API der Disposition bleibt für Mitarbeiter gesperrt', () => {
    expect(lies('app/api/disposition/einsaetze/route.ts')).toContain("const ROLLEN = ['admin', 'disponent', 'bauleiter']")
  })
  it('die Lese-Ansicht hat keine Knöpfe zum Ändern', () => {
    const k = lies('components/DispositionPlanLesen.tsx')
    expect(k).not.toMatch(/\+ Einsatz|Bearbeiten|method:|<select/)
  })
  it('Seite wählt für Rolle mitarbeiter die Lese-Ansicht', () => {
    expect(lies('app/disposition/page.tsx')).toMatch(/rolle === 'mitarbeiter'\) return <DispositionPlanLesen/)
  })
})
