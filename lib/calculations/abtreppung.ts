// ============================================================
// SCAFFOLD OS – Abtreppung des Gerüstfußes am Hang (Layher Allround u. a.).
//
// Am Hang fällt das Gelände entlang einer Gerüstseite schräg ab. Die Beläge bleiben waagerecht (durchgehende
// Lage je Rasterhöhe), aber der FUSS jedes Feldes steht auf dem Gelände und wird deshalb je Feld unterschiedlich
// tief abgesetzt. Die Lücke zwischen der untersten Rasterlinie über dem Gelände und dem Gelände wird mit einem
// Ausgleichsstiel (Standardlänge) plus Fußspindel (Rest, höchstens max. Spindelweg) überbrückt.
//
// Rein rechnerisch, mit den Systemwerten aus der Herstellerliste (siehe geruest-systeme.ts: hoehenausgleich).
// Entscheidet NICHTS über Statik/Zulassung – liefert die Geometrie und die Ausgleichsteile je Feld.
// ============================================================

import type { GeruestSystem } from './geruest-systeme'

export interface FeldAbtreppung {
  feldIndex: number
  /** Geländekote in der Feldmitte (m, bezogen auf ±0,00; negativ = tiefer) */
  gelaendeM: number
  /** Höhe der Lücke zwischen unterster Rasterlinie über dem Gelände und dem Gelände (m) */
  ausgleichM: number
  /** gewählter Ausgleichsstiel (m) */
  stielM: number
  /** Auszug der Fußspindel (m) */
  spindelM: number
  /** true, wenn der Standard-Spindelweg nicht reicht und die verstärkte Spindel (80) nötig ist */
  spindel80: boolean
}

const r2 = (x: number) => Math.round(x * 100) / 100

export interface AusgleichTeil {
  stielM: number
  spindelM: number
  spindel80: boolean
  /** Höhe zusätzlicher Stellrahmen unter diesem Ständer in m (Vielfaches der Rasterhöhe), wenn Ausgleichsstiel plus Fußspindel die Lücke nicht schließen */
  rahmenM?: number
}

/** Größter Auszug der verstärkten Fußspindel 80 in m */
export const SPINDEL_80_MAX_M = 0.55

/** Gesamthöhe des Fußausgleichs unter der Rahmenunterkante: Zusatzrahmen + Ausgleichsstiel + Spindelauszug */
export function ausgleichHoeheM(t?: { stielM: number; spindelM: number; rahmenM?: number } | null): number {
  return t ? (t.rahmenM ?? 0) + t.stielM + t.spindelM : 0
}

/**
 * Fußausgleich einer Ständerachse (innerer und äußerer Ständer stehen im selben Stellrahmen): Reichen Ausgleichsstiel plus Fußspindel
 * an einem der beiden Ständer nicht, bekommt die Achse zusätzliche Stellrahmen nach unten (je Rasterhöhe) und nur der Rest wird mit
 * Stiel und Spindel ausgeglichen. Ein Zusatzrahmen ist nur möglich, wenn BEIDE Ständer mindestens eine Rasterhöhe über dem Gelände
 * enden – sonst stünde der Rahmen an einer Seite im Boden; dann bleibt es beim einfachen Ausgleich (die Prüfung meldet den Fuß).
 * Null, wenn das System keine Ausgleichsdaten hat.
 */
export function ausgleichAchse(lueckeInnenM: number, lueckeAussenM: number, system: GeruestSystem, maxRahmen = 3): { innen: AusgleichTeil; aussen: AusgleichTeil } | null {
  const gi = Math.max(0, lueckeInnenM), ga = Math.max(0, lueckeAussenM)
  const i0 = ausgleichTeile(gi, system), a0 = ausgleichTeile(ga, system)
  if (!i0 || !a0) return null
  const passt = (t: AusgleichTeil) => t.spindelM <= SPINDEL_80_MAX_M + 1e-6
  if (passt(i0) && passt(a0)) return { innen: i0, aussen: a0 }
  const raster = system.rasterHoeheM
  for (let n = 1; n <= maxRahmen; n++) {
    const ri = gi - n * raster, ra = ga - n * raster
    if (ri < -1e-6 || ra < -1e-6) break
    const ti = ausgleichTeile(Math.max(0, ri), system), ta = ausgleichTeile(Math.max(0, ra), system)
    if (ti && ta && passt(ti) && passt(ta)) return { innen: { ...ti, rahmenM: r2(n * raster) }, aussen: { ...ta, rahmenM: r2(n * raster) } }
  }
  return { innen: i0, aussen: a0 }
}

