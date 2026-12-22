import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fasseZuPauschale, summeAuswahl, zusammenfassbareIndizes, type PauschaleZeile } from '../freies-angebot-pauschale'

const z = (text: string, menge: string, einheit: string, ep: string, extra: Partial<PauschaleZeile> = {}): PauschaleZeile => ({ text, menge, einheit, ep, eventual: false, ...extra })
const angebot = (): PauschaleZeile[] => [
  z('Auf-/Abbau Keder-Pultdach', '1,00', 'Stk', '26.775,05'),
  z('Miete nach der Grundstandzeit', '1,00', 'Stk/Wo.', '1.050,00', { eventual: true }),
  z('Unterkonstruktion', '1,00', 'Stk', '16.000,00'),
  z('Titel', '', '', '', { titel: true }),
  z('Hinweis', '', '', '', { hinweis: true }),
  z('Seitenplanen', '2,00', 'Stk', '3.040,00'),
  z('Verankerung', '1,00', 'Stk', '2.025,00'),
  z('Stundenlohnarbeiten', '1,00', 'Std.', '75,00', { eventual: true }),
]

describe('Positionen zu einer Pauschale zusammenfassen', () => {
  it('nur feste Positionen sind zusammenfassbar', () => {
    expect(zusammenfassbareIndizes(angebot())).toEqual([0, 2, 5, 6])
  })
  it('Summe der Auswahl: Menge mal Einzelpreis', () => {
    expect(summeAuswahl(angebot(), [0, 2, 5, 6])).toBeCloseTo(50880.05, 2)
  })
  it('fasst zusammen, behält alle Texte, Eventualpositionen und Titel; neue Zeile an der Stelle der ersten', () => {
    const neu = fasseZuPauschale(angebot(), [0, 2, 5, 6], '')!
    expect(neu.map((x) => x.text.split('\n')[0])).toEqual(['Auf-/Abbau Keder-Pultdach', 'Miete nach der Grundstandzeit', 'Titel', 'Hinweis', 'Stundenlohnarbeiten'])
    const p = neu[0]
    expect(p.menge).toBe('1'); expect(p.einheit).toBe('psch'); expect(p.ep).toBe('50.880,05'); expect(p.eventual).toBe(false)
    for (const t of ['Auf-/Abbau Keder-Pultdach', 'Unterkonstruktion', 'Seitenplanen', 'Verankerung']) expect(p.text).toContain(t)
    expect(p.text).toContain('2 Stk Seitenplanen')
    expect(neu.filter((x) => x.eventual)).toHaveLength(2)
  })
  it('eigener Pauschalpreis wird übernommen', () => {
    const neu = fasseZuPauschale(angebot(), [0, 2], '40.000')!
    expect(neu[0].ep).toBe('40.000,00')
    expect(neu).toHaveLength(angebot().length - 1)
  })
  it('weniger als zwei Positionen oder ungültiger Preis: nichts ändern', () => {
    expect(fasseZuPauschale(angebot(), [0], '')).toBeNull()
    expect(fasseZuPauschale(angebot(), [0, 1], '')).toBeNull() // 1 ist eine Eventualposition
    expect(fasseZuPauschale(angebot(), [0, 2], 'abc')).toBeNull()
  })
  it('Verdrahtung in der Seite', () => {
    const q = readFileSync('app/freies-angebot/[id]/page.tsx', 'utf8')
    expect(q).toContain('data-testid="fa-pauschale-offen"'); expect(q).toContain('fasseZuPauschale(zeilen')
  })
})
