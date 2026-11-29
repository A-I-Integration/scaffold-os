// ============================================================
// SCAFFOLD OS – Gerüst-Maker: aus wenigen Eingaben ein einfaches Gebäude für die vorhandene CAD-Berechnung.
// Keine eigene Rechnung: das Ergebnis geht unverändert durch generateCADModel (dieselben Regeln wie im CAD).
// Annahme: einfacher Quader mit Flachdach (Höhe = Höhe der obersten Gerüstkante-Bezug = Gebäudehöhe). Schematisch, kein Standsicherheitsnachweis.
// ============================================================

import type { BuildingParams } from '@/lib/calculations/cad-engine'
import { findeSystem } from '@/lib/calculations/geruest-systeme'

export type MakerSeite = 'front' | 'back' | 'left' | 'right'

export interface MakerEingabe {
  systemId: string
  laengeM: number
  tiefeM: number
  hoeheM: number
  seiten: MakerSeite[]
  breiteM: number
  treppe: boolean
}

export const MAKER_GRENZEN = { laengeM: [1, 100], tiefeM: [1, 100], hoeheM: [2, 60] } as const

/** Meldungen zu unbrauchbaren Eingaben; leer = berechenbar. */
export function pruefeMakerEingabe(e: MakerEingabe): string[] {
  const m: string[] = []
  const bereich = (wert: number, [von, bis]: readonly [number, number], name: string) => {
    if (!Number.isFinite(wert) || wert < von || wert > bis) m.push(`${name} bitte zwischen ${von} und ${bis} m eingeben.`)
  }
  bereich(e.laengeM, MAKER_GRENZEN.laengeM, 'Länge')
  bereich(e.tiefeM, MAKER_GRENZEN.tiefeM, 'Tiefe')
  bereich(e.hoeheM, MAKER_GRENZEN.hoeheM, 'Höhe')
  if (e.seiten.length === 0) m.push('Bitte mindestens eine Seite wählen.')
  const sys = findeSystem(e.systemId)
  if (!sys) m.push('Bitte ein System wählen.')
  else if (!sys.rahmenBreitenM.some((b) => Math.abs(b - e.breiteM) < 1e-6)) m.push('Diese Breite gibt es im gewählten System nicht.')
  return m
}

/** Eingabe → Gebäude für die CAD-Berechnung. */
export function makerZuGebaeude(e: MakerEingabe): BuildingParams {
  return {
    lengthM: e.laengeM, widthM: e.tiefeM, heightM: e.hoeheM, eavesHeightM: e.hoeheM, roofHeightM: 0,
    roofForm: 'flachdach', floors: Math.max(1, Math.round(e.hoeheM / 3)), floorHeightsM: [],
    windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0, setbackM: 0,
    sides: e.seiten.length ? [...e.seiten] : ['front'],
    geruestOptionen: { breiteM: e.breiteM, treppe: e.treppe },
  }
}

/** Gesamtgewicht aus Stückliste; Positionen ohne hinterlegtes Gewicht zählen nicht mit und werden gemeldet. */
export function makerGewicht(positionen: { quantity: number; weightKg: number }[]): { kg: number; ohneGewicht: number } {
  let kg = 0, ohne = 0
  for (const p of positionen) { if (p.weightKg > 0) kg += p.quantity * p.weightKg; else ohne++ }
  return { kg, ohneGewicht: ohne }
}
