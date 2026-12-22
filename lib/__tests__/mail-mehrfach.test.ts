import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { ablageErgebnisText, weitereProjekte } from '../mail-mehrfach'

const projekte = [
  { id: 'a', name: 'Haus A', adresse: 'Weg 1', customer_id: 'k1' },
  { id: 'b', name: 'Zeta', adresse: null, customer_id: 'k2' },
  { id: 'c', name: 'Haus C', adresse: 'Allee 3', customer_id: 'k1' },
  { id: 'd', name: null, adresse: null, customer_id: null },
]

describe('weitereProjekte', () => {
  it('lässt den aktuellen Auftrag weg und stellt den gleichen Kunden voran', () => {
    const o = weitereProjekte(projekte, 'a', 'k1')
    expect(o.map((x) => x.id)).toEqual(['c', 'd', 'b'])
    expect(o[0].gleicherKunde).toBe(true)
    expect(o[0].text).toBe('Haus C · Allee 3')
    expect(o.find((x) => x.id === 'd')?.text).toBe('Unbenannte Baustelle')
  })
  it('ohne Kunde ist nichts „gleicher Kunde“', () => {
    expect(weitereProjekte(projekte, 'a', null).some((x) => x.gleicherKunde)).toBe(false)
  })
})

describe('ablageErgebnisText', () => {
  it('fasst die Ergebnisse zusammen', () => {
    expect(ablageErgebnisText(['abgelegt', 'abgelegt', 'schon', 'fehler'])).toBe('Mail bei 2 Auftrag/Aufträgen abgelegt, 1× war sie schon abgelegt, 1× fehlgeschlagen.')
    expect(ablageErgebnisText([])).toBe('Nichts ausgewählt.')
  })
})

describe('Einbindung im Mail-Panel', () => {
  const s = readFileSync('components/OutlookMailsPanel.tsx', 'utf8')
  it('Mehrfachablage vorhanden, Einzelablage bleibt', () => {
    expect(s).toContain('outlook-weitere-ablegen')
    expect(s).toContain("data-testid=\"outlook-ablegen\"")
    expect(s).toContain('Auch hier ablegen')
  })
  it('Ablage je Projekt über die vorhandene Schnittstelle', () => {
    expect(s).toContain("'/api/outlook/mails'")
    expect(s).toContain('SCHON_ABGELEGT')
  })
})