/**
 * Für eine einzelne Fußlücke `ausgleichM` (0 .. < Rasterhöhe) den größten Standard-Ausgleichsstiel plus Fußspindel wählen.
 * Null, wenn das System keine Ausgleichsdaten hat. Nutzt den Standard-Spindelweg; markiert spindel80, wenn die verstärkte Spindel nötig ist.
 */
export function ausgleichTeile(ausgleichM: number, system: GeruestSystem): AusgleichTeil | null {
  const ha = system.hoehenausgleich
  if (!ha || !ha.stielLaengenM?.length || !(ha.fussspindelWegM > 0)) return null
  const raster = system.rasterHoeheM
  const stiele = [...ha.stielLaengenM].filter((x) => x > 0 && x < raster + 1e-9).sort((a, b) => a - b)
  const a = Math.max(0, ausgleichM)
  const spindel60 = ha.fussspindelWegM
  const spindel80 = 0.55
  let stiel = 0
  for (const sM of stiele) if (sM <= a + 1e-9) stiel = sM
  let spindel = r2(a - stiel)
  let gross = false
  if (spindel > spindel60 + 1e-9) {
    const groesser = stiele.find((sM) => sM > stiel && sM <= a + spindel80 + 1e-9)
    if (groesser && a - groesser >= -1e-9) { stiel = groesser; spindel = r2(a - stiel) }
    if (spindel > spindel60 + 1e-9) gross = true
  }
  return { stielM: stiel, spindelM: Math.max(0, spindel), spindel80: gross }
}

/** Gelände an einer Stelle t∈[0,1] entlang der Seite (linear von vonM nach bisM). */
export function gelaendeAn(vonM: number, bisM: number, t: number): number {
  const tt = Math.min(1, Math.max(0, t))
  return vonM + (bisM - vonM) * tt
}

/**
 * Abtreppung je Feld für eine Seite mit schräg abfallendem Gelände.
 * @param vonM Geländekote am Anfang der Seite, @param bisM am Ende (m, bezogen auf ±0,00).
 * @param feldLaengenM Feldlängen der Seite in Reihenfolge.
 * @param system Gerüstsystem; nutzt rasterHoeheM und hoehenausgleich (Stiellängen, Spindelweg). Ohne diese Daten: null.
 */
export function abtreppungJeFeld(vonM: number, bisM: number, feldLaengenM: number[], system: GeruestSystem): FeldAbtreppung[] | null {
  const ha = system.hoehenausgleich
  if (!ha || !ha.stielLaengenM?.length || !(ha.fussspindelWegM > 0)) return null
  const raster = system.rasterHoeheM
  const stiele = [...ha.stielLaengenM].filter((x) => x > 0 && x < raster + 1e-9).sort((a, b) => a - b)
  const gesamt = feldLaengenM.reduce((a, b) => a + b, 0)
  if (!(gesamt > 0)) return null
  const spindel60 = ha.fussspindelWegM
  const spindel80 = 0.55 // verstärkte Fußspindel 80 (Layher: max. 0,55 m); nur wenn 60 nicht reicht

  const out: FeldAbtreppung[] = []
  let vorher = 0
  for (let i = 0; i < feldLaengenM.length; i++) {
    const mitte = vorher + feldLaengenM[i] / 2
    vorher += feldLaengenM[i]
    const g = gelaendeAn(vonM, bisM, mitte / gesamt)
    // Unterste Rasterlinie ÜBER dem Gelände (…, -2R, -R, 0, +R…). Abstand nach unten bis zum Gelände:
    const rasterUeber = Math.ceil(g / raster - 1e-9) * raster
    const ausgleich = r2(rasterUeber - g) // in [0, raster)
    // Größter Ausgleichsstiel ≤ Ausgleich; Rest = Spindel
    let stiel = 0
    for (const sM of stiele) if (sM <= ausgleich + 1e-9) stiel = sM
    let spindel = r2(ausgleich - stiel)
    let gross = false
    if (spindel > spindel60 + 1e-9) {
      // Rest zu groß für Standardspindel: nächstgrößeren Stiel nehmen, sonst verstärkte Spindel
      const groesser = stiele.find((sM) => sM > stiel && sM <= ausgleich + spindel80 + 1e-9)
      if (groesser && ausgleich - groesser >= -1e-9) { stiel = groesser; spindel = r2(ausgleich - stiel) }
      if (spindel > spindel60 + 1e-9) gross = true
    }
    out.push({ feldIndex: i, gelaendeM: r2(g), ausgleichM: ausgleich, stielM: stiel, spindelM: Math.max(0, spindel), spindel80: gross })
  }
  return out
}
