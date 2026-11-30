// ============================================================
// SCAFFOLD OS – Dachlinie je Ansicht (Nord/Ost/Süd/West) aus dem Bild der Ansicht: Vorschlag, den der Mensch prüft.
// Die Ansichten sind im Plan Bilder; nur Koten-Dreiecke und Texte sind Vektoren. Die obere Dachkante wird aus den Pixeln gelesen
// (gelaende-linie-raster.ts: dachLinieAusPixeln) und über die Koten-Dreiecke in Meter umgerechnet. Gelesen wird die SILHOUETTE: In Nord-/Südansicht
// ist das bei Pultdach die hohe Kante, in Ost-/Westansicht die Neigung. Daraus folgt die niedrige Seite unabhängig von der Lage der Höhenmarken.
// ============================================================
import type { PlanQuelle } from './plan-rendern'
import type { PlanText } from './grundriss-finden'
import type { VektorFlaeche } from './pdf-vektoren'
import { kotenJeAnsicht, type Himmelsrichtung } from './koten-je-ansicht'
import { koteDreiecke, hoehenBezug, hoehenBezugMitReferenz, fassadenAusdehnung, dachLinieAusPixeln } from './gelaende-linie-raster'

export interface DachLinieAnsicht {
  art: Himmelsrichtung
  /** Höhe der Dachkante an der linken bzw. rechten Fassadenkante, so wie die Ansicht von außen gezeichnet ist (m) */
  linksM: number
  rechtsM: number
  /** Anteil der Bildspalten, die auf der Dachlinie liegen (0–1) */
  anteil: number
  /** false: Fassadenbreite im Bild passt nicht zur Gebäudelänge, Lage der Ecken geschätzt */
  sicher: boolean
}

/** Mindest-Höhenunterschied (m) zwischen den Enden, ab dem eine Dachlinie als geneigt gilt. */
export function neigungsSchwelleM(traufeM: number, firstM: number): number { return Math.max(0.5, 0.5 * (firstM - traufeM)) }

/**
 * Niedrige Seite des Pultdachs aus den gelesenen Dachlinien. Blick von außen: Südansicht schaut nach Norden (links = Westen), Nordansicht nach Süden (links = Osten),
 * Ostansicht nach Westen (links = Süden), Westansicht nach Osten (links = Norden). Steigt die Linie nach rechts, ist links niedrig.
 * Widersprechen sich die Ansichten oder ist keine geneigt, ist das Ergebnis null.
 */
export function niedrigeRichtungAusDachlinien(linien: DachLinieAnsicht[], traufeM: number, firstM: number): Himmelsrichtung | null {
  const schwelle = neigungsSchwelleM(traufeM, firstM)
  const links: Record<Himmelsrichtung, Himmelsrichtung> = { sued: 'west', nord: 'ost', ost: 'sued', west: 'nord' }
  const rechts: Record<Himmelsrichtung, Himmelsrichtung> = { sued: 'ost', nord: 'west', ost: 'nord', west: 'sued' }
  const stimmen: Himmelsrichtung[] = []
  for (const l of linien) {
    const d = l.rechtsM - l.linksM
    if (Math.abs(d) < schwelle) continue
    stimmen.push(d > 0 ? links[l.art] : rechts[l.art])
  }
  if (!stimmen.length || new Set(stimmen).size > 1) return null
  return stimmen[0]
}

export async function dachLinienAusAnsichten(
  q: PlanQuelle, nr: number, texte: PlanText[], flaechen: VektorFlaeche[], massstab: number, seitenLaengenM: number[], traufeM: number, firstM: number,
): Promise<DachLinieAnsicht[]> {
  const ptJeM = 72 / 0.0254 / massstab
  const ansichten = kotenJeAnsicht(texte).filter((a) => a.art !== 'schnitt')
  const dreiecke = koteDreiecke(flaechen)
  const out: DachLinieAnsicht[] = []
  // Erst alle Ansichten mit eigenem Höhenbezug; deren Median dient als Gegenprobe für Ansichten mit zu wenigen Koten
  const eigene = new Map<(typeof ansichten)[number], { k: number; paare: number } | null>(ansichten.map((a) => [a, a.art === 'schnitt' ? null : hoehenBezug(a.koten, dreiecke, ptJeM)]))
  const refKs = [...eigene.values()].filter((v): v is { k: number; paare: number } => !!v).map((v) => v.k).sort((x, y) => x - y)
  const refK = refKs.length ? refKs[Math.floor(refKs.length / 2)] : null
  for (const a of ansichten) {
    if (a.art === 'schnitt') continue
    const bezug = eigene.get(a) ?? (refK !== null ? hoehenBezugMitReferenz(a.koten, dreiecke, ptJeM, refK) : null)
    if (!bezug) continue
    const naechster = ansichten.filter((b) => b.y === a.y && b.x > a.x).map((b) => b.x).sort((x, y) => x - y)[0]
    const x0 = a.x - 10, w = Math.min(1000, (naechster ?? a.x + 1000) - x0 - 5), y0 = a.y, h = 330
    const bild = await q.ausschnitt(nr, 0, x0, y0, w, h, 3)
    if (!bild) continue
    const aus = { pxProPt: 3, x0Pt: x0, y0Pt: y0 }
    const ext = fassadenAusdehnung(bild, aus, ptJeM, seitenLaengenM)
    if (!ext) continue
    const d = dachLinieAusPixeln(bild, aus, bezug.k, ptJeM, ext.xLinksPt, ext.xRechtsPt, traufeM, firstM)
    if (d) out.push({ art: a.art, linksM: d.linksM, rechtsM: d.rechtsM, anteil: d.anteil, sicher: ext.sicher })
  }
  return out
}
