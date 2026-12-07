// ============================================================
// SCAFFOLD OS – CAD: Werkzeug „Bauteil setzen“ (reine Logik)
//
// Das Werkzeug bleibt nach dem Setzen an, damit mehrere gleiche Teile (z. B. Anker) nacheinander gesetzt werden können.
// Das zuletzt gesetzte Teil ist gewählt; seine Eigenschaften (Position, Drehen, Duplizieren, Entfernen) sind auch bei
// aktivem Werkzeug sichtbar, damit man es ohne Umweg korrigieren kann. Esc beendet das Werkzeug.
// ============================================================

/** Hinweis unten im 3D-Bild, solange das Werkzeug an ist. */
export const SETZ_HINWEIS = '🧩 Bauteil setzen: auf das Gerüst klicken · jeder Klick setzt ein weiteres · Esc beendet'

/**
 * Sollen die Eigenschaften des gewählten Bauteils gezeigt werden?
 * Ohne Werkzeug immer. Mit Werkzeug nur für von Hand gesetzte Teile (also das eben gesetzte); beim Gerüstfeld-Werkzeug nie,
 * weil dort das Feld-Panel die Eingaben führt.
 */
export function eigenschaftenBeimSetzen(werkzeug: string | null, vonHandGesetzt: boolean): boolean {
  if (!werkzeug) return true
  if (werkzeug === 'geruestfeld') return false
  return vonHandGesetzt
}
