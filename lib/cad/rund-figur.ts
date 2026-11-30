// ============================================================
// SCAFFOLD OS – Rund- und Vorn-rund-Vorlage für den Umriss-Zeichner (Aufmaß manuell, CAD-Formular)
// Reine Logik: liefert eine Figur (Eckpunkte in m) aus denselben Funktionen wie der Haus-Assistent und der Gerüst-Maker.
// Näherung: Die Rundung besteht aus geraden Kanten.
// ============================================================

import { rundUmriss, vornRundUmriss, VORNRUND_MIN_KANTEN, VORNRUND_MAX_KANTEN, type UmrissPunkt } from '@/lib/calculations/cad-umriss'

export type RundFigurArt = 'rund' | 'vornrund'

export interface RundFigurEingabe {
  art: RundFigurArt
  /** Durchmesser (rund) bzw. Breite (vorn rund) in m */
  breiteM: number
  /** nur vorn rund: Tiefe des geraden Teils in m */
  geradeM: number
  kanten: number
  /** Verschiebung nach rechts, damit die Figur neben vorhandenen liegt */
  versatzX?: number
}

export const RUND_FIGUR_START: RundFigurEingabe = { art: 'rund', breiteM: 10, geradeM: 6, kanten: 12 }

export function pruefeRundFigur(e: RundFigurEingabe): string | null {
  if (!Number.isFinite(e.breiteM) || e.breiteM < 2.5 || e.breiteM > 100) return `${e.art === 'rund' ? 'Durchmesser' : 'Breite'} bitte zwischen 2,5 und 100 m eingeben.`
  if (e.art === 'vornrund' && (!Number.isFinite(e.geradeM) || e.geradeM < 0.5 || e.geradeM > 100)) return 'Tiefe des geraden Teils bitte zwischen 0,5 und 100 m eingeben.'
  const [von, bis] = e.art === 'rund' ? [6, 60] : [VORNRUND_MIN_KANTEN, VORNRUND_MAX_KANTEN]
  if (!Number.isFinite(e.kanten) || e.kanten < von || e.kanten > bis) return `Kanten bitte zwischen ${von} und ${bis} eingeben.`
  return null
}

/** Figur aus der Vorlage; null bei ungültigen Werten (Text über pruefeRundFigur). */
export function rundFigur(e: RundFigurEingabe): UmrissPunkt[] | null {
  if (pruefeRundFigur(e)) return null
  const u = e.art === 'rund' ? rundUmriss(e.breiteM, e.kanten) : vornRundUmriss(e.breiteM, e.geradeM, e.kanten)
  const dx = e.versatzX ?? 0
  return u.map((p) => ({ x: Math.round((p.x + dx) * 100) / 100, z: p.z }))
}
