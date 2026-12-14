// ============================================================
// SCAFFOLD OS – Gerüstzulagen mit Preis: intern in den m²-Preis umlegen oder als eigene Zeile zeigen (reine Logik)
//
// Eine Zulage (Konsole, Treppenturm, Netz …) hat Menge × Einzelpreis. Je Zulage entscheidet das Büro:
//   zeigen = false (Vorgabe): geht NUR INTERN ein. Der Betrag wird gleichmäßig auf alle Fassaden-m² umgelegt,
//                             der Kunde sieht ausschließlich m²-Zeilen mit einem einheitlichen Preis je m² (2 Nachkommastellen).
//   zeigen = true:            steht als eigene Zeile im Angebot und auf der Rechnung.
// Zulagen ohne Preis bleiben wie bisher reine Mengen fürs Aufmaßblatt und ändern keinen Preis.
// ============================================================

export interface PreisZulage { bezeichnung?: string; einheit?: string; menge?: string | number; einzelpreis?: string | number; zeigen?: boolean }
export interface UmlageAbschnitt { bezeichnung: string; areaM2: number }

const cent = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100
const zahl = (v: unknown): number => { const n = parseFloat(String(v ?? '').trim().replace(',', '.')); return Number.isFinite(n) ? n : 0 }

export interface ZulageZeile { bezeichnung: string; einheit: string; menge: number; einzelpreis: number; betrag: number }

/** Nur Zulagen mit Bezeichnung, Menge > 0 und Preis > 0 haben Preiswirkung. */
export function bepreisteZulagen(z: PreisZulage[] | undefined): (ZulageZeile & { zeigen: boolean })[] {
  const out: (ZulageZeile & { zeigen: boolean })[] = []
  for (const x of Array.isArray(z) ? z : []) {
    const bez = String(x?.bezeichnung ?? '').trim()
    const menge = cent(zahl(x?.menge))
    const ep = cent(zahl(x?.einzelpreis))
    if (!bez || !(menge > 0) || !(ep > 0)) continue
    out.push({ bezeichnung: bez, einheit: String(x?.einheit ?? '').trim() || 'Stk', menge, einzelpreis: ep, betrag: cent(menge * ep), zeigen: x?.zeigen === true })
  }
  return out
}

/** Aufteilen in „intern umgelegt“ und „als eigene Zeile gezeigt“. alleZeigen: z. B. beim LV, wo es keine m²-Umlage gibt. */
export function teileZulagen(z: PreisZulage[] | undefined, alleZeigen = false) {
  const alle = bepreisteZulagen(z)
  const sichtbar = alle.filter((x) => alleZeigen || x.zeigen)
  const intern = alle.filter((x) => !(alleZeigen || x.zeigen))
  const summe = (l: { betrag: number }[]) => cent(l.reduce((s, x) => s + x.betrag, 0))
  return { sichtbar, intern, summeSichtbar: summe(sichtbar), summeIntern: summe(intern) }
}

export interface Umlage {
  /** einheitlicher Preis je m², auf 2 Nachkommastellen */
  epProM2: number
  zeilen: { bezeichnung: string; menge: number; einzelpreis: number; gesamt: number }[]
  /** Summe der m²-Zeilen, gerechnet wie die Rechnung (Menge × Preis je Zeile, dann einmal auf Cent gerundet) – das, was Angebot und Rechnung ausweisen */
  summe: number
}

/**
 * Verteilt Grundpreis + interne Zulagen gleichmäßig auf alle Fassaden-m²: überall derselbe Preis je m² (2 Nachkommastellen).
 * Weil Menge und Preis auf Cent runden, kann die Summe um wenige Cent vom Zielbetrag abweichen; maßgeblich ist die Summe der Zeilen.
 * Ohne Flächenangabe: null (der Betrag wird dann einfach auf den Gerüstpreis aufgeschlagen).
 */
export function umlageJeM2(p: { basis: number; aufschlag: number; flaecheM2?: number; abschnitte?: UmlageAbschnitt[] }): Umlage | null {
  const ab = (p.abschnitte ?? []).filter((a) => a && a.areaM2 > 0)
  const quellen = ab.length > 0 ? ab : (p.flaecheM2 && p.flaecheM2 > 0 ? [{ bezeichnung: '', areaM2: p.flaecheM2 }] : [])
  const gesamt = cent(quellen.reduce((s, a) => s + cent(a.areaM2), 0))
  if (!(gesamt > 0)) return null
  const ziel = cent(p.basis + p.aufschlag)
  const ep = cent(ziel / gesamt)
  const zeilen = quellen.map((a) => { const menge = cent(a.areaM2); return { bezeichnung: a.bezeichnung, menge, einzelpreis: ep, gesamt: cent(menge * ep) } })
  return { epProM2: ep, zeilen, // wie die Rechnung rechnet: Summe der ungerundeten Zeilenprodukte, einmal auf Cent gerundet
    summe: cent(zeilen.reduce((s, z) => s + z.menge * z.einzelpreis, 0)) }
}
