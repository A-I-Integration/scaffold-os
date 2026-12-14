/**
 * Doppelte Projekte vermeiden: beim Anlegen eines neuen Aufmaßes werden bestehende Projekte mit gleicher Baustellenadresse
 * (Straße mit Hausnummer) gefunden. Das ist ein Hinweis, keine Sperre: derselbe Kunde darf mehrere Baustellen haben,
 * und dieselbe Adresse kann bewusst für einen anderen Kunden angefragt sein.
 */
export interface ProjektKurz {
  id: string
  name: string | null
  adresse: string | null
  status?: string | null
  dispo_phase?: string | null
  archiviert_am?: string | null
}

export type DoppeltArt = 'gleicher-kunde' | 'anderer-kunde'
export interface DoppeltTreffer { projekt: ProjektKurz; art: DoppeltArt }

const grund = (t: string) => t
  .toLowerCase()
  .replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
  .replace(/str\./g, 'strasse ')
  .replace(/[^a-z0-9\s]/g, ' ')
  .replace(/str(?=\s|\d|$)/g, 'strasse')
  .replace(/([a-z])(\d)/g, '$1 $2')
  .replace(/\s+/g, ' ')
  .trim()

/** Straße mit Hausnummer (Teil vor dem ersten Komma), normalisiert. Ohne Hausnummer: leer (zu unscharf für einen Treffer). */
export function strasseSchluessel(adresse: string | null | undefined): string {
  const teil = String(adresse ?? '').split(',')[0] ?? ''
  const s = grund(teil)
  return /\d/.test(s) && /[a-z]/.test(s) ? s : ''
}

const namensSchluessel = (n: string | null | undefined) => grund(String(n ?? '')).replace(/\b(gmbh|co|kg|ag|ug|e k|ohg|gbr|mbh)\b/g, '').replace(/\s+/g, ' ').trim()

export function findeDoppelte(neu: { name: string; adresse: string }, projekte: ProjektKurz[], ausser?: string | null): DoppeltTreffer[] {
  const ad = strasseSchluessel(neu.adresse)
  if (!ad) return []
  const nm = namensSchluessel(neu.name)
  const treffer: DoppeltTreffer[] = []
  for (const p of projekte) {
    if (ausser && p.id === ausser) continue
    if (strasseSchluessel(p.adresse) !== ad) continue
    const gleich = nm.length > 0 && namensSchluessel(p.name) === nm
    treffer.push({ projekt: p, art: gleich ? 'gleicher-kunde' : 'anderer-kunde' })
  }
  // gleicher Kunde zuerst
  return treffer.sort((a, b) => (a.art === b.art ? 0 : a.art === 'gleicher-kunde' ? -1 : 1)).slice(0, 5)
}
