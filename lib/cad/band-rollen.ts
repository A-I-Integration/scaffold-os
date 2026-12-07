// ============================================================
// SCAFFOLD OS – CAD: Menüband seitlich rollen (reine Logik)
//
// Passen die Gruppen eines Reiters nicht in die Breite, lässt sich das Band seitlich rollen. Damit man das auch sieht,
// zeigt das Band am Rand einen Pfeil, solange dort noch Werkzeuge verdeckt sind.
// ============================================================

export interface RollZustand { links: boolean; rechts: boolean }

/** Wo ist noch etwas verdeckt? `toleranz` fängt Rundung bei gezoomter Oberfläche ab. */
export function rollZustand(scrollLeft: number, sichtbarBreite: number, inhaltBreite: number, toleranz = 2): RollZustand {
  if (!(inhaltBreite > sichtbarBreite + toleranz)) return { links: false, rechts: false }
  return { links: scrollLeft > toleranz, rechts: scrollLeft + sichtbarBreite < inhaltBreite - toleranz }
}

/** Schrittweite je Pfeilklick: gut drei Viertel der sichtbaren Breite, damit der Anschluss erkennbar bleibt. */
export const rollSchritt = (sichtbarBreite: number): number => Math.max(120, Math.round(sichtbarBreite * 0.8))
