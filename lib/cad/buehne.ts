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
  /** Hanggelände: ruhiger Ton nah an der Bühne, damit Gebäude und Gerüst im Vordergrund stehen */
  gelaende: string
  /** Grundgrenze aus dem Plan: schmale, zurückhaltende Linie */
  grundgrenze: string
}

/** Halbe Breite der Grundgrenze-Linie am Boden in m (vorher 0,09 = 18 cm breit und orange) */
export const GRUNDGRENZE_HALBE_BREITE_M = 0.035

export const BUEHNE_HELL: BuehnenFarben = { oben: '#f6f8fb', unten: '#dde4ec', rasterZelle: '#d3dbe5', rasterHaupt: '#bcc7d4', schatten: 0.3, gelaende: '#9aa596', grundgrenze: '#55606f' }
export const BUEHNE_DUNKEL: BuehnenFarben = { oben: '#0b1220', unten: '#1c2942', rasterZelle: '#263349', rasterHaupt: '#34435e', schatten: 0.5, gelaende: '#34425a', grundgrenze: '#8fa0b8' }

/** Gebäude im Arbeitsmodus: helle, warme Wand und ein klar abgesetztes Dach in gedecktem Ziegelrot (zwei Flächenfarben, sonst nichts) */
export const GEBAEUDE_FARBEN = { wand: '#ece7de', dach: '#a65a44' } as const

/**
 * Licht der Bühne: weniger Grundhelligkeit und etwas mehr gerichtetes Licht als in Präsentation/Statik,
 * damit Schatten auf Gelände und Fassade sichtbar werden und das Modell Tiefe bekommt.
 */
// Werte am laufenden Modell im Browser eingestellt (06.12.2026): mit der vorherigen Umgebungshelligkeit 0,6 hellte das
// Rundumlicht jede Schattenseite auf – Gelände und Hauswand verschmolzen, Schatten waren nicht zu sehen.
export const BUEHNEN_LICHT = { grund: 0.25, himmel: 0.25, sonne: 2.2, umgebung: 0.25 } as const
export const STUDIO_LICHT = { grund: 0.55, himmel: 0.35, sonne: 1.3, umgebung: 0.6 } as const

export function buehnenFarben(dunkel: boolean): BuehnenFarben {
  return dunkel ? BUEHNE_DUNKEL : BUEHNE_HELL
}

/** Relative Helligkeit einer Hex-Farbe (0 = schwarz, 1 = weiß), für Kontrastprüfungen. */
export function helligkeit(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16)
  const k = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]
}
