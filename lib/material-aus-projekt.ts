// ============================================================
// SCAFFOLD OS – Materialliste aus dem gespeicherten Projekt (reine Logik)
// Dieselbe Quelle wie der Materialmanager: berechnete Stückliste (kiResult.materialList, auch unter step4),
// sonst die von Hand geschriebene Ladeliste. Grundlage für den Block „Material für das Lager“ im Projekt-Cockpit.
// ============================================================
import { fasseZusammen, type MaterialPosition } from '@/lib/materialmanager'
import { leseLadeliste } from '@/lib/ladeliste'

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const liste = (v: unknown): MaterialPosition[] => {
  const l = obj(v).materialList
  return Array.isArray(l) ? l.filter((p): p is MaterialPosition => !!p && typeof p === 'object' && typeof (p as MaterialPosition).name === 'string' && Number.isFinite(Number((p as MaterialPosition).quantity))) : []
}

export interface MaterialStand {
  /** 'berechnet' = Stückliste aus Berechnung oder CAD, 'ladeliste' = von Hand, 'keine' = nichts vorhanden */
  quelle: 'berechnet' | 'ladeliste' | 'keine'
  positionen: MaterialPosition[]
  /** zusammengefasst je Artikel (wie im Materialmanager) */
  zeilen: ReturnType<typeof fasseZusammen>
  /** Summe der Stückzahlen */
  stueck: number
  /** Gesamtgewicht in kg, wenn Gewichte bekannt sind, sonst 0 */
  gewichtKg: number
}

export function materialStandAusProjekt(data: unknown): MaterialStand {
  const d = obj(data)
  const step4 = obj(d.step4)
  const berechnet = [liste(step4.kiResult), liste(step4.ki_result), liste(d.kiResult)].find((l) => l.length) || []
  const hand = berechnet.length ? [] : leseLadeliste(d.ladeliste)
  const positionen = berechnet.length ? berechnet : hand
  const zeilen = fasseZusammen(positionen)
  return {
    quelle: berechnet.length ? 'berechnet' : hand.length ? 'ladeliste' : 'keine',
    positionen,
    zeilen,
    stueck: positionen.reduce((s, p) => s + (Number(p.quantity) || 0), 0),
    gewichtKg: Math.round(positionen.reduce((s, p) => s + (Number(p.quantity) || 0) * (Number(p.weightKg) || 0), 0)),
  }
}

/** Dateiname der Verladeliste, wie im Materialmanager */
export function verladelisteDateiname(projektName: unknown, endung: 'pdf' | 'xlsx'): string {
  const basis = String(projektName || 'Projekt').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'Projekt'
  return `Verladeliste-${basis}.${endung}`
}
