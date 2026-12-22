import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { vergleicheFassungen } from '../angebot-vergleich'
import type { FreiePosition } from '../freies-angebot'

const p = (text: string, menge: number, ep: number, extra: Partial<FreiePosition> = {}): FreiePosition => ({ text, menge, einheit: 'm²', ep, eventual: false, ...extra })

describe('vergleicheFassungen', () => {
  it('erkennt gleich, geändert (Menge, Preis), neu und entfällt mit Summen', () => {
    const alt = [p('Fassadengerüst', 100, 5), p('Schutzdach', 1, 200), p('Netz', 100, 1)]
    const neu = [p('Fassadengerüst', 120, 5), p('Schutzdach', 1, 200), p('Absperrung', 10, 3)]
    const v = vergleicheFassungen(alt, neu)
    expect(v.anzahl).toEqual({ gleich: 1, geaendert: 1, neu: 1, entfaellt: 1 })
    const g = v.zeilen.find((z) => z.text === 'Fassadengerüst')!
    expect(g.art).toBe('geaendert'); expect(g.aenderungen).toEqual(['Menge']); expect(g.differenzCent).toBe(10000)
    expect(v.zeilen.find((z) => z.text === 'Netz')!.differenzCent).toBe(-10000)
    expect(v.zeilen.find((z) => z.text === 'Absperrung')!.differenzCent).toBe(3000)
    expect(v.nettoAltCent).toBe(80000)
    expect(v.nettoNeuCent).toBe(80000 + 10000 - 10000 + 3000 - 0)
    expect(v.differenzCent).toBe(v.nettoNeuCent - v.nettoAltCent)
    expect(v.identisch).toBe(false)
  })
  it('ignoriert Groß-/Kleinschreibung und Leerzeichen, meldet Einzelpreisänderung', () => {
    const v = vergleicheFassungen([p('Fassaden  Gerüst', 1, 10)], [p('fassaden gerüst', 1, 12)])
    expect(v.zeilen[0].art).toBe('geaendert'); expect(v.zeilen[0].aenderungen).toEqual(['Einzelpreis']); expect(v.zeilen[0].differenzCent).toBe(200)
  })
  it('ordnet doppelte Texte der Reihe nach zu', () => {
    const v = vergleicheFassungen([p('Treppe', 1, 100), p('Treppe', 1, 200)], [p('Treppe', 1, 100), p('Treppe', 2, 200)])
    expect(v.anzahl).toEqual({ gleich: 1, geaendert: 1, neu: 0, entfaellt: 0 })
  })
  it('Titel und Hinweise zählen nicht; Eventualpositionen ohne Summe', () => {
    const alt = [p('Haus A', 0, 0, { titel: true }), p('Text', 0, 0, { hinweis: true }), p('Kran', 1, 500, { eventual: true })]
    const neu = [p('Haus B', 0, 0, { titel: true }), p('Kran', 1, 500, { eventual: false })]
    const v = vergleicheFassungen(alt, neu)
    expect(v.zeilen).toHaveLength(1)
    expect(v.zeilen[0].aenderungen).toEqual(['jetzt feste Position'])
    expect(v.zeilen[0].differenzCent).toBe(50000)
  })
  it('Mietdauer zählt in die Summe', () => {
    const v = vergleicheFassungen([p('Fahrgerüst', 2, 10, { einheit: 'Stk/Wo', zeitraum: 2 })], [p('Fahrgerüst', 2, 10, { einheit: 'Stk/Wo', zeitraum: 3 })])
    expect(v.zeilen[0].aenderungen).toEqual(['Mietdauer'])
    expect(v.zeilen[0].differenzCent).toBe(2000)
  })
  it('identische Fassungen und leere Listen', () => {
    expect(vergleicheFassungen([p('A', 1, 1)], [p('A', 1, 1)]).identisch).toBe(true)
    const l = vergleicheFassungen([], [])
    expect(l.identisch).toBe(true); expect(l.zeilen).toEqual([])
  })
})

describe('Einbindung', () => {
  it('Vergleich hängt im Hinweiskasten „Stand bei Annahme“ des freien Angebots', () => {
    const s = readFileSync('app/freies-angebot/[id]/page.tsx', 'utf8')
    expect(s).toContain('<FassungsVergleich alt={gespeichert.positionen_angebot as FreiePosition[]} neu={positionen.positionen} />')
    expect(s).toContain('data-testid="fa-stand-annahme-zurueck"')
  })
})
