// ============================================================
// SCAFFOLD OS – Kollisions-Meldung für das berechnete Gerüstmodell.
// Gezählt wird nur, was wirklich kollidiert: tragende Gerüstteile untereinander mit der genauen Quader-Prüfung
// (lib/cad/kollision.ts; Berührung zählt nicht, erst ein Viertel des kleineren Teils im anderen).
// Die frühere grobe Prüfung („Mittelpunkte unter 10 cm“, „Mittelpunkt im Begrenzungsquader des Hauses“) ist entfernt: sie nahm das
// Haus um z = 0 zentriert an, im Modell liegt es versetzt, und meldete deshalb schon bei einem einfachen Rechteck-Haus die Rahmen,
// Beläge und Geländer der Vorderseite als „im Gebäude“. Gerüst gegen Gebäude prüft die Regelprüfung genau, sobald eine Gebäudehülle vorliegt.
// ============================================================
import type { CADModel } from '@/lib/calculations/cad-engine'
import { pruefeGeruestUntereinander } from '@/lib/cad/kollision'

const NAME: Record<string, string> = { frame: 'Rahmen', deck: 'Belag', console: 'Konsole', ladder: 'Leiter', elevator: 'Aufzug', protection_roof: 'Schutzdach' }

export interface KollisionsMeldung { anzahl: number; text: string | null }

export function kollisionsMeldung(model: CADModel): KollisionsMeldung {
  const exakt = pruefeGeruestUntereinander(model.components3D)
  if (exakt.kollisionen.length === 0) return { anzahl: 0, text: null }
  const arten = new Map<string, number>()
  for (const k of exakt.kollisionen) {
    const n = NAME[k.typ] ?? k.typ
    arten.set(n, (arten.get(n) ?? 0) + 1)
  }
  const art = [...arten.entries()].sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}×`).join(', ')
  return { anzahl: exakt.kollisionen.length, text: `${exakt.kollisionen.length} Paare tragender Gerüstteile durchdringen sich (${art}) – bitte Planung prüfen.` }
}
