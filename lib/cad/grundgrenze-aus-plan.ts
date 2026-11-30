// ============================================================
// SCAFFOLD OS – Grundgrenze (Grundstücksgrenze) aus einem Vektor-Plan lesen und den Abstand der Fassaden zur Grenze messen.
// Rein rechnerisch, ohne KI. Die Farbe der Grenzlinie wird NICHT geraten, sondern aus der Legende des Plans gelesen
// (Text „Grundgrenze“ / „Grundstücksgrenze“ mit einem Linienmuster daneben). Fehlt die Legende, gibt es kein Ergebnis.
// Die Grenze ist im Plan strichpunktiert gezeichnet (viele kurze Teilstücke): sie werden zu Linienzügen verbunden und der
// Linienzug gewählt, der das Haus umschließt. Das Ergebnis ist ein VORSCHLAG zum Prüfen (Plan-Zeichnung, kein Vermessungsplan).
// ============================================================

import type { VektorFlaeche } from './pdf-vektoren'
import type { PlanText } from './grundriss-finden'
import type { PlanKante } from './plan-oeffnungen-modell'

export interface GrenzAbstand { minM: number; typischM: number }
export interface GrundgrenzeAusPlan {
  /** Farbe der Grenzlinie laut Legende */
  farbe: string
  teilstuecke: number
  /** Auf allen vier Seiten des Hauses wurde dieselbe Grenzlinie gefunden (Haus liegt innerhalb) */
  umschliesst: boolean
  /** Abstand der Hauptkörper-Kante zur Grenze nach außen; fehlt, wenn dort keine Grenze gefunden wurde */
  abstaende: Partial<Record<PlanKante, GrenzAbstand>>
  /** Teilstücke der Grenzlinie in Seiten-Punkten (nur Stücke im Umkreis von 40 m um das Haus, höchstens 600); der Import rechnet sie in Meter um */
  linienPt?: { x1: number; y1: number; x2: number; y2: number }[]
}

/** Platzbedarf des Gerüsts neben der Fassade: Wandabstand + Feldbreite 0,73 m + Geländerrand. Darunter steht das Gerüst praktisch auf der Grenze. */
export const GERUEST_PLATZBEDARF_M = 1.2

interface Seg { x1: number; y1: number; x2: number; y2: number }

const GRENZ_TEXT = /^grund(st[üu]cks)?grenze$/i

/** Farbe der Grenzlinie aus der Legende: Linienmuster links neben dem Text „Grundgrenze“. */
export function grenzFarbe(texte: PlanText[], flaechen: VektorFlaeche[]): string | null {
  const linien = flaechen.filter((f) => f.linie && f.fill !== '#000000')
  const anzahl = new Map<string, number>()
  for (const l of linien) anzahl.set(l.fill, (anzahl.get(l.fill) ?? 0) + 1)
  const stimmen = new Map<string, number>()
  for (const t of texte.filter((q) => GRENZ_TEXT.test(q.s.trim()))) {
    for (const l of linien) {
      const [x0, y0, x1, y1] = l.bbox
      const lang = x1 - x0 > 8 || y1 - y0 > 8
      if (lang && x1 <= t.x + 1 && x0 >= t.x - 110 && y0 >= t.y - 10 && y1 <= t.y + 2) stimmen.set(l.fill, (stimmen.get(l.fill) ?? 0) + 1)
    }
  }
  // Nur eine Farbe, die auch wirklich oft als Linie im Plan vorkommt (nicht nur das Legendenmuster)
  const gut = [...stimmen.entries()].filter(([c]) => (anzahl.get(c) ?? 0) >= 20).sort((a, b) => b[1] - a[1])
  return gut.length ? gut[0][0] : null
}

function segmenteVon(flaechen: VektorFlaeche[], farbe: string): Seg[] {
  const out: Seg[] = []
  for (const f of flaechen) {
    if (!f.linie || f.fill !== farbe) continue
    for (const ring of f.ringe) for (let i = 1; i < ring.length; i++) {
      const [x1, y1] = ring[i - 1], [x2, y2] = ring[i]
      if (x1 !== x2 || y1 !== y2) out.push({ x1, y1, x2, y2 })
    }
  }
  return out
}

