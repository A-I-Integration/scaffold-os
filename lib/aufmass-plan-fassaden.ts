// ============================================================
// SCAFFOLD OS – Fassadenseiten aus dem Umriss eines PDF-Plans (reine Logik)
//
// Der Planleser liefert die Außenkontur des Geschosses in Metern. Für das Gerüst zählt jede Gebäudeseite einzeln:
// Hier wird aus jeder Außenkante eine Fassade mit ihrer Länge. Regeln:
//   • Kanten in gleicher Richtung, die nur ein kurzer Versprung trennt, bleiben getrennte Fassaden (das Gerüst folgt dem Versprung);
//     der Versprung selbst (unter 1 m) wird keine eigene Fassade, sondern gezählt und genannt.
//   • Eine Hilfslinie über eine offene Seite (Anbau an ein Nachbarhaus) ist keine Fassade.
//   • Die Lage wird so benannt, wie sie auf dem Plan liegt (oben, rechts, unten, links, schräg) – ohne Annahme zur Himmelsrichtung.
//   • Höhen stehen in einem Grundriss nicht: sie bleiben offen und werden je Fassade eingetragen.
// ============================================================
import type { PlanFassade } from '@/lib/aufmass-planerkennung'

export interface UmrissPunktM { x: number; z: number }
export interface PlanSeiten {
  fassaden: PlanFassade[]
  /** kurze Versprünge (unter 1 m), die keine eigene Fassade wurden */
  versprunge: number
  /** eine Seite ist offen (Anbau): dort wurde keine Fassade angelegt */
  offeneSeite: boolean
  /** Summe aller Fassadenlängen in m */
  umfangM: number
}
export const MIN_FASSADE_M = 1
const r2 = (v: number) => Math.round(v * 100) / 100

/** Fassaden aus dem Umriss (Meter, z nach unten im Plan). Die längste Seite wird die Hauptfassade. */
export function fassadenAusUmriss(umriss: UmrissPunktM[] | undefined, opt: { offen?: boolean } = {}): PlanSeiten {
  const leer: PlanSeiten = { fassaden: [], versprunge: 0, offeneSeite: false, umfangM: 0 }
  if (!umriss || umriss.length < 3) return leer
  const n = umriss.length
  // Umlaufsinn: bei z nach unten ist eine positive Schuhband-Summe im Uhrzeigersinn (auf dem Bildschirm)
  let sum = 0
  for (let i = 0; i < n; i++) { const a = umriss[i], b = umriss[(i + 1) % n]; sum += a.x * b.z - b.x * a.z }
  const uhr = sum > 0
  type Kante = { laenge: number; lage: 'oben' | 'rechts' | 'unten' | 'links' | 'schräg'; hilf: boolean }
  const kanten: Kante[] = []
  for (let i = 0; i < n; i++) {
    const a = umriss[i], b = umriss[(i + 1) % n]
    const dx = b.x - a.x, dz = b.z - a.z
    const laenge = Math.hypot(dx, dz)
    if (laenge < 0.01) continue
    // Außen-Normale: im Uhrzeigersinn liegt außen links der Laufrichtung (Bildschirm, z nach unten)
    let nx = dz / laenge, nz = -dx / laenge
    if (!uhr) { nx = -nx; nz = -nz }
    const lage: Kante['lage'] = Math.abs(nx) < 0.26 ? (nz < 0 ? 'oben' : 'unten') : Math.abs(nz) < 0.26 ? (nx > 0 ? 'rechts' : 'links') : 'schräg'
    kanten.push({ laenge, lage, hilf: opt.offen === true && i === n - 1 })
  }
  const echte = kanten.filter((k) => !k.hilf)
  const seiten = echte.filter((k) => k.laenge >= MIN_FASSADE_M)
  if (seiten.length === 0) return leer
  // Benennung nach Lage; mehrere Seiten gleicher Lage werden durchgezählt
  const anzahl = new Map<string, number>(), zaehler = new Map<string, number>()
  for (const k of seiten) anzahl.set(k.lage, (anzahl.get(k.lage) ?? 0) + 1)
  const benannt = seiten.map((k) => {
    const nr = (zaehler.get(k.lage) ?? 0) + 1
    zaehler.set(k.lage, nr)
    const ort = k.lage === 'schräg' ? 'schräge Seite' : `Seite ${k.lage} im Plan`
    return { name: (anzahl.get(k.lage) ?? 0) > 1 ? `${ort} ${nr}` : ort, laenge: r2(k.laenge) }
  })
  // Die längste Seite zuerst: sie wird die Hauptfassade; die übrigen behalten die Reihenfolge des Umrisses
  const laengste = benannt.reduce((best, k, i) => (k.laenge > benannt[best].laenge ? i : best), 0)
  const reihenfolge = [benannt[laengste], ...benannt.filter((_, i) => i !== laengste)]
  const fassaden: PlanFassade[] = reihenfolge.map((k, i) => ({ name: i === 0 ? `Hauptfassade (${k.name})` : `Fassade ${k.name}`, seite: null, laengeM: k.laenge, hoeheM: null, oeffnungen: [] }))
  return { fassaden, versprunge: echte.length - seiten.length, offeneSeite: kanten.some((k) => k.hilf), umfangM: r2(benannt.reduce((s, k) => s + k.laenge, 0)) }
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as Obj) } : {})
const k = (v: number) => (Math.round(v * 100) / 100).toFixed(2).replace('.', ',')

/**
 * Übernimmt die Fassaden in Schritt 2: die erste als Hauptfassade, die übrigen als Abschnitte. Vorhandene Fassaden werden ersetzt;
 * eine schon eingetragene Höhe der Hauptfassade bleibt als Vorgabe für alle Seiten erhalten (der Grundriss kennt keine Höhe).
 * Alle übernommenen Fassaden tragen das Kennzeichen „aus dem Plan“, bis sie von Hand gespeichert sind.
 */
export function uebernimmFassaden(step2: unknown, fassaden: PlanFassade[], /** Wandhöhe in m für alle Fassaden, die der Plan ohne Höhe liefert */ hoeheFuerAlleM?: number | null): { step2: Obj; fassaden: number } | null {
  if (fassaden.length === 0) return null
  const s = obj(step2)
  const vorgabe = typeof hoeheFuerAlleM === 'number' && hoeheFuerAlleM > 0 && hoeheFuerAlleM <= 200 ? k(hoeheFuerAlleM) : ''
  const hoeheAlt = vorgabe || (typeof s.hoehe === 'string' ? s.hoehe.trim() : typeof s.hoehe === 'number' ? k(s.hoehe) : '')
  const hoehe = (f: PlanFassade) => (f.hoeheM !== null ? k(f.hoeheM) : hoeheAlt)
  const [haupt, ...weitere] = fassaden
  const balkone = Array.isArray(s.balkone) ? s.balkone.filter((b) => obj(b).abschnitt === '0' || obj(b).abschnitt === 0) : undefined
  return {
    step2: {
      ...s,
      laenge: k(haupt.laengeM), hoehe: hoehe(haupt), oeffnungenHaupt: [], hauptAusPlan: true,
      abschnitte: weitere.map((f) => ({ bezeichnung: f.name, laenge: k(f.laengeM), hoehe: hoehe(f), oeffnungen: [], ausPlan: true })),
      ...(balkone ? { balkone } : {}),
    },
    fassaden: fassaden.length,
  }
}
