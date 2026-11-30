// Baustellen mit Material vor Ort für den Foto-Rücklauf (Lager → Foto-Wareneingang → Material von der Baustelle).
export interface BaustellenBestand { project_id?: string | null; project?: { id?: string; name?: string } | null; quantity?: number | null }
export interface RuecklaufBaustelle { id: string; name: string; positionen: number; stueck: number }

/** Je Baustelle: Anzahl Artikel und Stück mit Bestand > 0. Zeilen ohne Baustelle oder ohne Bestand zählen nicht. Sortiert nach Name. */
export function ruecklaufBaustellen(bestand: BaustellenBestand[]): RuecklaufBaustelle[] {
  const g = new Map<string, RuecklaufBaustelle>()
  for (const s of bestand) {
    const q = s.quantity || 0
    const id = s.project_id || s.project?.id
    if (q <= 0 || !id) continue
    const e = g.get(id) || { id, name: s.project?.name || 'Baustelle', positionen: 0, stueck: 0 }
    e.positionen += 1; e.stueck += q; g.set(id, e)
  }
  return [...g.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'))
}