/** Teilstücke, deren Enden näher als `tol` beieinander liegen, zu Zusammenhangskomponenten verbinden. */
function komponenten(segs: Seg[], tol: number): Seg[][] {
  const eltern = segs.map((_, i) => i)
  const finde = (i: number): number => { while (eltern[i] !== i) { eltern[i] = eltern[eltern[i]]; i = eltern[i] } return i }
  const gitter = new Map<string, number[]>()
  const zelle = (v: number) => Math.floor(v / tol)
  const ende = (s: Seg) => [[s.x1, s.y1], [s.x2, s.y2]]
  segs.forEach((s, i) => { for (const [x, y] of ende(s)) { const k = `${zelle(x)},${zelle(y)}`; (gitter.get(k) ?? gitter.set(k, []).get(k)!).push(i) } })
  segs.forEach((s, i) => {
    for (const [x, y] of ende(s)) {
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const j of gitter.get(`${zelle(x) + dx},${zelle(y) + dy}`) ?? []) {
          if (j === i) continue
          const o = segs[j]
          if (ende(o).some(([ox, oy]) => Math.hypot(ox - x, oy - y) <= tol)) eltern[finde(i)] = finde(j)
        }
      }
    }
  })
  const gruppen = new Map<number, Seg[]>()
  segs.forEach((s, i) => { const r = finde(i); (gruppen.get(r) ?? gruppen.set(r, []).get(r)!).push(s) })
  return [...gruppen.values()]
}

/** Abstand vom Punkt entlang der Richtung (dx,dy) bis zum ersten Treffer mit einem Teilstück; null ohne Treffer. */
function strahl(px: number, py: number, dx: number, dy: number, segs: Seg[]): number | null {
  let best: number | null = null
  for (const s of segs) {
    const ex = s.x2 - s.x1, ey = s.y2 - s.y1
    const n = dx * ey - dy * ex
    if (Math.abs(n) < 1e-9) continue
    const t = ((s.x1 - px) * ey - (s.y1 - py) * ex) / n
    const u = ((s.x1 - px) * dy - (s.y1 - py) * dx) / n
    if (t > 1e-6 && u >= -1e-6 && u <= 1 + 1e-6 && (best === null || t < best)) best = t
  }
  return best
}

/**
 * @param rechteck Hauptkörper des Hauptgeschosses in Seiten-Punkten [x0,y0,x1,y1] (y nach unten, oben = Plan-Oberkante)
 * @param meterJePunkt Maßstabsfaktor
 */
