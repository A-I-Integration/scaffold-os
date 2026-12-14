// ============================================================
// SCAFFOLD OS – Drag and Drop überall: findet zu einer Stelle auf der Seite das passende Dateifeld (reine Logik, ohne DOM-Abhängigkeit)
//
// Regel: Ab der Stelle, über der die Datei schwebt, nach oben gehen bis ein Bereich mit einem aktiven Dateifeld kommt.
// Enthält dieser Bereich mehrere Dateifelder, ist unklar, wohin die Datei soll – dann wird nichts übernommen.
// Ist der Bereich sehr klein (z. B. nur ein Knopf), wird er nach oben vergrößert, solange er genau dieses eine Dateifeld enthält.
// ============================================================

export const DATEIFELD_SELEKTOR = 'input[type="file"]:not([disabled])'
const ENDE = new Set(['BODY', 'HTML'])
const NICHT_VERGROESSERN = new Set(['BODY', 'HTML', 'MAIN'])

export interface FeldLike { accept?: string; multiple?: boolean }
export interface BereichLike<F extends FeldLike = FeldLike> {
  tagName: string
  parentElement: BereichLike<F> | null
  querySelectorAll(selektor: string): ArrayLike<F>
  getBoundingClientRect(): { width: number; height: number }
}

export function waehleDropZiel<F extends FeldLike, B extends BereichLike<F>>(start: B | null): { zone: B; feld: F } | null {
  let el: B | null = start
  let felder: ArrayLike<F> | null = null
  while (el && !ENDE.has(el.tagName)) {
    const n = el.querySelectorAll(DATEIFELD_SELEKTOR)
    if (n.length > 1) return null
    if (n.length === 1) { felder = n; break }
    el = el.parentElement as B | null
  }
  if (!el || !felder) return null
  for (;;) {
    const r = el.getBoundingClientRect()
    if (r.width >= 240 && r.height >= 80) break
    const eltern = el.parentElement as B | null
    if (!eltern || NICHT_VERGROESSERN.has(eltern.tagName)) break
    if (eltern.querySelectorAll(DATEIFELD_SELEKTOR).length !== 1) break
    el = eltern
  }
  return { zone: el, feld: felder[0] }
}
