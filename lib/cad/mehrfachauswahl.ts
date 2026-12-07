// Mehrfachauswahl im CAD: Shift+Klick und Auswahlrahmen. Reine Logik, ohne 3D/Oberfläche.

/** Shift+Klick: das Bauteil kommt zur Auswahl dazu oder fällt heraus. Ist noch keine Mehrfachauswahl da, zählt das aktuell einzeln gewählte Bauteil mit. */
export function schalteAuswahl(auswahl: readonly string[], einzeln: string | null, id: string): string[] {
  const basis = auswahl.length > 0 ? [...auswahl] : einzeln ? [einzeln] : []
  return basis.includes(id) ? basis.filter((x) => x !== id) : [...basis, id]
}

/** Auswahlrahmen: Kennungen aller Punkte (Bildschirmkoordinaten), die im aufgezogenen Rechteck liegen. Die Ecken dürfen in beliebiger Reihenfolge stehen. */
export function idsImRahmen(punkte: readonly { id: string; x: number; y: number }[], a: { x: number; y: number }, b: { x: number; y: number }): string[] {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y)
  return punkte.filter((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1).map((p) => p.id)
}

/** Auswahlrahmen mit gedrückter Shift-Taste ergänzt die bisherige Auswahl, sonst ersetzt er sie. Reihenfolge bleibt stabil, keine Doppelten. */
export function rahmenErgebnis(bisher: readonly string[], neu: readonly string[], ergaenzen: boolean): string[] {
  return ergaenzen ? [...bisher, ...neu.filter((x) => !bisher.includes(x))] : [...neu]
}

/** Zu kleiner Rahmen (versehentliches Klicken) zählt nicht als Auswahlrahmen. */
export function istEchterRahmen(a: { x: number; y: number }, b: { x: number; y: number }, mindestPx = 6): boolean {
  return Math.abs(a.x - b.x) >= mindestPx && Math.abs(a.y - b.y) >= mindestPx
}

// ── Nur wählen, was im Bild zu sehen ist ──
// Auswahlrahmen und „Alles auswählen“ dürfen keine Bauteile erfassen, die über Bauteilart, Seite oder Lage ausgeblendet sind:
// sonst würden Gruppenaktionen (Entfernen, Verschieben) Teile treffen, die man gar nicht sieht.
export interface SichtFilter {
  visibleTypes: Record<string, boolean>
  hiddenSides?: ReadonlySet<string>
  hiddenLevels?: ReadonlySet<number>
  /** Umriss-Gebäude: Feld → Kantenschlüssel („k0“ …); ohne Eintrag gilt die Seite aus der Feldkennung */
  seiteVonFeld?: ReadonlyMap<string, string>
}
interface SichtTeil { id: string; type: string; articleNumber?: string; fieldId?: string }

/** Treppenstufen sind Beläge, gehören in der Anzeige aber zur Bauteilart Treppe. */
const anzeigeTyp = (c: SichtTeil): string => (c.type === 'deck' && (c.articleNumber === 'ST-001' || c.articleNumber === 'ST-002') ? 'stair' : c.type)

/** Gleiche Regel wie beim Zeichnen des Modells: Bauteilart, Seite und Lage (Feldkennung „field-Seite-Lage-Feld“). Teile ohne Feld sind immer sichtbar. */
export function imBildSichtbar(c: SichtTeil, f: SichtFilter): boolean {
  if (f.visibleTypes[anzeigeTyp(c)] === false) return false
  if (!c.fieldId || !(f.hiddenSides?.size || f.hiddenLevels?.size)) return true
  const teile = c.fieldId.split('-')
  if (teile.length < 3) return true
  const seite = f.seiteVonFeld?.get(c.fieldId) ?? teile[1]
  if (f.hiddenSides?.has(seite)) return false
  const lage = parseInt(teile[2], 10)
  return !(!Number.isNaN(lage) && f.hiddenLevels?.has(lage))
}
