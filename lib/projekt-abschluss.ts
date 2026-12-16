// ============================================================
// SCAFFOLD OS – Nach der Schlussrechnung: Projekt abschließen und archivieren (eine Rückfrage, überall gleich)
// Benutzt von der Rechnungen-Seite und vom Projekt-Cockpit. Archivieren ist jederzeit rückgängig zu machen
// (Projektliste, Filter Archiv → „nur Archiv“ → „Wiederherstellen“).
// ============================================================

export const ABSCHLUSS_FRAGE = 'Schlussrechnung ist angelegt.\n\nProjekt jetzt als abgeschlossen führen und archivieren?\n\nDas Projekt verschwindet dann aus Listen und Dashboard. Du findest es in der Projektliste unter Archiv → „nur Archiv“ und kannst es dort mit einem Klick wiederherstellen.'
export const ABSCHLUSS_FEHLER = 'Die Rechnung ist angelegt, das Projekt konnte aber nicht archiviert werden: '
export const ABSCHLUSS_NACHHOLEN = '\n\nDu kannst es später in der Projektliste über „Archivieren“ nachholen.'

/** Setzt Status abgeschlossen + Archiv, danach die Dispo-Phase „abgerechnet“ (nur Zusatz). Liefert eine Fehlermeldung oder null. */
export async function projektAbschliessen(projectId: string, holen: typeof fetch = fetch): Promise<string | null> {
  try {
    const ar = await holen('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projectId, status: 'completed', archiviert: true }) })
    const aj = await ar.json().catch(() => ({}))
    if (!ar.ok || !aj.success) throw new Error(aj.error || 'Fehler ' + ar.status)
    try { await holen('/api/disposition/baustellen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projectId, dispo_phase: 'abgerechnet' }) }) } catch { /* Phase ist nur Zusatz */ }
    return null
  } catch (e) {
    return ABSCHLUSS_FEHLER + (e instanceof Error ? e.message : 'unbekannter Fehler') + ABSCHLUSS_NACHHOLEN
  }
}

/** Fragt (window.confirm) und schließt bei Ja ab. Gibt zurück: 'archiviert' | 'abgelehnt' | Fehlertext. */
export async function frageUndSchliesseAb(projectId: string, frage: (t: string) => boolean = (t) => window.confirm(t)): Promise<'archiviert' | 'abgelehnt' | string> {
  if (!frage(ABSCHLUSS_FRAGE)) return 'abgelehnt'
  const fehler = await projektAbschliessen(projectId)
  return fehler ?? 'archiviert'
}
