// ============================================================
// SCAFFOLD OS – Lückenregel für Wände, die nicht auf Standardfelder aufgehen.
// Gilt im CAD (Feldteilung) und im Aufmaß (Materialrechnung) gleich.
// Statt zwei Passfeldern mit großem Überstand wird ein Feld weniger gebaut und die kleine Restlücke bis zur Ecke
// mit Konsolen und Rohren geschlossen.
// ANNAHMEN (keine Herstellerangabe, Grenzen bitte mit der Aufbau- und Verwendungsanleitung des Systems abgleichen):
// ============================================================

/** Ab diesem Überstand (m) wird statt zweier Passfelder ein Feld mit Restlücke gewählt. */
export const PASSFELD_UEBERSTAND_MAX_M = 1.0
/** So groß darf die Restlücke bis zur Ecke höchstens sein (m). */
export const LUECKE_MAX_M = 0.5

/**
 * Aufmaß-Variante: gleichmäßige Felder der Länge `feldM`. Liegt die Wand höchstens `LUECKE_MAX_M` über einem vollen Feldvielfachen,
 * wird ein Feld weniger gerechnet und die Lücke gemeldet. Sonst `null` (die Wand wird wie bisher aufgerundet).
 */
export function lueckeBeiGleichenFeldern(laengeM: number, feldM: number): { felder: number; lueckeM: number } | null {
  if (!(laengeM > 0) || !(feldM > 0)) return null
  const aufgerundet = Math.ceil(laengeM / feldM - 1e-9)
  if (aufgerundet < 2) return null
  const lueckeM = laengeM - (aufgerundet - 1) * feldM
  const ueberstandM = aufgerundet * feldM - laengeM
  if (lueckeM <= 0.005 || lueckeM > LUECKE_MAX_M + 1e-9 || ueberstandM <= PASSFELD_UEBERSTAND_MAX_M) return null
  return { felder: aufgerundet - 1, lueckeM: Math.round(lueckeM * 100) / 100 }
}

/** Menge zum Schließen einer Lücke je Lage (Näherung, Annahme): 1 Konsole und 2 Rohre in Lückenlänge. */
export const LUECKE_KONSOLEN_JE_LAGE = 1
export const LUECKE_ROHRE_JE_LAGE = 2
