import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { KEINE_UEBERLAGERUNG, dupliziereBauteil } from '../bauteil-aenderungen'

describe('Bedienung beim manuellen Bearbeiten', () => {
  const t = readFileSync(join(process.cwd(), 'app/cad/page.tsx'), 'utf8')

  it('Duplizieren: die Kopie liegt versetzt und ihre Kennung steht sofort fest (wird danach ausgewählt)', () => {
    const r = dupliziereBauteil(KEINE_UEBERLAGERUNG, 'deck-1')
    expect(r.neueId).toBe('kopie-1-deck-1')
    expect(r.ueberlagerung.kopien[0].dx).toBeCloseTo(0.5, 6)
    // Seite: Kennung vor dem Setzen bestimmen, nicht im verzögert laufenden Setzer
    expect(t).toContain('const r = dupliziereBauteil(ueber, id)')
    expect(t).toContain('setSelectedComponent(r.neueId)')
    expect(t).not.toContain("let neueId = ''")
  })

  it('Statuszeile zählt ein einzeln gewähltes Bauteil mit', () => {
    // an der Statuszeile (neben den Einrast-Angaben), nicht am Menüband: dort steuert die Zahl die Mehrfach-Werkzeuge
    expect(t).toContain('einrasten, anschlussEinrasten, auswahlAnzahl: Math.max(mehrfach.length, selectedComponent ? 1 : 0),')
    expect(t.match(/auswahlAnzahl: Math\.max/g)!.length).toBe(1)
  })

  it('Karte „Hülle prüfen“ lässt sich einklappen, ohne die Hülle zu bestätigen', () => {
    expect(t).toContain("data-testid='huelle-einklappen'")
    expect(t).toContain("data-testid='huelle-ausklappen'")
    // Ausklapp-Knopf mit fester Farbe: im dunklen CAD wurde er weiß auf weiß
    expect(t.slice(t.indexOf("data-testid='huelle-ausklappen'"), t.indexOf("data-testid='huelle-ausklappen'") + 400)).toContain("background: '#f59e0b'")
    const stelle = t.slice(t.indexOf("data-testid='huelle-einklappen'") - 200, t.indexOf("data-testid='huelle-einklappen'") + 200)
    expect(stelle).not.toContain('setHuelleBestaetigt')
  })
})
