import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { speicherKnopf } from '@/lib/speicher-knopf'

const lies = (p: string) => readFileSync(p, 'utf8')

describe('Speichern im Ausschreibungsmanagement', () => {
  it('Knopf: blau normal, orange bei Änderungen, grün nach dem Speichern, Änderung schlägt grün', () => {
    expect(speicherKnopf(false, false, '').zustand).toBe('normal')
    expect(speicherKnopf(true, false, '').zustand).toBe('geaendert')
    expect(speicherKnopf(false, true, '').text).toBe('✓ Gespeichert')
    expect(speicherKnopf(true, true, '').zustand).toBe('geaendert')
    expect(speicherKnopf(true, true, 'Speichert …').text).toBe('Speichert …')
  })
  it('Kopfdaten: Knopf mit Zustand, Hinweis und Fehler direkt am Knopf, Warnung beim Schließen', () => {
    const q = lies('app/ausschreibungen/[id]/page.tsx')
    expect(q).toContain('data-testid="as-kopf-speichern"')
    expect(q).toContain('data-testid="as-kopf-hinweis"')
    expect(q).toContain('data-testid="as-kopf-fehler"')
    expect(q).toContain('setKopfGespeichert(true)')
    expect(q).toContain('Trotzdem schließen?')
    expect(q).toContain('keine Verbindung zum Server')
  })
  it.each([
    ['app/ausschreibungen/[id]/formular/[dateiId]/page.tsx', 'ff-speichern'],
    ['app/ausschreibungen/[id]/pdf-formular/[dateiId]/page.tsx', 'pf-speichern'],
    ['app/ausschreibungen/[id]/gaeb/[dateiId]/page.tsx', 'gaeb-speichern'],
  ])('%s nutzt den einheitlichen Speichern-Knopf', (datei, tid) => {
    const q = lies(datei)
    expect(q).toContain("from '@/lib/speicher-knopf'")
    expect(q).toContain(`data-testid="${tid}"`)
    expect(q).toContain('setGespeichert(true)')
  })
})
