/**
 * Bühne der 3D-Ansicht: ruhiger Farbverlauf als Hintergrund, Boden nur als Schattenfläche, dezentes Raster.
 * Reine Darstellung – ändert nichts am Modell. Zwei Varianten: hell und dunkel (Schalter „Dunkler Hintergrund").
 */
export interface BuehnenFarben {
  /** Hintergrundverlauf von oben nach unten */
  oben: string
  unten: string
  /** Raster: feine Zellen und Hauptlinien */
  rasterZelle: string
  rasterHaupt: string
  /** Deckkraft des Schattens auf dem unsichtbaren Boden */
  schatten: number
}

export const BUEHNE_HELL: BuehnenFarben = { oben: '#f6f8fb', unten: '#dde4ec', rasterZelle: '#d3dbe5', rasterHaupt: '#bcc7d4', schatten: 0.2 }
export const BUEHNE_DUNKEL: BuehnenFarben = { oben: '#0b1220', unten: '#1c2942', rasterZelle: '#263349', rasterHaupt: '#34435e', schatten: 0.45 }

export function buehnenFarben(dunkel: boolean): BuehnenFarben {
  return dunkel ? BUEHNE_DUNKEL : BUEHNE_HELL
}

/** Relative Helligkeit einer Hex-Farbe (0 = schwarz, 1 = weiß), für Kontrastprüfungen. */
export function helligkeit(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16)
  const k = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]
}
