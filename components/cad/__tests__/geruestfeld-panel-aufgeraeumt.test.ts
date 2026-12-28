// @vitest-environment node
// Feld-Menü: oben nur das Wichtige (Länge, Lagen, Seite, Abstand, Setzen), alles andere hinter „Weitere Angaben“ – nichts entfernt.
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import GeruestfeldPanel from '../GeruestfeldPanel'
import { generateCADModel, type BuildingParams } from '@/lib/calculations/cad-engine'

const b = { lengthM: 12, widthM: 9, heightM: 8, floors: 2, floorHeightsM: [], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0.3, setbackM: 0, roofForm: 'flachdach', sides: { front: true, back: true, left: true, right: true } } as unknown as BuildingParams
const model = generateCADModel(b, 'layher-allround')
const nix = () => {}
const html = renderToStaticMarkup(createElement(GeruestfeldPanel, { model, gewaehlt: null, klickAktiv: false, onKlick: nix, onSetzen: nix, onAendern: nix, onVerschieben: nix, onLoeschen: nix, onZu: nix }))
const pos = (t: string) => html.indexOf(t)

describe('Gerüstfeld-Panel aufgeräumt', () => {
  it('Länge, Lagen, Seite, Abstand und Setzen stehen oben, vor „Weitere Angaben“', () => {
    const grenze = pos('Weitere Angaben')
    expect(grenze).toBeGreaterThan(0)
    for (const t of ['aria-label="Feldlänge"', 'aria-label="Anzahl Lagen"', 'aria-label="Seite"', 'aria-label="Abstand ab Seitenanfang"', '>Setzen<', 'Per Klick im Modell']) {
      expect(pos(t), t).toBeGreaterThan(-1)
      expect(pos(t), t).toBeLessThan(grenze)
    }
  })
  it('System, Breite, Geschosshöhe, Aufstand und Bauteil-Auswahl sind noch da, aber hinter „Weitere Angaben“', () => {
    const grenze = pos('Weitere Angaben')
    for (const t of ['aria-label="System"', 'aria-label="Gerüstbreite"', 'aria-label="Geschosshöhe"', 'aria-label="Aufstandshöhe"', 'aria-label="Konfiguration"']) {
      expect(pos(t), t).toBeGreaterThan(grenze)
    }
  })
  it('„Weitere Angaben“ ist zu (kein open-Attribut)', () => {
    expect(html).toMatch(/<details class="basis-full" data-testid="geruestfeld-weitere">/)
  })
  it('die Oberkante des Belags bleibt oben sichtbar', () => {
    expect(pos('Oberkante Belag')).toBeLessThan(pos('Weitere Angaben'))
  })
})
