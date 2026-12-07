// ============================================================
// SCAFFOLD OS – Geschosse eines Plans zueinander ausrichten.
//
// Die Geschoss-Grundrisse liegen auf dem Blatt nebeneinander; wie sie übereinander gehören, sagt die Lage auf dem Blatt nicht.
// Bisher wurden sie mittig übereinandergelegt. Das ist falsch, sobald ein Geschoss nur an EINER Seite zurückspringt
// (z. B. Obergeschoss bündig an der Westwand, daneben eine Dachterrasse über der Garage).
//
// Verlässlicher Bezug: die Schnittmarken. Jede Schnittlinie (z. B. „A“, „03 A“) ist in jedem Grundriss an derselben Stelle
// des Gebäudes eingetragen, mit je einer Marke an beiden Enden. Decken sich die Marken, liegen die Geschosse richtig.
// ============================================================
import type { PlanText } from './grundriss-finden'

export type Rahmen = [number, number, number, number] // x0, y0, x1, y1 in Seiten-Punkten (y nach unten)

/** Beschriftung einer Schnittmarke: ein einzelner Großbuchstabe, optional mit Blatt-/Plannummer davor („A“, „03 A“, „1 B“) */
const MARKE = /^(\d{1,3}\s*)?[A-Z]$/

export interface SchnittMarken {
  /** senkrechte Schnittlinie (Marken über und unter dem Grundriss): Beschriftung → x der Marken */
  senkrecht: Map<string, number>
  /** waagerechte Schnittlinie (Marken links und rechts): Beschriftung → y der Marken */
  waagerecht: Map<string, number>
}

/**
 * Schnittmarken eines Grundrisses: gleich beschriftete Markenpaare, die den Grundriss zwischen sich haben.
 * Quer zur Schnittlinie muss die Marke im Bereich des Grundrisses liegen – so greift keine Marke des Nachbar-Grundrisses.
 * Längs der Linie darf sie weiter weg stehen (Schnittlinien laufen oft über Terrassen und Außenanlagen hinaus), höchstens
 * das 1,2-Fache der Ausdehnung des Grundrisses.
 */
export function schnittMarken(texte: PlanText[], rahmen: Rahmen): SchnittMarken {
  const [x0, y0, x1, y1] = rahmen
  const b = x1 - x0, h = y1 - y0
  const randX = b * 1.2, randY = h * 1.2
  const tolX = Math.max(6, b * 0.02), tolY = Math.max(6, h * 0.02)
  const senkrecht = new Map<string, number>(), waagerecht = new Map<string, number>()
  const jeMarke = new Map<string, PlanText[]>()
  for (const t of texte) {
    const s = t.s.trim().replace(/\s+/g, ' ')
    if (!MARKE.test(s)) continue
    if (t.x < x0 - randX || t.x > x1 + randX || t.y < y0 - randY || t.y > y1 + randY) continue
    jeMarke.set(s, [...(jeMarke.get(s) ?? []), t])
  }
  for (const [s, liste] of jeMarke) {
    for (let i = 0; i < liste.length; i++) for (let j = i + 1; j < liste.length; j++) {
      const p = liste[i], q = liste[j]
      // senkrechte Linie: gleiche x-Lage, eine Marke über, eine unter dem Grundriss
      if (!senkrecht.has(s) && Math.abs(p.x - q.x) <= tolX && Math.min(p.y, q.y) < y0 + h * 0.15 && Math.max(p.y, q.y) > y1 - h * 0.15 && p.x > x0 - tolX && p.x < x1 + tolX) senkrecht.set(s, (p.x + q.x) / 2)
      // waagerechte Linie: gleiche y-Lage, eine Marke links, eine rechts
      if (!waagerecht.has(s) && Math.abs(p.y - q.y) <= tolY && Math.min(p.x, q.x) < x0 + b * 0.15 && Math.max(p.x, q.x) > x1 - b * 0.15 && p.y > y0 - tolY && p.y < y1 + tolY) waagerecht.set(s, (p.y + q.y) / 2)
    }
  }
  return { senkrecht, waagerecht }
}

/**
 * Versatz (Seiten-Punkte), der ein Geschoss so verschiebt, dass seine Schnittmarken auf denen des Hauptgeschosses liegen.
 * Je Richtung nur, wenn beide Grundrisse eine gleich beschriftete Marke haben; sonst undefined (Aufrufer nimmt seine bisherige Regel).
 * Ein Versatz, der das Geschoss weit neben das Hauptgeschoss schieben würde, gilt als Fehlgriff und wird verworfen.
 */
export function versatzAusSchnittMarken(haupt: { rahmen: Rahmen; marken: SchnittMarken }, geschoss: { rahmen: Rahmen; marken: SchnittMarken }): { dxPt?: number; dyPt?: number } {
  const gemeinsam = (a: Map<string, number>, b: Map<string, number>) => { for (const [s, v] of a) if (b.has(s)) return v - (b.get(s) as number); return undefined }
  const [hx0, hy0, hx1, hy1] = haupt.rahmen, [gx0, gy0, gx1, gy1] = geschoss.rahmen
  const out: { dxPt?: number; dyPt?: number } = {}
  const dx = gemeinsam(haupt.marken.senkrecht, geschoss.marken.senkrecht)
  if (dx !== undefined) {
    const spiel = (hx1 - hx0) * 0.35
    if (gx0 + dx >= hx0 - spiel && gx1 + dx <= hx1 + spiel) out.dxPt = dx
  }
  const dy = gemeinsam(haupt.marken.waagerecht, geschoss.marken.waagerecht)
  if (dy !== undefined) {
    const spiel = (hy1 - hy0) * 0.35
    if (gy0 + dy >= hy0 - spiel && gy1 + dy <= hy1 + spiel) out.dyPt = dy
  }
  return out
}
