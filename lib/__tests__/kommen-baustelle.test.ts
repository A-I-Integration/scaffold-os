import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const q = readFileSync(join(process.cwd(), 'app/meine-touren/page.tsx'), 'utf8')

describe('Baustellenauswahl beim „Kommen“', () => {
  it('Auswahlfeld ist vorhanden und steht vor den Kommen/Gehen-Knöpfen', () => {
    expect(q).toContain('data-testid="kommen-baustelle"')
    expect(q.indexOf('data-testid="kommen-baustelle"')).toBeLessThan(q.indexOf('▶ Kommen'))
  })
  it('gewählte Baustelle geht vor dem heutigen Einsatz in den Eintrag', () => {
    expect(q).toContain('project_id: (stempelWahl ?? heutigerEinsatz?.id) || null')
  })
  it('ohne Wahl bleibt der heutige Einsatz vorausgewählt', () => {
    expect(q).toContain("value={stempelWahl ?? heutigerEinsatz?.id ?? ''}")
  })
})
