import { describe, it, expect } from 'vitest'
import { erkenneVorspruenge, vorsprungAlsCadBalkon } from '../scan-vorspruenge'
import type { AbwicklungSeite, Haupthaus } from '../abwicklung'

// Haus 10 × 8 m, Mitte (0,0), lange Achse = x, Wände 0..6 m hoch; Süd-Wand (y = −4) ist die „vorne“-Seite.
const wand = (nr: number, von: [number, number], bis: [number, number]): AbwicklungSeite => ({ nr, laengeM: Math.hypot(bis[0] - von[0], bis[1] - von[1]), hoeheMaxM: 6, hoeheMittelM: 6, flaecheM2: 0, abdeckungProzent: 100, fussMinM: 0, obenMittelM: 6, obenMaxM: 6, hauptbau: true, von, bis })
const waende = [wand(1, [-5, -4], [5, -4]), wand(2, [5, -4], [5, 4]), wand(3, [5, 4], [-5, 4]), wand(4, [-5, 4], [-5, -4])]
const haus: Haupthaus = { mitteX: 0, mitteY: 0, achseX: 1, achseY: 0, laengeM: 10, breiteM: 8, traufeM: 6, firstM: 6, bodenZM: 0, dachform: 'flachdach', hinweise: [] }

function platte(punkte: number[], x0: number, x1: number, yAussen: number, yWand: number, z: number) {
  for (let x = x0; x <= x1; x += 0.05) for (let y = Math.min(yAussen, yWand); y <= Math.max(yAussen, yWand); y += 0.05) punkte.push(x, y, z)
}
function wandPunkte(punkte: number[]) {
  for (let x = -5; x <= 5; x += 0.1) for (let z = 0; z <= 6; z += 0.1) punkte.push(x, -4, z)
}

describe('Vorsprünge im Scan', () => {
  it('erkennt einen Balkon 3 × 1,5 m vorne, Mitte x = 0,5, in 3 m Höhe', () => {
    const p: number[] = []; wandPunkte(p); platte(p, -1, 2, -5.5, -4, 3)
    const r = erkenneVorspruenge(p, 1, waende, haus)
    expect(r).toHaveLength(1)
    expect(r[0].side).toBe('front')
    expect(r[0].offsetAlongM).toBeCloseTo(0.5, 0)
    expect(r[0].widthM).toBeGreaterThan(2.8); expect(r[0].widthM).toBeLessThan(3.3)
    expect(r[0].depthM).toBeGreaterThan(1.3); expect(r[0].depthM).toBeLessThan(1.55)
    expect(r[0].ebenen).toBe(1)
  })
  it('zwei übereinanderliegende Platten = ein Balkon mit Stapel', () => {
    const p: number[] = []; wandPunkte(p); platte(p, -1, 2, -5.5, -4, 3); platte(p, -1, 2, -5.5, -4, 5.1 - 0.1 * 0)
    const r = erkenneVorspruenge(p, 1, waende, haus)
    // obere Platte (5,1 m) liegt über „Oberkante − 0,8“ = 5,2? nein: darunter → wird mitgezählt
    expect(r).toHaveLength(1)
    expect(r[0].ebenen).toBe(2)
  })
  it('schmales Rohr (Fallrohr) und Gelände werden nicht erkannt', () => {
    const p: number[] = []; wandPunkte(p)
    for (let z = 0; z <= 6; z += 0.05) for (let a = 0; a < 6.28; a += 0.5) p.push(2 + 0.05 * Math.cos(a), -4.1 + 0.05 * Math.sin(a), z)
    platte(p, -3, 3, -6, -4, 0.1)
    expect(erkenneVorspruenge(p, 1, waende, haus)).toEqual([])
  })
  it('Dachüberstand direkt unter der Oberkante zählt nicht', () => {
    const p: number[] = []; wandPunkte(p); platte(p, -5, 5, -4.6, -4, 5.9)
    expect(erkenneVorspruenge(p, 1, waende, haus)).toEqual([])
  })
  it('Balkon an der rechten Schmalseite: Seite und Offset quer', () => {
    const p: number[] = []; wandPunkte(p); platte(p, 5, 6.2, -1, 2, 3)
    const r = erkenneVorspruenge(p, 1, waende, haus)
    expect(r).toHaveLength(1)
    expect(r[0].side).toBe('right')
    expect(r[0].widthM).toBeGreaterThan(2.8)
  })
  it('CAD-Balkon: Geschoss aus Unterkante, Stapel → alleLagen, Modus wählbar', () => {
    const b = vorsprungAlsCadBalkon({ wandNr: 1, side: 'front', offsetAlongM: 1, widthM: 3, depthM: 1.4, untereKanteM: 3, ebenen: 2 }, 0, 3, 3, 'ausgespart')
    expect(b).toMatchObject({ id: 'scan-1', floorIndex: 1, alleLagen: true, modus: 'ausgespart', side: 'front' })
  })
})
