// ============================================================
// SCAFFOLD OS – Fenster und Türen aus den Ansichten eines DXF-Blatts (reine Logik)
//
// Eine Ansicht zeigt eine Fassade von außen. Jedes geschlossene Rechteck in der Ansicht, das nach Größe ein Fenster oder
// eine Tür sein kann, wird mit seiner Lage übernommen: Mitte ab Fassadenmitte, Unterkante über dem Fußpunkt der Ansicht.
//
// Welche Seite eine Ansicht zeigt:
//   1. aus dem Titel: Vorder-/Rück-/links/rechts; Himmelsrichtung nur, wenn der Grundriss ungedreht und nach Norden gezeichnet
//      übernommen wurde (unten = Süden = Vorderseite, rechts = Osten),
//   2. sonst aus der Breite: passt sie zur Gebäudelänge → Vorderseite (dann Rückseite), zur Gebäudebreite → rechts (dann links).
//      Das ist ein Vorschlag und steht im Hinweis.
// Jede Seite wird nur einmal belegt; eine quadratische Ansicht ohne eindeutigen Titel wird nicht zugeordnet.
//
// Lage entlang der Fassade im Gebäudemodell (x bei vorne/hinten, z bei links/rechts; Vorderseite bei +z, rechts bei +x):
// von außen gesehen läuft „nach rechts“ bei vorne in +x, bei hinten in −x, bei rechts in −z, bei links in +z.
// ============================================================
import type { Punkt2 } from '@/lib/cad/grundriss-erkennung'

export type DxfSeite = 'front' | 'back' | 'left' | 'right'
export const SEITE_NAME: Record<DxfSeite, string> = { front: 'Vorderseite', back: 'Rückseite', left: 'links', right: 'rechts' }

export interface DxfOeffnung {
  art: 'fenster' | 'tuer'
  seite: DxfSeite
  /** Mitte ab Fassadenmitte in Metern, im Gebäudemodell (siehe Kopf) */
  mitteM: number
  /** Unterkante über dem Fußpunkt der Ansicht */
  untenM: number
  breiteM: number
  hoeheM: number
  /** 0 = unterste Fensterreihe des Gebäudes */
  geschoss: number
}

export interface DxfOeffnungen { liste: DxfOeffnung[]; seiten: DxfSeite[]; hinweise: string[] }

interface Rahmen { x0: number; x1: number; y0: number; y1: number }
const rahmen = (f: Punkt2[]): Rahmen => ({ x0: Math.min(...f.map((p) => p[0])), x1: Math.max(...f.map((p) => p[0])), y0: Math.min(...f.map((p) => p[1])), y1: Math.max(...f.map((p) => p[1])) })
const flaeche = (f: Punkt2[]) => { let a = 0; for (let i = 0; i < f.length; i++) { const p = f[i], q = f[(i + 1) % f.length]; a += p[0] * q[1] - q[0] * p[1] } return Math.abs(a) / 2 }
const cm = (v: number) => Math.round(v * 100) / 100
const passt = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.05, b * 0.01)

/** Seite aus dem Titel der Ansicht; null = nicht genannt. */
export function seiteAusTitel(titel: string, himmelsrichtung: boolean): DxfSeite | null {
  const t = titel.toLowerCase()
  if (/(vorder|front|eingang|stra(ss|ß)e)/.test(t)) return 'front'
  if (/(r(ü|ue)ck|hinten|hinter|hof|garten)/.test(t)) return 'back'
  if (/link/.test(t)) return 'left'
  if (/recht/.test(t)) return 'right'
  if (himmelsrichtung) {
    if (/s(ü|ue)d/.test(t)) return 'front'
    if (/nord/.test(t)) return 'back'
    if (/\bost/.test(t) || /ost(seite|ansicht|fassade)?$/.test(t)) return 'right'
    if (/west/.test(t)) return 'left'
  }
  return null
}

/**
 * @param ansichten        Hauptfiguren der Ansichten (Außenkontur) mit ihrem Titel
 * @param kandidaten       alle weiteren geschlossenen Figuren der Zeichnung (Fenster, Türen, Sonstiges), in Zeichnungseinheiten
 * @param faktor           Zeichnungseinheit → Meter
 * @param himmelsrichtung  Titel wie „Ansicht Süd“ dürfen einer Seite zugeordnet werden
 */
