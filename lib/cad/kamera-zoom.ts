// ============================================================
// SCAFFOLD OS – CAD: Zoom der 3D-Kamera (reine Werte und Logik)
//
// Das Mausrad zoomt auf die Stelle unter dem Zeiger (wie in CAD-Programmen üblich), nicht auf die Bildmitte.
// Nah heran bis auf ein einzelnes Bauteil (Kupplung, Spindel); weit hinaus bis zum ganzen Gelände.
// ============================================================

/** kleinster Abstand der Kamera zum Blickpunkt (m): nah genug für ein einzelnes Bauteil */
export const ZOOM_NAH_M = 0.8
/** größter Abstand (m) */
export const ZOOM_FERN_M = 150

/** Detailstufe nach Kameraabstand: 0 = voll, 1 = vereinfacht, 2 = grob. Schwellen wie bisher (ab 5 m gerechnet), damit sich die Darstellung nicht ändert. */
export function lodStufe(distanzM: number): 0 | 1 | 2 {
  const anteil = (distanzM - 5) / (ZOOM_FERN_M - 5)
  return anteil > 0.8 ? 2 : anteil > 0.55 ? 1 : 0
}
