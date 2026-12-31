// ============================================================
// SCAFFOLD OS – Fassungen von Dokumenten (reine Logik, ohne Datenbank)
//
// Wird im selben Projekt ein Dokument gleichen Namens noch einmal hochgeladen, ist das die neue Fassung des Dokuments:
// Die Liste zeigt die neueste Fassung, die früheren bleiben darunter abrufbar. Nichts wird gelöscht oder überschrieben.
// Die Fassung wird aus Projekt, Dateiname und Hochladezeit abgeleitet – es braucht keine zusätzliche Spalte, und auch
// bereits vorhandene Dateien bekommen so ihre Fassungsnummer.
//
// Gleicher Name heißt: Groß-/Kleinschreibung, Endung und ein angehängtes „ (2)“, „_v2“, „-v2“ oder „ v2“ zählen nicht.
// Dokumente ohne Projekt werden nie zusammengefasst (gleicher Name heißt dort nicht, dass es dasselbe Dokument ist).
// ============================================================

export interface FassungsEintrag { projektId: string | null; name: string; datum: string | null; art?: string | null }

/** Name ohne Endung, ohne Kopie-/Versionszusatz, klein geschrieben. */
export function normalisiereDokumentName(name: string): string {
  let n = String(name || '').trim().toLowerCase().replace(/\.[a-z0-9]{1,5}$/, '')
  let alt = ''
  while (alt !== n) { alt = n; n = n.replace(/\s*\(\d{1,2}\)$/, '').replace(/[\s_-]+v\d{1,2}$/, '').trim() }
  return n
}

/** Schlüssel, unter dem Fassungen zusammengehören; null = wird nicht gruppiert. */
export function fassungsSchluessel(e: FassungsEintrag): string | null {
  if (!e.projektId) return null
  const n = normalisiereDokumentName(e.name)
  return n ? `${e.projektId}|${e.art ?? ''}|${n}` : null
}

export interface FassungsGruppe<T> {
  aktuell: T
  /** Nummer der aktuellen Fassung (1 = erste Fassung) */
  fassung: number
  /** frühere Fassungen, neueste zuerst */
  frueher: Array<{ eintrag: T; fassung: number }>
}

/**
 * Fasst Einträge zu Dokumenten mit Fassungen zusammen. Die Reihenfolge der Liste bleibt erhalten (nach dem Platz der
 * neuesten Fassung). Innerhalb einer Gruppe entscheidet das Datum; ohne Datum gilt der Eintrag als ältester, bei gleichem
 * Datum entscheidet die Reihenfolge in der Liste (weiter vorn = neuer, wie bei „neueste zuerst“).
 */
export function gruppiereFassungen<T>(liste: T[], lies: (t: T) => FassungsEintrag): Array<FassungsGruppe<T>> {
  const gruppen = new Map<string, number[]>()
  const reihenfolge: Array<number | string> = []
  liste.forEach((t, i) => {
    const s = fassungsSchluessel(lies(t))
    if (s === null) { reihenfolge.push(i); return }
    const g = gruppen.get(s)
    if (g) g.push(i); else { gruppen.set(s, [i]); reihenfolge.push(s) }
  })
  const zeit = (i: number) => { const d = lies(liste[i]).datum; const ms = d ? Date.parse(d) : NaN; return Number.isNaN(ms) ? -Infinity : ms }
  const aus: Array<FassungsGruppe<T>> = []
  for (const r of reihenfolge) {
    const idx = typeof r === 'number' ? [r] : gruppen.get(r)!
    // neueste zuerst: nach Zeit absteigend, bei Gleichstand der frühere Listenplatz zuerst
    const sortiert = [...idx].sort((a, b) => (zeit(b) - zeit(a)) || (a - b))
    const n = sortiert.length
    aus.push({
      aktuell: liste[sortiert[0]], fassung: n,
      frueher: sortiert.slice(1).map((i, k) => ({ eintrag: liste[i], fassung: n - 1 - k })),
    })
  }
  return aus
}

export const fassungText = (nr: number) => `Fassung ${nr}`
