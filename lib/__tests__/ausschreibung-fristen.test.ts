import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { faelligeAusschreibungen } from '../ausschreibung-fristen'

const a = (id: string, frist: string | null, status = 'in_bearbeitung') => ({ id, titel: `T${id}`, angebotsfrist: frist, status })

describe('Fällige Ausschreibungen fürs Dashboard', () => {
  const heute = '2026-12-21'
  it('nimmt Fristen der nächsten 14 Tage und überschrittene, sortiert nach Dringlichkeit', () => {
    const r = faelligeAusschreibungen([a('1', '2027-01-04T10:30:00'), a('2', '2026-12-20T00:00:00'), a('3', '2026-12-22T00:00:00')], heute)
    expect(r.map((x) => x.id)).toEqual(['2', '3', '1'])
    expect(r.map((x) => x.tage)).toEqual([-1, 1, 14])
    expect(r[2].uhrzeit).toBe('10:30')
    expect(r[1].uhrzeit).toBeNull()
  })
  it('lässt spätere Fristen, fehlende Fristen und erledigte Ausschreibungen weg', () => {
    const r = faelligeAusschreibungen([a('1', '2027-01-05T00:00:00'), a('2', null), a('3', '2026-12-30T00:00:00', 'abgegeben'), a('4', '2026-12-30T00:00:00', 'verworfen'), a('5', 'kaputt')], heute)
    expect(r).toEqual([])
  })
  it('Karte ist im Dashboard eingebaut', () => {
    expect(readFileSync(join(process.cwd(), 'app/dashboard/page.tsx'), 'utf8')).toContain('<AusschreibungFristCard />')
  })
})
