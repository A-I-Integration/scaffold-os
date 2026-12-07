// ============================================================
// SCAFFOLD OS – CAD: Menüs an der Maus bzw. unter einem Knopf richtig platzieren
//
// Die Oberfläche ist mit CSS-Zoom vergrößert (.os-shell, zoom 1,15). Mauskoordinaten (clientX/clientY) und
// getBoundingClientRect() sind Bildschirmpunkte; „left/top“ eines fest platzierten Menüs innerhalb der Shell werden
// dagegen mit dem Zoom multipliziert. Ohne Umrechnung erscheint ein Menü um 15 % zu weit rechts und unten
// (bei x = 1500 sind das 225 Punkte neben der Maus).
// ============================================================

/** Zoom der Shell; ohne Shell oder ohne Angabe 1. */
export function shellZoom(): number {
  if (typeof document === 'undefined') return 1
  const shell = document.querySelector('.os-shell')
  if (!shell) return 1
  const z = (shell as Element & { currentCSSZoom?: number }).currentCSSZoom ?? Number(getComputedStyle(shell).zoom)
  return Number.isFinite(z) && z > 0 ? z : 1
}

/**
 * Bildschirmpunkt → left/top für ein fest platziertes Element innerhalb der gezoomten Shell.
 * Das Element (Breite/Höhe in eigenen, ungezoomten Punkten) bleibt mit `rand` Abstand im Fenster.
 */
export function festPunkt(clientX: number, clientY: number, zoom: number, fenster: { breite: number; hoehe: number }, groesse: { breite: number; hoehe: number }, rand = 8): { left: number; top: number } {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1
  const klemme = (v: number, max: number) => Math.round(Math.max(rand, Math.min(v, max)))
  return {
    left: klemme(clientX / z, fenster.breite / z - groesse.breite - rand),
    top: klemme(clientY / z, fenster.hoehe / z - groesse.hoehe - rand),
  }
}
