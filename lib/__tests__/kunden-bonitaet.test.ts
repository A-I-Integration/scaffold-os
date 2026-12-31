import { describe, it, expect } from 'vitest'
import { BEWERTUNGEN, bonitaetHinweise, liesBetrag, pruefeBonitaet } from '../kunden-bonitaet'

describe('Kundenbewertung, Kreditlimit, Vorkasse', () => {
  it('kennt genau die Stufen AAA bis C', () => {
    expect(BEWERTUNGEN).toEqual(['AAA', 'AA', 'A', 'B', 'C'])
  })

  it('liest Beträge in deutschem und technischem Format', () => {
    expect(liesBetrag('1.500,00')).toBe(1500)
    expect(liesBetrag('1500.5')).toBe(1500.5)
    expect(liesBetrag('25000')).toBe(25000)
    expect(liesBetrag(' 12,5 € ')).toBe(12.5)
    expect(liesBetrag('')).toBeNull()
    expect(liesBetrag(null)).toBeNull()
    expect(Number.isNaN(liesBetrag('abc') as number)).toBe(true)
  })

  it('bereinigt gültige Werte', () => {
    const c: Record<string, unknown> = { bewertung: ' aa ', kreditlimit: '10.000,00', vorkasse: 'true' }
    expect(pruefeBonitaet(c)).toBeNull()
    expect(c).toEqual({ bewertung: 'AA', kreditlimit: 10000, vorkasse: true })
  })

  it('leer = null bzw. false, unberührte Felder bleiben weg', () => {
    const c: Record<string, unknown> = { bewertung: '', kreditlimit: '', vorkasse: false }
    expect(pruefeBonitaet(c)).toBeNull()
    expect(c).toEqual({ bewertung: null, kreditlimit: null, vorkasse: false })
    const nurName: Record<string, unknown> = { name: 'x' }
    expect(pruefeBonitaet(nurName)).toBeNull()
    expect(nurName).toEqual({ name: 'x' })
  })

  it('lehnt unbekannte Stufe, Text und negative Limits ab', () => {
    expect(pruefeBonitaet({ bewertung: 'D' })).toMatch(/Bewertung unbekannt/)
    expect(pruefeBonitaet({ kreditlimit: 'viel' })).toMatch(/keine Zahl/)
    expect(pruefeBonitaet({ kreditlimit: -1 })).toMatch(/negativ/)
    expect(pruefeBonitaet({ kreditlimit: 1e12 })).toMatch(/zu hoch/)
  })

  it('Hinweis bei überschrittenem Limit, sonst Stand; Vorkasse eigener Hinweis', () => {
    const h = bonitaetHinweise({ kreditlimit: 10000, vorkasse: true }, 12500)
    expect(h.map((x) => x.art)).toEqual(['limit', 'vorkasse'])
    expect(h[0].text).toContain('10.000,00 €')
    expect(h[0].text).toContain('12.500,00 €')
    expect(h[0].text).toContain('2.500,00 €')
    expect(h[1].text).toBe('Nur gegen Vorkasse.')
    expect(bonitaetHinweise({ kreditlimit: 10000 }, 9999.99)[0].art).toBe('ok')
    expect(bonitaetHinweise({ kreditlimit: 10000 }, 10000)[0].art).toBe('ok')
  })

  it('kein Limit-Hinweis ohne Limit oder ohne geladene Forderung', () => {
    expect(bonitaetHinweise({}, 50000)).toEqual([])
    expect(bonitaetHinweise({ kreditlimit: null }, 50000)).toEqual([])
    expect(bonitaetHinweise({ kreditlimit: 100 }, null)).toEqual([])
    expect(bonitaetHinweise({ kreditlimit: 100, vorkasse: true }, null).map((x) => x.art)).toEqual(['vorkasse'])
  })
})

import { ohneBonitaetFuerNichtAdmin } from '../kunden-bonitaet'
describe('Bonität nur für Admin sichtbar', () => {
  const kunde = { id: 'k1', name: 'X', bewertung: 'C', kreditlimit: 5000, vorkasse: true }
  it('Admin bekommt alles unverändert', () => {
    expect(ohneBonitaetFuerNichtAdmin(kunde, 'admin')).toEqual(kunde)
  })
  it('andere Rollen bekommen die drei Felder nicht, der Rest bleibt', () => {
    for (const rolle of ['disponent', 'disposition', 'mitarbeiter', null, undefined]) {
      expect(ohneBonitaetFuerNichtAdmin(kunde, rolle)).toEqual({ id: 'k1', name: 'X' })
    }
  })
  it('verändert das Original nicht', () => {
    ohneBonitaetFuerNichtAdmin(kunde, 'disponent')
    expect(kunde.bewertung).toBe('C')
  })
})
