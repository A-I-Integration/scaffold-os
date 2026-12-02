import { describe, expect, it } from 'vitest'
import { lvPfadGehoertZu, lvTempPfad } from '../lv-upload'

describe('LV-Upload-Pfad', () => {
  it('baut einen Pfad mit Benutzer und sicherem Namen', () => {
    expect(lvTempPfad('u1', 'LV Müller (2).pdf', 'abc')).toBe('lv-temp/u1/abc-LV_Muller_2_.pdf')
  })
  it('akzeptiert nur Pfade des eigenen Benutzers', () => {
    expect(lvPfadGehoertZu('u1', 'lv-temp/u1/abc-x.pdf')).toBe(true)
    expect(lvPfadGehoertZu('u1', 'lv-temp/u2/abc-x.pdf')).toBe(false)
    expect(lvPfadGehoertZu('u1', 'eingang/u1/x.pdf')).toBe(false)
  })
  it('lehnt Pfadtricks ab', () => {
    expect(lvPfadGehoertZu('u1', 'lv-temp/u1/../u2/x.pdf')).toBe(false)
    expect(lvPfadGehoertZu('u1', 'lv-temp/u1//x.pdf')).toBe(false)
    expect(lvPfadGehoertZu('u1', 'lv-temp/u1/a/b.pdf')).toBe(false)
  })
})
