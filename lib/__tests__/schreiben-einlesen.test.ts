import { describe, it, expect } from 'vitest'
import { leseSchreiben, einheitBereinigen } from '../schreiben-einlesen'

const MIT_PREISEN = `Position Menge EH Beschreibung Einzelpreis € Gesamtpreis €
1.0 100,00 m² Auf- und Abbau Fassadengerüst 8,00 800,00
Gerüstlagen nach Plan
2.0 100,00 m²/Wo Miete ab Fertigstellung 0,50 50,00
3.0 4 Stk. Zulage Verankerung 25,00 100,00

Hinweis: Genehmigung bauseits einzuholen.

Nettosumme EUR 950,00
USt. 19% EUR 180,50
Seite 1 von 1
IBAN DE00 0000`

const SCAN = `1.0 10,00 m? Aufbau Gerüst
Fortsetzung Text
2.0 10,00 m?/Wo Miete
3.0 5 Ifm Abstützung
8,00 80,00
0,50 5,00
15,00 75,00
Nettosumme EUR 160,00`

describe('leseSchreiben', () => {
  it('liest Positionen mit Preisen, Fortsetzungszeilen und Hinweis', () => {
    const r = leseSchreiben([MIT_PREISEN])
    const p = r.positionen.filter((x) => !x.hinweis)
    expect(p).toHaveLength(3)
    expect(p[0]).toMatchObject({ menge: 100, einheit: 'm²', ep: 8, gp: 800, preisGeprueft: true })
    expect(p[0].text).toContain('Gerüstlagen nach Plan')
    expect(p[2].einheit).toBe('Stk')
    expect(r.positionen.some((x) => x.hinweis)).toBe(true)
    expect(r.netto).toBe(950)
    expect(r.hinweise).toEqual([])
  })
  it('ordnet getrennte Preisblöcke nur bei stimmender Rechnung zu', () => {
    const r = leseSchreiben([SCAN])
    const p = r.positionen
    expect(p.map((x) => x.einheit)).toEqual(['m²', 'm²/Wo', 'lfm'])
    expect(p.map((x) => x.ep)).toEqual([8, 0.5, 15])
  })
  it('übernimmt keinen Preis, der nicht zur Rechnung passt', () => {
    const r = leseSchreiben(['1.0 10,00 m² Test 8,00 99,00'])
    expect(r.positionen[0].ep).toBeNull()
    expect(r.hinweise.length).toBeGreaterThan(0)
  })
  it('meldet, wenn keine Tabelle erkannt wird', () => {
    expect(leseSchreiben(['Hallo Welt']).hinweise[0]).toMatch(/keine Positionstabelle/)
  })
  it('bereinigt Einheiten', () => { expect(einheitBereinigen('Ifm')).toBe('lfm'); expect(einheitBereinigen('m?')).toBe('m²') })
})
