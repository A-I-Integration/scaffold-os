// ============================================================
// SCAFFOLD OS – Welche Projekte die Tabelle „Letzte Projekte“ im Dashboard zeigt (reine Logik)
//
// Die Monatsauswahl richtet sich nach dem Tag, an dem das Projekt angelegt wurde. Eine ältere Anfrage, die jetzt zum Auftrag wird,
// wäre dort im alten Monat versteckt. Deshalb gilt: Offene Aufträge (Vorlauf, Gerüst steht) stehen im aktuellen Monat immer mit
// in der Liste, und ein Klick auf eine Kennzahl zeigt alle Projekte dieser Gruppe aus allen Monaten.
// ============================================================

export type AnsichtsGruppe = 'vorlauf' | 'geruest_steht' | 'beendet'
export interface ListenProjekt { id: string; art?: string; gruppe?: string; created_at?: string }

export function projekteFuerAnsicht<T extends ListenProjekt>(p: { projectsByMonth: Record<string, T[]>; monat: string; aktuellerMonat: string; gruppe: AnsichtsGruppe | null }): T[] {
  const alle = Object.values(p.projectsByMonth).flat()
  const neuesteZuerst = (a: T, b: T) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''))
  if (p.gruppe) return alle.filter((x) => x.art !== 'Anfrage' && x.gruppe === p.gruppe).sort(neuesteZuerst)
  const imMonat = p.projectsByMonth[p.monat] || []
  if (p.monat !== p.aktuellerMonat) return imMonat
  const ids = new Set(imMonat.map((x) => x.id))
  const offene = alle.filter((x) => !ids.has(x.id) && x.art !== 'Anfrage' && (x.gruppe === 'vorlauf' || x.gruppe === 'geruest_steht')).sort(neuesteZuerst)
  return [...imMonat, ...offene]
}