export function grundgrenzeAusPlan(texte: PlanText[], flaechen: VektorFlaeche[], rechteck: [number, number, number, number], meterJePunkt: number): GrundgrenzeAusPlan | null {
  if (!(meterJePunkt > 0)) return null
  const farbe = grenzFarbe(texte, flaechen)
  if (!farbe) return null
  const [x0, y0, x1, y1] = rechteck
  // Nur Teilstücke in Reichweite des Hauses (60 m um das Rechteck): das Blatt zeigt auch andere Geschosse und das Lageplan-Fenster
  const reich = 60 / meterJePunkt
  const segs = segmenteVon(flaechen, farbe).filter((s) => Math.max(s.x1, s.x2) >= x0 - reich && Math.min(s.x1, s.x2) <= x1 + reich && Math.max(s.y1, s.y2) >= y0 - reich && Math.min(s.y1, s.y2) <= y1 + reich)
  if (segs.length < 8) return null
  const gruppen = komponenten(segs, 0.6 / meterJePunkt).filter((g) => g.length >= 6)
  if (!gruppen.length) return null

  const messe = (g: Seg[]) => {
    const abstaende: Partial<Record<PlanKante, GrenzAbstand>> = {}
    for (const k of ['oben', 'unten', 'links', 'rechts'] as PlanKante[]) {
      const n = 9, werte: number[] = []
      for (let i = 1; i <= n; i++) {
        const t = i / (n + 1)
        const [px, py, dx, dy] = k === 'oben' ? [x0 + (x1 - x0) * t, y0, 0, -1] : k === 'unten' ? [x0 + (x1 - x0) * t, y1, 0, 1] : k === 'links' ? [x0, y0 + (y1 - y0) * t, -1, 0] : [x1, y0 + (y1 - y0) * t, 1, 0]
        const d = strahl(px, py, dx, dy, g)
        if (d !== null) werte.push(d * meterJePunkt)
      }
      if (werte.length < 3) continue // zu wenige Treffer: kein verlässlicher Abstand (die Grenze ist strichpunktiert, einzelne Strahlen gehen durch Lücken)
      werte.sort((a, b) => a - b)
      const r = (v: number) => Math.round(v * 100) / 100
      abstaende[k] = { minM: r(werte[0]), typischM: r(werte[Math.floor(werte.length / 2)]) }
    }
    return abstaende
  }
  // Linienzug wählen, der das Haus auf den meisten Seiten umgibt; bei Gleichstand der mit mehr Teilstücken.
  // (Eine Parität der Kreuzungen taugt bei strichpunktierten Linien nicht: Strahlen gehen durch Lücken.)
  let beste: { g: Seg[]; abstaende: Partial<Record<PlanKante, GrenzAbstand>>; seiten: number } | null = null
  for (const g of gruppen) {
    const abstaende = messe(g)
    const seiten = Object.keys(abstaende).length
    if (seiten && (!beste || seiten > beste.seiten || (seiten === beste.seiten && g.length > beste.g.length))) beste = { g, abstaende, seiten }
  }
  if (!beste) return null
  const nah = 40 / meterJePunkt
  const linienPt = beste.g.filter((q) => Math.max(q.x1, q.x2) >= x0 - nah && Math.min(q.x1, q.x2) <= x1 + nah && Math.max(q.y1, q.y2) >= y0 - nah && Math.min(q.y1, q.y2) <= y1 + nah).slice(0, 600)
  return { farbe, teilstuecke: beste.g.length, umschliesst: beste.seiten === 4, abstaende: beste.abstaende, ...(linienPt.length ? { linienPt } : {}) }
}

/** Hinweistext je Gerüstseite (vorne/hinten/links/rechts); `seiteVon` übersetzt die Plan-Kante in die Modell-Seite. */
export function grenzHinweis(g: GrundgrenzeAusPlan, seiteVon: (k: PlanKante) => 'front' | 'back' | 'left' | 'right'): string {
  const name = { front: 'vorne', back: 'hinten', left: 'links', right: 'rechts' } as const
  const komma = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')
  const teile = (Object.entries(g.abstaende) as [PlanKante, GrenzAbstand][]).map(([k, a]) => ({ seite: name[seiteVon(k)], a }))
  if (!teile.length) return ''
  const eng = teile.filter((t) => t.a.minM < GERUEST_PLATZBEDARF_M)
  const liste = teile.map((t) => `${t.seite} ${komma(t.a.minM)} m`).join(', ')
  const warn = eng.length
    ? ` Auf ${eng.map((t) => t.seite).join(' und ')} ${eng.length === 1 ? 'ist' : 'sind'} weniger als ${komma(GERUEST_PLATZBEDARF_M)} m Platz bis zur Grenze: Das Gerüst stünde auf dem Nachbargrundstück bzw. an der Grenze – Zustimmung des Nachbarn oder andere Lösung klären.`
    : ''
  return ` Abstand Fassade zur Grundgrenze laut Plan (kleinster Wert je Seite): ${liste}.${warn}${g.umschliesst ? '' : ' Die Grenzlinie war im Plan nicht rundum geschlossen: Werte bitte am Plan prüfen.'}`
}
