import { describe, it, expect } from 'vitest'
import { eigenschaftenBeimSetzen, SETZ_HINWEIS } from '../setz-werkzeug'

describe('Werkzeug „Bauteil setzen“', () => {
  it('ohne Werkzeug werden die Eigenschaften jedes gewählten Bauteils gezeigt', () => {
    expect(eigenschaftenBeimSetzen(null, false)).toBe(true)
    expect(eigenschaftenBeimSetzen(null, true)).toBe(true)
  })
  it('mit Werkzeug nur für das von Hand gesetzte Teil – berechnete Teile bleiben wie bisher verborgen', () => {
    expect(eigenschaftenBeimSetzen('console', true)).toBe(true)
    expect(eigenschaftenBeimSetzen('console', false)).toBe(false)
  })
  it('beim Gerüstfeld führt das Feld-Panel, die Eigenschaften bleiben zu', () => {
    expect(eigenschaftenBeimSetzen('geruestfeld', true)).toBe(false)
  })
  it('der Hinweis nennt Esc', () => {
    expect(SETZ_HINWEIS).toContain('Esc beendet')
  })
})
