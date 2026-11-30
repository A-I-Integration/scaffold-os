import { describe, it, expect } from 'vitest'
import { dachLinieAusPixeln } from '../gelaende-linie-raster'
import { niedrigeRichtungAusDachlinien, type DachLinieAnsicht } from '../dachlinie-aus-ansichten'

const ptJeM = 72 / 0.0254 / 100
// synthetisches Bild: weiß, dunkle Dachoberkante (links 5,9 m → rechts 6,9 m), dunkle Unterkante 0,5 m tiefer, Solar-Linie 0,3 m darüber auf der halben Breite
function bild(links: number, rechts: number, mitPv = true) {
  const pxProPt = 2, x0Pt = 100, y0Pt = 100, W = 700, H = 400
  const k = 100 + 260 // Seiten-y der Höhe 0
  const data = new Uint8Array(W * H * 4).fill(255)
  const setze = (x: number, y: number) => { if (y < 0 || y >= H) return; const i = (y * W + x) * 4; data[i] = data[i + 1] = data[i + 2] = 20 }
  const laenge = (W - 100) / pxProPt / ptJeM // Fassade von px 50 bis px 650
  for (let x = 50; x < 650; x++) {
    const xM = (x - 50) / pxProPt / ptJeM
    const h = links + ((rechts - links) * xM) / laenge
    const y = Math.round((k - h * ptJeM - y0Pt) * pxProPt)
    setze(x, y); setze(x, y + 1)
    const yu = Math.round((k - (h - 0.5) * ptJeM - y0Pt) * pxProPt); setze(x, yu); setze(x, yu + 1)
    if (mitPv && x > 200 && x < 420) { const yp = Math.round((k - (h + 0.3) * ptJeM - y0Pt) * pxProPt); setze(x, yp) }
  }
  return { bild: { data, width: W, height: H }, a: { pxProPt, x0Pt, y0Pt }, k, xL: x0Pt + 50 / pxProPt, xR: x0Pt + 650 / pxProPt }
}

describe('Dachlinie aus dem Bild', () => {
  it('liest die Dachoberkante, nicht die Unterkante und nicht die Solarmodule', () => {
    const t = bild(5.9, 6.9)
    const d = dachLinieAusPixeln(t.bild, t.a, t.k, ptJeM, t.xL, t.xR, 5.92, 6.94)!
    expect(d.linksM).toBeCloseTo(5.9, 1)
    expect(d.rechtsM).toBeCloseTo(6.9, 1)
  })
  it('flache Kante bleibt flach', () => {
    const t = bild(6.9, 6.9, false)
    const d = dachLinieAusPixeln(t.bild, t.a, t.k, ptJeM, t.xL, t.xR, 5.92, 6.94)!
    expect(Math.abs(d.rechtsM - d.linksM)).toBeLessThan(0.1)
  })
  it('keine Linie im Koten-Bereich: null statt Raten', () => {
    const t = bild(2.0, 2.5, false)
    expect(dachLinieAusPixeln(t.bild, t.a, t.k, ptJeM, t.xL, t.xR, 5.92, 6.94)).toBeNull()
  })
})

describe('niedrige Seite aus den Dachlinien', () => {
  const l = (art: DachLinieAnsicht['art'], a: number, b: number): DachLinieAnsicht => ({ art, linksM: a, rechtsM: b, anteil: 0.8, sicher: true })
  it('Ostansicht steigt nach rechts (Norden hoch) → Süden niedrig; Westansicht fällt nach rechts bestätigt', () => {
    expect(niedrigeRichtungAusDachlinien([l('ost', 5.9, 6.9)], 5.92, 6.94)).toBe('sued')
    expect(niedrigeRichtungAusDachlinien([l('ost', 5.9, 6.9), l('west', 6.9, 5.9)], 5.92, 6.94)).toBe('sued')
  })
  it('Nord- und Südansicht flach: keine Aussage; widersprüchliche Ansichten: null', () => {
    expect(niedrigeRichtungAusDachlinien([l('nord', 6.8, 6.9), l('sued', 6.8, 6.9)], 5.92, 6.94)).toBeNull()
    expect(niedrigeRichtungAusDachlinien([l('ost', 5.9, 6.9), l('west', 5.9, 6.9)], 5.92, 6.94)).toBeNull()
  })
  it('kleine Schwankung (0,4 m) zählt nicht als Neigung', () => {
    expect(niedrigeRichtungAusDachlinien([l('nord', 6.79, 7.19)], 5.92, 6.94)).toBeNull()
  })
})

import { hoehenBezugMitReferenz } from '../gelaende-linie-raster'
describe('Höhenbezug mit Referenz', () => {
  // Dreieck-Spitze y = 465 für +5,92 und y = 436 für +6,94: k = spitzeY + h·ptJeM ≈ 632,8
  const dreiecke = [{ x: 100, yMin: 455, yMax: 465, spitzeY: 465 }, { x: 400, yMin: 426, yMax: 436, spitzeY: 436 }]
  const koten = [{ hoeheM: 5.92, x: 100, y: 450 }, { hoeheM: 6.94, x: 400, y: 421 }]
  it('akzeptiert zwei Paare, die zur Referenz passen', () => {
    const r = hoehenBezugMitReferenz(koten, dreiecke, ptJeM, 632.8)!
    expect(r.paare).toBe(2); expect(r.k).toBeCloseTo(632.8, 0)
  })
  it('lehnt ab, wenn die Referenz nicht passt (andere Grundhöhe) oder nur ein Paar passt', () => {
    expect(hoehenBezugMitReferenz(koten, dreiecke, ptJeM, 700)).toBeNull()
    expect(hoehenBezugMitReferenz(koten.slice(0, 1), dreiecke, ptJeM, 632.8)).toBeNull()
  })
})
