import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { leseDxfUmriss } from '@/lib/cad/dxf-umriss'
import { planPunkte, fassadenAusPlan, uebernimmPlan, hatVorhandeneFassaden } from '../aufmass-planerkennung'
import { cockpitAus } from '../aufmass-cockpit'
import { leseOeffnungen } from '../aufmass-oeffnungen'
import { setzeFassade } from '../aufmass-fassaden'

const lies = (d: string) => { const e = leseDxfUmriss(readFileSync(join(process.cwd(), 'lib/cad/__tests__/daten', d), 'utf8')); if (!e.ok) throw new Error('nicht gelesen'); return e }
const HAUS = lies('musterhaus-12-50x9-00.dxf')
const BLATT = lies('blatt-grundriss-ansichten-12x8x6.dxf')
let n = 0
const id = () => `o${++n}`

describe('Prüfliste zur Zeichnung', () => {
  it('Musterhaus: alles erkannt', () => {
    expect(planPunkte(HAUS).map((p) => [p.id, p.status, p.text])).toEqual([
      ['kontur', 'erkannt', 'Rechteck, 12,50 × 9,00 m'],
      ['massstab', 'erkannt', 'Millimeter laut Zeichnung'],
      ['hoehe', 'erkannt', '6,00 m (aus der Beschriftung)'],
      ['oeffnungen', 'erkannt', '20 Fenster, 1 Tür an 4 Seiten'],
      ['dach', 'erkannt', 'Satteldach, First 9,40 m'],
    ])
  })
  it('Testblatt: Öffnungen sind zu prüfen, weil eine Seite nur vermutet ist und zwei Ansichten fehlen', () => {
    const p = planPunkte(BLATT)
    expect(p.map((x) => x.status)).toEqual(['erkannt', 'erkannt', 'erkannt', 'pruefen', 'erkannt'])
    expect(p[3].text).toContain('3 Fenster'.replace('3', '5'))
    expect(p[3].text).toContain('übernommen als rechts – bitte prüfen')
    expect(p[4].text).toBe('Flachdach')
  })
  it('unlesbare Datei: ein Punkt „fehlt“ mit dem Grund', () => {
    expect(planPunkte(leseDxfUmriss('kein dxf'))).toEqual([{ id: 'kontur', name: 'Gebäudekontur', status: 'fehlt', text: 'Die Datei ist keine lesbare DXF im Text-Format (ASCII).' }])
  })
})

describe('Fassaden aus der Zeichnung', () => {
  it('Rechteck: vier Seiten mit Länge, Höhe und ihren Öffnungen von links nach rechts (von außen gesehen)', () => {
    const f = fassadenAusPlan(HAUS)
    expect(f.map((x) => [x.name, x.laengeM, x.hoeheM, x.oeffnungen.length])).toEqual([['Hauptfassade', 12.5, 6, 7], ['Rückseite', 12.5, 6, 6], ['Linke Seite', 9, 6, 4], ['Rechte Seite', 9, 6, 4]])
    // Ansicht Süd der Datei: Fenster bei 1,50 / 5,00 / 9,00 m von links, Tür bei 7,20 m
    expect([...new Set(f[0].oeffnungen.filter((o) => o.art === 'fenster').map((o) => o.abstandM))]).toEqual([1.5, 5, 9])
    expect(f[0].oeffnungen.find((o) => o.art === 'tuer')).toMatchObject({ abstandM: 7.2, bruestungM: 0, breiteM: 1.01 })
    // Ansicht Nord ist gespiegelt gezeichnet: 12,50 − (9,00 + 1,51) = 1,99 …
    expect([...new Set(f[1].oeffnungen.map((o) => o.abstandM))]).toEqual([1.99, 5.99, 9.49])
    // Ansicht Ost: Fenster bei 2,00 und 5,50 m von links
    expect([...new Set(f[3].oeffnungen.map((o) => o.abstandM))]).toEqual([2, 5.5])
  })
  it('jede Öffnung liegt innerhalb ihrer Fassade', () => {
    for (const e of [HAUS, BLATT]) for (const f of fassadenAusPlan(e)) for (const o of f.oeffnungen) {
      expect(o.abstandM).toBeGreaterThanOrEqual(0)
      expect(o.abstandM + o.breiteM).toBeLessThanOrEqual(f.laengeM + 0.001)
    }
  })
})

describe('Übernahme in Schritt 2', () => {
  const alt = { dachform: '', lastklasse: 4, laenge: '5', hoehe: '3', abschnitte: [{ bezeichnung: 'Alt', laenge: '1', hoehe: '1' }], balkone: [{ abschnitt: '0', bezeichnung: 'A' }, { abschnitt: '1', bezeichnung: 'B' }] }
  const r = uebernimmPlan(alt, HAUS, id)
  it('vier Fassaden, 21 Öffnungen, Dachform; übrige Angaben bleiben, Balkone nur an der Hauptfassade', () => {
    expect([r.fassaden, r.oeffnungen]).toEqual([4, 21])
    expect(r.step2).toMatchObject({ laenge: '12,50', hoehe: '6,00', dachform: 'Satteldach', firsthoehe: '9,40', lastklasse: 4, hauptAusPlan: true, balkone: [{ abschnitt: '0', bezeichnung: 'A' }] })
    expect(uebernimmPlan({}, BLATT, id).step2.firsthoehe).toBeUndefined()   // Flachdach: kein First
    expect((r.step2.abschnitte as { bezeichnung: string; laenge: string; ausPlan: boolean }[]).map((a) => [a.bezeichnung, a.laenge, a.ausPlan])).toEqual([['Rückseite', '12,50', true], ['Linke Seite', '9,00', true], ['Rechte Seite', '9,00', true]])
    expect(leseOeffnungen(r.step2, 0)).toHaveLength(7)
    expect(leseOeffnungen(r.step2, 3)).toHaveLength(4)
  })
  it('das Cockpit zeigt alle vier als erfasst und als „aus dem Plan“; Speichern von Hand bestätigt eine Fassade', () => {
    const c = cockpitAus({ data: { step2: r.step2 } })
    expect([c.erfasst, c.flaecheM2, c.fassaden.every((f) => f.ausPlan)]).toEqual([4, 258, true])
    const b = setzeFassade(r.step2, 2, { bezeichnung: 'Linke Seite', laenge: '9,00', hoehe: '6,00' })
    if ('fehler' in b) throw new Error(b.fehler)
    expect(cockpitAus({ data: { step2: b.step2 } }).fassaden.map((f) => !!f.ausPlan)).toEqual([true, true, false, true])
    expect(leseOeffnungen(b.step2, 2)).toHaveLength(4)
  })
  it('vorhandene Maße werden erkannt, damit vor dem Ersetzen gefragt werden kann', () => {
    expect([hatVorhandeneFassaden(alt), hatVorhandeneFassaden({}), hatVorhandeneFassaden(null), hatVorhandeneFassaden({ laenge: '', hoehe: '', abschnitte: [] })]).toEqual([true, false, false, false])
  })
})
