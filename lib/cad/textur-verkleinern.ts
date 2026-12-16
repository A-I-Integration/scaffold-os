// ============================================================
// SCAFFOLD OS – Große Texturen für die Anzeige verkleinern
// Drohnen-/Fotogrammetrie-Modelle bringen oft mehrere Texturen mit 8192 × 8192 Pixeln (je rund 350 MB Grafikspeicher).
// Für die Ansicht reichen 4096 × 4096. Maße und Geometrie bleiben unberührt, nur das Bild wird kleiner.
// ============================================================
import type { Object3D, Texture, Material } from 'three'

export const TEXTUR_MAX = 4096

/** Zielgröße: längste Seite höchstens max, Seitenverhältnis bleibt. null = nichts zu tun. */
export function texturZielgroesse(breite: number, hoehe: number, max = TEXTUR_MAX): { breite: number; hoehe: number } | null {
  if (!(breite > 0 && hoehe > 0) || Math.max(breite, hoehe) <= max) return null
  const f = max / Math.max(breite, hoehe)
  return { breite: Math.max(1, Math.round(breite * f)), hoehe: Math.max(1, Math.round(hoehe * f)) }
}

type Bild = { width?: number; height?: number; close?: () => void }

/** Verkleinert alle zu großen Texturen der Szene (jede Textur nur einmal). Fehler lassen die Originaltextur stehen. */
export async function verkleinereTexturen(szene: Object3D, max = TEXTUR_MAX): Promise<number> {
  if (typeof createImageBitmap !== 'function') return 0
  const texturen = new Set<Texture>()
  szene.traverse((o) => {
    const m = (o as { material?: Material | Material[] }).material
    for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
      for (const wert of Object.values(mat as unknown as Record<string, unknown>)) {
        if (wert && typeof wert === 'object' && (wert as Texture).isTexture) texturen.add(wert as Texture)
      }
    }
  })
  let anzahl = 0
  for (const t of texturen) {
    const bild = t.image as Bild | undefined
    const ziel = bild ? texturZielgroesse(bild.width ?? 0, bild.height ?? 0, max) : null
    if (!bild || !ziel) continue
    try {
      const neu = await createImageBitmap(bild as ImageBitmap, { resizeWidth: ziel.breite, resizeHeight: ziel.hoehe, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
      t.image = neu
      t.needsUpdate = true
      bild.close?.()
      anzahl++
    } catch { /* Originaltextur bleibt */ }
  }
  return anzahl
}
