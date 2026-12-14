// ============================================================
// SCAFFOLD OS – Punktwolke so ins CAD legen, dass das Haus genau im Gerüst steht (reine Logik)
//
// Das Gerüst wird um ein Rechteck gebaut (Länge entlang x, Mitte x = 0, Rückseite am Haus: z-Mitte = −0,5 − Breite/2, wie beim GLB-Import).
// Die Anzeige legt die Punkte so ins Modell: Box-Mitte (x, z) in den Ursprung, Drehung um Y, Versatz; die tiefste Stelle liegt auf y = 0.
// Hier werden Drehung und Versatz berechnet, sowie das Gelände unterhalb des Hausfußes entfernt (sonst läge das Haus über dem Gerüstboden).
// ============================================================
import type { Haupthaus } from '@/lib/cad/abwicklung'

export interface HausPlatzierung {
  versatz: { x: number; z: number; grad: number }
  /** Punkte in Metern (x y z je Eckpunkt, Y oben) ohne das Gelände unterhalb des Hausfußes; Einheit der Anzeige danach: Meter */
  positionen: Float32Array
  farben: Uint8Array
  entfernt: number
}

/**
 * @param positionen Anzeige-Punkte (Y oben, auf `anzeigeMitte` zentriert, Einheit der Datei)
 * @param anzeigeMitte der Schwerpunkt, der beim Zentrieren abgezogen wurde (x, y, z der Datei)
 * @param faktor Dateieinheit → Meter
 */
export function platziereHaus(positionen: Float32Array, farben: Uint8Array, anzeigeMitte: [number, number, number], faktor: number, haus: Haupthaus, bodenAbstandM = 0.3): HausPlatzierung {
  const n = Math.floor(positionen.length / 3)
  // Datei (X, Y, Z-oben) → Anzeige (x, y-oben, z): x = X − mx, y = Z − mz, z = −(Y − my)  (siehe zObenNachYOben)
  const hausX = haus.mitteX / faktor - anzeigeMitte[0], hausZ = -(haus.mitteY / faktor - anzeigeMitte[1])
  const achseX = haus.achseX, achseZ = -haus.achseY
  const bodenY = (haus.bodenZM / faktor - anzeigeMitte[2]) * faktor // Meter in Anzeige-Höhe
  // Gelände unterhalb des Hausfußes ausblenden, damit die tiefste Stelle = Hausfuß ist
  const grenze = bodenY - bodenAbstandM
  let behalten = 0
  for (let i = 0; i < n; i++) if (positionen[i * 3 + 1] * faktor >= grenze) behalten++
  const pos = new Float32Array(behalten * 3), far = new Uint8Array(behalten * 3)
  let j = 0
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (let i = 0; i < n; i++) {
    if (positionen[i * 3 + 1] * faktor < grenze) continue
    pos[j * 3] = positionen[i * 3] * faktor; pos[j * 3 + 1] = positionen[i * 3 + 1] * faktor; pos[j * 3 + 2] = positionen[i * 3 + 2] * faktor
    far[j * 3] = farben[i * 3]; far[j * 3 + 1] = farben[i * 3 + 1]; far[j * 3 + 2] = farben[i * 3 + 2]
    const x = pos[j * 3], z = pos[j * 3 + 2]
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
    j++
  }
  // Die Anzeige zentriert auf die Box der (jetzt gefilterten) Punkte; Maße in Metern
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2
  const th = Math.atan2(achseZ, achseX)
  const c = Math.cos(th), s = Math.sin(th)
  const dx = hausX * faktor - cx, dz = hausZ * faktor - cz
  const rx = dx * c + dz * s, rz = -dx * s + dz * c
  const zielX = 0, zielZ = -0.5 - haus.breiteM / 2
  return { versatz: { x: zielX - rx, z: zielZ - rz, grad: (th * 180) / Math.PI }, positionen: pos, farben: far, entfernt: n - behalten }
}
