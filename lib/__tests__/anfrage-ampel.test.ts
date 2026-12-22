import { readFileSync } from 'fs'
import { describe, it, expect } from 'vitest'
import { anfrageAmpel, seitText, stundenSeit } from '../anfrage-ampel'

describe('Ampel für neue Anfragen', () => {
  it('grün bis 24 Stunden, gelb bis 48, danach rot', () => {
    expect(anfrageAmpel(0)).toBe('gruen')
    expect(anfrageAmpel(23.9)).toBe('gruen')
    expect(anfrageAmpel(24)).toBe('gelb')
    expect(anfrageAmpel(47.9)).toBe('gelb')
    expect(anfrageAmpel(48)).toBe('rot')
    expect(anfrageAmpel(200)).toBe('rot')
  })
  it('rechnet Stunden seit dem Eingang', () => {
    const jetzt = Date.parse('2026-12-22T12:00:00Z')
    expect(stundenSeit('2026-12-22T10:00:00Z', jetzt)).toBe(2)
    expect(stundenSeit('2026-12-23T10:00:00Z', jetzt)).toBe(0)
    expect(stundenSeit(null, jetzt)).toBe(0)
    expect(stundenSeit('kein Datum', jetzt)).toBe(0)
  })
  it('schreibt die Wartezeit lesbar', () => {
    expect(seitText(0.01)).toBe('vor 1 Min.')
    expect(seitText(0.5)).toBe('vor 30 Min.')
    expect(seitText(5.7)).toBe('vor 5 Std.')
    expect(seitText(49)).toBe('vor 2 Tagen')
    expect(seitText(72)).toBe('vor 3 Tagen')
  })
})

describe('Dashboard-Karte Neue Anfragen', () => {
  const karte = readFileSync('components/dashboard/NeueAnfragenCard.tsx', 'utf8')
  const dash = readFileSync('app/dashboard/page.tsx', 'utf8')
  it('lädt nur Anfragen mit Status neu und öffnet die Anfrage', () => {
    expect(karte).toContain("fetch('/api/anfragen?status=neu'")
    expect(karte).toContain('router.push(`/externe-anfragen?id=${a.id}`)')
  })
  it('blendet sich ohne neue Anfragen aus und ist auf dem Dashboard eingebunden', () => {
    expect(karte).toContain('if (liste.length === 0) return null')
    expect(dash).toContain('<NeueAnfragenCard />')
  })
})
