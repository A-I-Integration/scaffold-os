// ============================================================
// SCAFFOLD OS – CAD: Dach eines eingelesenen Gebäudes aus Traufe, First und Dachform (reine Logik)
//
// Im Gebäudemodell gilt: heightM = höchster Punkt (First), eavesHeightM = Traufe, roofHeightM = First − Traufe.
// Das 3D-Bild zeichnet das Dach aus roofHeightM; fehlt der Wert, steht ein Kasten bis zum First mit flachem Deckel.
// Deshalb werden die drei Werte immer zusammen und widerspruchsfrei gesetzt.
// ============================================================

export type DachForm = 'flachdach' | 'satteldach' | 'walmdach' | 'pultdach' | 'mansardendach'
export interface DachPatch { eavesHeightM: number; heightM: number; roofHeightM: number; roofForm?: DachForm }

export const DACH_NAME: Record<string, string> = { flachdach: 'Flachdach', satteldach: 'Satteldach', walmdach: 'Walmdach', pultdach: 'Pultdach', mansardendach: 'Mansarddach' }

/**
 * @param traufeM  Wandhöhe (Traufe)
 * @param firstM   höchster Punkt aus Plantext oder Ansicht; null = unbekannt
 * @param form     Dachform aus dem Plantext; undefined = nicht genannt
 * Regeln: Liegt der First mehr als 30 cm über der Traufe, ist das Dach geneigt – ohne genannte Form gilt Satteldach (Vorschlag).
 * Ohne First oder mit First auf Traufhöhe bleibt eine genannte geneigte Form stehen, die Dachhöhe ist dann 0 (bitte ergänzen);
 * ohne genannte Form wird nichts an der Dachform geändert. Flachdach hat immer Dachhöhe 0 und Höhe = Traufe.
 */
export function dachAusPlan(traufeM: number, firstM: number | null, form: DachForm | undefined): DachPatch {
  const r = (v: number) => Math.round(v * 100) / 100
  const geneigt = firstM !== null && firstM > traufeM + 0.3
  if (form === 'flachdach' || (!geneigt && form === undefined)) return { eavesHeightM: traufeM, heightM: form === 'flachdach' || firstM === null ? traufeM : Math.max(traufeM, firstM), roofHeightM: 0, ...(form ? { roofForm: form } : {}) }
  if (!geneigt) return { eavesHeightM: traufeM, heightM: traufeM, roofHeightM: 0, roofForm: form }
  return { eavesHeightM: traufeM, heightM: r(firstM as number), roofHeightM: r((firstM as number) - traufeM), roofForm: form ?? 'satteldach' }
}
