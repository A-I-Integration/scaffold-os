// ============================================================
// SCAFFOLD OS – Vorschlag für die Ladeliste aus dem Aufmaß (Positionsliste).
// Jede Flächenposition (Länge × Höhe) wird wie ein Fassadenabschnitt gerechnet – mit demselben Rechenkern und denselben
// Standardwerten wie die Stückliste aus dem Aufmaß nach Fassaden. Das Ergebnis ist ein Vorschlag und wird in der Ladeliste angepasst.
// ============================================================
import { baueScaffoldInput } from '@/lib/aufmass-scaffold-input'
import { calculateScaffoldMaterial } from '@/lib/calculations/scaffold-engine'
import type { ScaffoldInput } from '@/types/scaffold'
import type { MaterialPosition } from '@/lib/materialmanager'
import { leseLadeliste } from '@/lib/ladeliste'
import type { AufmassZeile } from '@/lib/schnellaufmass'
import { findeSystem, STANDARD_SYSTEM_ID } from '@/lib/calculations/geruest-systeme'

export interface LadeVorschlag {
  positionen: MaterialPosition[]
  /** berücksichtigte Abschnitte (Flächenpositionen mit Länge und Höhe, „Anzahl“ zählt mehrfach) */
  abschnitte: number
  /** Positionen des Aufmaßes, aus denen kein Material gerechnet wird (Länge, Stück, Pauschal oder ohne Maße) */
  ohneVorschlag: number
}
const MAX_GLEICHE = 50

/** Gerüstsystem und Feldlänge für den Vorschlag. Jeder Betrieb arbeitet mit seinem System, deshalb wird es gewählt und nie fest vorgegeben. */
export interface VorschlagWahl { systemId?: string; feldlaengeM?: number }
/** Gültige Wahl: unbekanntes System → Standard der Software; Feldlänge nur, wenn das System sie führt, sonst dessen Standard. */
export function wahlNormal(w: VorschlagWahl = {}): { systemId: string; feldlaengeM: number } {
  const system = findeSystem(w.systemId) ?? findeSystem(STANDARD_SYSTEM_ID)!
  const feld = w.feldlaengeM !== undefined && system.feldlangenM.includes(w.feldlaengeM) ? w.feldlaengeM : system.standardFeldlangeM
  return { systemId: system.id, feldlaengeM: feld }
}

export function ladeVorschlag(zeilen: AufmassZeile[], wahl: VorschlagWahl = {}): LadeVorschlag {
  const w = wahlNormal(wahl)
  const abschnitte: { bezeichnung: string; laenge: string; hoehe: string }[] = []
  let ohne = 0
  for (const z of zeilen) {
    if (z.art !== 'flaeche' || z.laenge === null || z.hoehe === null) { ohne++; continue }
    const n = Math.min(MAX_GLEICHE, Math.max(1, Math.round(z.anzahl ?? 1)))
    for (let i = 0; i < n; i++) abschnitte.push({ bezeichnung: n > 1 ? `${z.text} (${i + 1})` : z.text, laenge: String(z.laenge), hoehe: String(z.hoehe) })
  }
  if (abschnitte.length === 0) return { positionen: [], abschnitte: 0, ohneVorschlag: ohne }
  const [erste, ...weitere] = abschnitte
  const eingabe = baueScaffoldInput({}, { laenge: erste.laenge, hoehe: erste.hoehe, abschnitte: weitere }, { system: w.systemId, feldlange: String(w.feldlaengeM) }, {}) as unknown as ScaffoldInput
  const liste = calculateScaffoldMaterial(eingabe).materialList
  const positionen = leseLadeliste(liste.map((m) => ({ name: m.name, quantity: m.quantity, unit: m.unit, articleNumber: m.articleNumber, weightKg: m.weightKg })))
  return { positionen, abschnitte: abschnitte.length, ohneVorschlag: ohne }
}
