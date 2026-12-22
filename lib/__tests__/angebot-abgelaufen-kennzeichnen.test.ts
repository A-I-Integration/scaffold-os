import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fristStand, fristStandMitKennzeichnung, leseAbgelaufenAm } from '@/lib/angebot-haltefrist'
import { FRIST_AKTIONEN, FRIST_AKTION_TEXT } from '@/lib/angebot-frist-aktion'

describe('Angebot als abgelaufen kennzeichnen', () => {
  it('liest das Kennzeichnungsdatum nur, wenn es ein gültiges Datum ist', () => {
    expect(leseAbgelaufenAm({ angebotAbgelaufenAm: '2026-12-22' })).toBe('2026-12-22')
    expect(leseAbgelaufenAm({ angebotAbgelaufenAm: '' })).toBeNull()
    expect(leseAbgelaufenAm({ angebotAbgelaufenAm: '22.12.2026' })).toBeNull()
    expect(leseAbgelaufenAm(null)).toBeNull()
  })
  it('ein gekennzeichnetes Angebot zeigt dauerhaft „abgelaufen“, auch bei späterem Gültig-bis', () => {
    const s = fristStandMitKennzeichnung('2027-03-01', '2026-12-22', '2026-12-22')
    expect(s.stufe).toBe('abgelaufen')
    expect(s.text).toContain('22.12.2026')
  })
  it('ohne Kennzeichnung bleibt alles wie bisher', () => {
    expect(fristStandMitKennzeichnung('2027-03-01', '', '2026-12-22')).toEqual(fristStand('2027-03-01', '2026-12-22'))
  })
  it('die Aktion gibt es mit Text, und Verlängern hebt die Kennzeichnung auf', () => {
    expect(FRIST_AKTIONEN).toContain('abgelaufen')
    expect(FRIST_AKTION_TEXT.abgelaufen.titel).toBe('Als abgelaufen kennzeichnen')
    const s = readFileSync('components/auftragsliste/AuftragslisteSeite.tsx', 'utf8')
    expect(s).toContain("data: { angebotAbgelaufenAm: heute }")
    expect(s).toContain("angebotGueltigBis: neu, angebotAbgelaufenAm: ''")
    expect(readFileSync('components/auftragsliste/FristAblaufPanel.tsx', 'utf8')).toContain('frist-abgelaufen-los')
  })
})
