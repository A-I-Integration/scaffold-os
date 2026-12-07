// ============================================================
// SCAFFOLD OS – CAD: Drehwinkel des Dreh-Griffs um die Hochachse (reine Logik)
//
// Der Dreh-Griff dreht nur um die Hochachse (y). Der Winkel darf NICHT aus den Euler-Winkeln (x, y, z) gelesen werden:
// dort läuft y nur von −90° bis +90°; eine Drehung um 135° erscheint als (180°, 45°, 180°), das Bauteil bekäme 45° statt 135°.
// Aus der Quaternion ist der Winkel über den ganzen Kreis eindeutig.
// ============================================================

export interface Quat { x: number; y: number; z: number; w: number }

/** Drehung um die Hochachse in Grad, im Bereich (−180, 180]; gegen den Uhrzeigersinn von oben gesehen positiv (wie three.js). */
export function hochachsenWinkelGrad(q: Quat): number {
  const grad = (2 * Math.atan2(q.y, q.w) * 180) / Math.PI
  const g = ((grad % 360) + 360) % 360
  const gerundet = Math.round((g > 180 ? g - 360 : g) * 1000) / 1000
  return gerundet === -180 ? 180 : gerundet === 0 ? 0 : gerundet
}
