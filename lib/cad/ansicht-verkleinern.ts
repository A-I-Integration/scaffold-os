// Verkleinert eine Leinwand (3D-Ansicht) für das Angebots-PDF. Mehr als maxBreite Pixel braucht das PDF nicht.
import type { GeladenesBild } from '@/lib/angebot-3d-ansicht'

export function zielGroesse(breite: number, hoehe: number, maxBreite: number): { w: number; h: number } {
  if (!(breite > 0) || !(hoehe > 0)) return { w: 0, h: 0 }
  const f = Math.min(1, maxBreite / breite)
  return { w: Math.max(1, Math.round(breite * f)), h: Math.max(1, Math.round(hoehe * f)) }
}

export function ansichtVerkleinern(quelle: HTMLCanvasElement, maxBreite: number): GeladenesBild | null {
  const { w, h } = zielGroesse(quelle.width, quelle.height, maxBreite)
  if (w === 0) return null
  const z = document.createElement('canvas'); z.width = w; z.height = h
  const ctx = z.getContext('2d'); if (!ctx) return null
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h) // durchsichtige Stellen weiß, sonst wird das PDF schwarz
  ctx.drawImage(quelle, 0, 0, w, h)
  return { dataUrl: z.toDataURL('image/png'), breite: w, hoehe: h }
}