export function oeffnungenAusAnsichten(ansichten: { figur: Punkt2[]; titel: string }[], kandidaten: Punkt2[][], faktor: number, laengeM: number, breiteM: number, himmelsrichtung: boolean): DxfOeffnungen | null {
  const hinweise: string[] = []
  const belegt = new Set<DxfSeite>()
  const quadratisch = passt(laengeM, breiteM)
  const liste: (DxfOeffnung & { untenRoh: number })[] = []
  // Ansichten mit Titel-Seite zuerst, damit die Breiten-Regel nur die übrigen Seiten vergibt
  const mitRahmen = ansichten.map((a) => ({ ...a, r: rahmen(a.figur) })).filter((a) => (a.r.x1 - a.r.x0) * faktor > 0.5 && (a.r.y1 - a.r.y0) * faktor > 0.5)
  const sortiert = [...mitRahmen.filter((a) => seiteAusTitel(a.titel, himmelsrichtung)), ...mitRahmen.filter((a) => !seiteAusTitel(a.titel, himmelsrichtung))]
  for (const a of sortiert) {
    const b = (a.r.x1 - a.r.x0) * faktor
    const zuLaenge = passt(b, laengeM), zuBreite = passt(b, breiteM)
    if (!zuLaenge && !zuBreite) continue
    let seite = seiteAusTitel(a.titel, himmelsrichtung)
    const name = a.titel.trim() || 'Ansicht ohne Titel'
    if (seite && !quadratisch && ((seite === 'front' || seite === 'back') ? !zuLaenge : !zuBreite)) { hinweise.push(`„${name}“: Die Breite passt nicht zur genannten Seite – Fenster nicht übernommen.`); continue }
    if (!seite) {
      if (quadratisch) { hinweise.push(`„${name}“: Länge und Breite des Gebäudes sind gleich, die Seite ist aus dem Titel nicht erkennbar – Fenster nicht übernommen.`); continue }
      const wahl: DxfSeite[] = zuLaenge ? ['front', 'back'] : ['right', 'left']
      const frei = wahl.find((s) => !belegt.has(s))
      if (!frei) continue
      seite = frei
      hinweise.push(`„${name}“ nennt keine Seite; übernommen als ${SEITE_NAME[seite]} – bitte prüfen.`)
    }
    if (belegt.has(seite)) { hinweise.push(`„${name}“: Für ${SEITE_NAME[seite]} liegt schon eine Ansicht vor – nicht übernommen.`); continue }
    belegt.add(seite)
    const mitte = (a.r.x0 + a.r.x1) / 2
    const vorzeichen = seite === 'front' || seite === 'left' ? 1 : -1
    const tol = (a.r.x1 - a.r.x0) * 0.002
    for (const k of kandidaten) {
      const r = rahmen(k)
      if (r.x0 < a.r.x0 - tol || r.x1 > a.r.x1 + tol || r.y0 < a.r.y0 - tol || r.y1 > a.r.y1 + tol) continue
      const bb = (r.x1 - r.x0) * faktor, hh = (r.y1 - r.y0) * faktor
      if (bb < 0.4 || bb > 6 || hh < 0.4 || hh > 4) continue
      if (flaeche(k) < (r.x1 - r.x0) * (r.y1 - r.y0) * 0.9) continue   // kein Rechteck
      const unten = (r.y0 - a.r.y0) * faktor
      const tuer = unten <= 0.15 && hh >= 1.8
      liste.push({ art: tuer ? 'tuer' : 'fenster', seite, mitteM: Math.round(vorzeichen * ((r.x0 + r.x1) / 2 - mitte) * faktor * 1000) / 1000, untenM: cm(Math.max(0, unten)), breiteM: cm(bb), hoeheM: cm(hh), geschoss: 0, untenRoh: unten })
    }
  }
  if (liste.length === 0) return null
  // Geschoss = Fensterreihe: Unterkanten, die höchstens 40 cm auseinanderliegen, gehören zu einer Reihe
  const reihen: number[] = []
  for (const u of liste.filter((o) => o.art === 'fenster').map((o) => o.untenRoh).sort((x, y) => x - y)) if (reihen.length === 0 || u - reihen[reihen.length - 1] > 0.4) reihen.push(u)
  const ergebnis = liste.map(({ untenRoh, ...o }) => ({ ...o, geschoss: o.art === 'tuer' ? 0 : Math.max(0, reihen.findIndex((r) => Math.abs(untenRoh - r) <= 0.4)) }))
  const seiten = (['front', 'back', 'left', 'right'] as DxfSeite[]).filter((s) => belegt.has(s))
  const ohne = (['front', 'back', 'left', 'right'] as DxfSeite[]).filter((s) => !belegt.has(s))
  if (ohne.length > 0) hinweise.push(`Keine Ansicht für: ${ohne.map((s) => SEITE_NAME[s]).join(', ')} – dort sind keine Fenster eingetragen.`)
  return { liste: ergebnis, seiten, hinweise }
}
