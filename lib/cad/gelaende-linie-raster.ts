// ============================================================
// SCAFFOLD OS – Geländelinie aus einer Ansicht lesen.
// In vielen Plänen ist die Ansicht ein Farbbild (Raster); nur Linien, Koten-Dreiecke und Texte sind Vektoren.
// Die Geländelinie (grün = geplantes, rot = bestehendes Gelände) wird daher aus den Pixeln gelesen und über die
// Höhenkoten-Dreiecke (exakte Vektoren) in Meter umgerechnet. Das Ergebnis ist ein Vorschlag, den der Mensch prüft.
// ============================================================

export interface PixelBild { data: ArrayLike<number>; width: number; height: number }
export interface Bildausschnitt {
  /** Bildpunkte je PDF-Punkt */
  pxProPt: number
  /** linke obere Ecke des Ausschnitts in Seiten-Punkten */
  x0Pt: number
  y0Pt: number
}
export interface GelaendePunktPt { xPt: number; yPt: number }

type Farbe = 'gruen' | 'rot'
const istFarbe = (f: Farbe, r: number, g: number, b: number): boolean =>
  f === 'gruen' ? g >= 90 && g - r >= 40 && g - b >= 40 : r >= 130 && r - g >= 60 && r - b >= 60

/** Geländelinie als Punkte (Seiten-Punkte): je Bildspalte der mittlere Treffer der Linienfarbe. Grün hat Vorrang, ohne Grün gilt Rot. */
export function gelaendeLinieAusPixeln(bild: PixelBild, a: Bildausschnitt): GelaendePunktPt[] {
  for (const f of ['gruen', 'rot'] as const) {
    const pts: GelaendePunktPt[] = []
    for (let x = 0; x < bild.width; x++) {
      let n = 0, sumY = 0
      for (let y = 0; y < bild.height; y++) {
        const i = (y * bild.width + x) * 4
        if (istFarbe(f, bild.data[i], bild.data[i + 1], bild.data[i + 2])) { n++; sumY += y }
      }
      if (n > 0 && n <= Math.max(12, a.pxProPt * 8)) pts.push({ xPt: a.x0Pt + (x + 0.5) / a.pxProPt, yPt: a.y0Pt + (sumY / n + 0.5) / a.pxProPt })
    }
    if (pts.length >= 40) return pts
  }
  return []
}

export interface KoteMitPosition { hoeheM: number; x: number; y: number }
export interface Dreieck { x: number; yMin: number; yMax: number; spitzeY: number }

/** Dreiecke (3 Punkte, schwarz gefüllt) aus Vektorflächen: Spitze = unterer Punkt, wenn die Kote nach unten zeigt. */
export function koteDreiecke(flaechen: { fill: string; linie?: boolean; ringe: number[][][] }[]): Dreieck[] {
  const out: Dreieck[] = []
  for (const f of flaechen) {
    if (f.linie || f.fill !== '#000000') continue
    for (const r of f.ringe) {
      const p = r.length === 4 && r[0][0] === r[3][0] && r[0][1] === r[3][1] ? r.slice(0, 3) : r
      if (p.length !== 3) continue
      const ys = p.map((q) => q[1]), xs = p.map((q) => q[0])
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys)
      if (w < 2 || w > 14 || h < 2 || h > 14) continue
      out.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2, yMin: Math.min(...ys), yMax: Math.max(...ys), spitzeY: Math.max(...ys) })
    }
  }
  return out
}

/**
 * Höhenbezug der Ansicht: Seiten-y-Wert der Höhe 0 (y = k − h · ptJeM). Jede Kote gehört zum nächsten Dreieck in Reichweite
 * (Beschriftung steht direkt neben/über dem Dreieck); der Median über alle Paare gleicht Ausreißer aus.
 * null, wenn weniger als 3 Paare passen oder sie sich um mehr als 0,15 m widersprechen.
 */
export function hoehenBezug(koten: KoteMitPosition[], dreiecke: Dreieck[], ptJeM: number): { k: number; paare: number } | null {
  const ks: number[] = []
  for (const kt of koten) {
    let best: { d: number; t: Dreieck } | null = null
    for (const t of dreiecke) {
      const dx = Math.abs(t.x - kt.x), dy = t.yMin - kt.y
      if (dx > 40 || dy < -12 || dy > 22) continue
      const d = Math.hypot(dx, dy)
      if (!best || d < best.d) best = { d, t }
    }
    if (best) ks.push(best.t.spitzeY + kt.hoeheM * ptJeM)
  }
  if (ks.length < 3) return null
  ks.sort((p, q) => p - q)
  const med = ks[Math.floor(ks.length / 2)]
  const passend = ks.filter((v) => Math.abs(v - med) <= 0.15 * ptJeM)
  if (passend.length < 3) return null
  return { k: passend.reduce((s, v) => s + v, 0) / passend.length, paare: passend.length }
}

/**
 * Höhenbezug für eine Ansicht mit zu wenigen Koten (z. B. Ostansicht mit nur Traufe und First): Die Ansichten einer Zeile des Blatts teilen meist dieselbe
 * Höhe ±0,00. Der Bezug einer anderen Ansicht (`refK`) gilt nur, wenn mindestens 2 eigene Kote-Dreieck-Paare ihn auf 0,15 m bestätigen.
 */
export function hoehenBezugMitReferenz(koten: KoteMitPosition[], dreiecke: Dreieck[], ptJeM: number, refK: number): { k: number; paare: number } | null {
  const ks: number[] = []
  for (const kt of koten) {
    let best: { d: number; t: Dreieck } | null = null
    for (const t of dreiecke) {
      const dx = Math.abs(t.x - kt.x), dy = t.yMin - kt.y
      if (dx > 40 || dy < -12 || dy > 22) continue
      const d = Math.hypot(dx, dy)
      if (!best || d < best.d) best = { d, t }
    }
    if (best) ks.push(best.t.spitzeY + kt.hoeheM * ptJeM)
  }
  const passend = ks.filter((v) => Math.abs(v - refK) <= 0.15 * ptJeM)
  if (passend.length < 2) return null
  return { k: passend.reduce((a, v) => a + v, 0) / passend.length, paare: passend.length }
}

/** Gelände-Stützpunkte der Linie in Metern: posM ab xLinksPt, hoeheM aus dem Höhenbezug. Alle `schrittM` ein Punkt (Mittel der Nachbarpunkte). */
export function profilAusLinie(linie: GelaendePunktPt[], k: number, ptJeM: number, xLinksPt: number, xRechtsPt: number, schrittM = 1): { posM: number; hoeheM: number }[] {
  const laenge = (xRechtsPt - xLinksPt) / ptJeM
  const hoeheBei = (xPt: number): number | null => {
    const nah = linie.filter((p) => Math.abs(p.xPt - xPt) <= 3)
    if (!nah.length) return null
    return (k - nah.reduce((s, p) => s + p.yPt, 0) / nah.length) / ptJeM
  }
  const out: { posM: number; hoeheM: number }[] = []
  const n = Math.max(1, Math.round(laenge / schrittM))
  for (let i = 0; i <= n; i++) {
    const posM = (laenge * i) / n
    const h = hoeheBei(xLinksPt + posM * ptJeM) ?? hoeheBei(xLinksPt + posM * ptJeM + (i === n ? -8 : 8))
    if (h != null) out.push({ posM: Math.round(posM * 100) / 100, hoeheM: Math.round(h * 100) / 100 })
  }
  return out
}

/** Wandfarbe (Putz hell-gelb/creme) */
const istPutz = (r: number, g: number, b: number): boolean => r > 215 && g > 215 && b < 215 && b > 120 && r - b >= 25

/**
 * Ausdehnung der Fassade in der Ansicht aus den Putz-Pixeln (Spalten mit mindestens 1,4 m Putz).
 * `sicher`: Die Breite weicht höchstens 6 % von einer bekannten Gebäudeseite (Länge oder Breite) ab. Sonst: Mitte der Putz-Spalten ± halbe Länge (unsicher).
 */
export function fassadenAusdehnung(bild: PixelBild, a: Bildausschnitt, ptJeM: number, moeglicheLaengenM: number[]): { xLinksPt: number; xRechtsPt: number; sicher: boolean } | null {
  const spalten: number[] = []
  const mind = 1.4 * ptJeM * a.pxProPt
  for (let x = 0; x < bild.width; x++) {
    let n = 0
    for (let y = 0; y < bild.height; y++) { const i = (y * bild.width + x) * 4; if (istPutz(bild.data[i], bild.data[i + 1], bild.data[i + 2])) n++ }
    if (n >= mind) spalten.push(a.x0Pt + (x + 0.5) / a.pxProPt)
  }
  if (spalten.length < 20 || !moeglicheLaengenM.length) return null
  const min = spalten[0], max = spalten[spalten.length - 1]
  const breiteM = (max - min) / ptJeM
  const naechste = moeglicheLaengenM.reduce((p, q) => (Math.abs(q - breiteM) < Math.abs(p - breiteM) ? q : p))
  if (Math.abs(breiteM - naechste) <= 0.06 * naechste) return { xLinksPt: min, xRechtsPt: max, sicher: true }
  const mitte = (min + max) / 2, halb = (naechste * ptJeM) / 2
  return { xLinksPt: mitte - halb, xRechtsPt: mitte + halb, sicher: false }
}

// ------------------------------------------------------------
// Dachlinie (obere Kante des Daches) aus der Ansicht: Vorschlag, im Bild gegen die Koten geprüft.
// Je Bildspalte werden die obersten dunklen Linien-Treffer zwischen Traufe − 0,8 m und First + 1,0 m gesammelt. Photovoltaik, Schornstein,
// Beschriftung und das alte Dach (gelb gestrichelt, nicht dunkel) stören dabei; deshalb wird KEINE Hüllkurve genommen, sondern die Gerade
// mit den meisten Treffern (RANSAC, Toleranz 0,12 m). Die Gerade ist die Dachlinie, wenn sie über der Fassadenbreite ≥ 60 % der Spalten trägt.
// ------------------------------------------------------------
export interface DachLinieErgebnis {
  /** Höhe der Dachlinie an der linken bzw. rechten Fassadenkante (m, Höhenbezug der Ansicht) */
  linksM: number
  rechtsM: number
  /** Anteil der Bildspalten (0–1), die auf der Geraden liegen */
  anteil: number
}

const istDunkel = (r: number, g: number, b: number): boolean => Math.max(r, g, b) < 100

export function dachLinieAusPixeln(
  bild: PixelBild, a: Bildausschnitt, k: number, ptJeM: number, xLinksPt: number, xRechtsPt: number, traufeM: number, firstM: number,
): DachLinieErgebnis | null {
  const laengeM = (xRechtsPt - xLinksPt) / ptJeM
  if (!(laengeM > 2)) return null
  const yVon = Math.max(0, Math.floor((k - (firstM + 1.0) * ptJeM - a.y0Pt) * a.pxProPt))
  const yBis = Math.min(bild.height - 1, Math.ceil((k - (traufeM - 0.8) * ptJeM - a.y0Pt) * a.pxProPt))
  if (yBis <= yVon) return null
  const pkt: { x: number; h: number }[] = []
  const spalten: number[] = []
  for (let px = Math.floor((xLinksPt - a.x0Pt) * a.pxProPt); px <= Math.ceil((xRechtsPt - a.x0Pt) * a.pxProPt); px += 2) {
    if (px < 0 || px >= bild.width) continue
    const xM = (a.x0Pt + (px + 0.5) / a.pxProPt - xLinksPt) / ptJeM
    spalten.push(xM)
    let treffer = 0, vorher = false
    for (let y = yVon; y <= yBis && treffer < 3; y++) {
      const i = (y * bild.width + px) * 4
      const d = istDunkel(bild.data[i], bild.data[i + 1], bild.data[i + 2])
      if (d && !vorher) { pkt.push({ x: xM, h: (k - (a.y0Pt + (y + 0.5) / a.pxProPt)) / ptJeM }); treffer++ }
      vorher = d
    }
  }
  if (pkt.length < 20 || spalten.length < 20) return null
  // Mehrere Geraden nacheinander suchen (jeweils ohne die Treffer der vorigen): Dachoberkante, Dachunterkante, Solarmodule …
  // Die Dachlinie ist die Gerade, die an BEIDEN Fassadenkanten in [Traufe − 0,35 m, First + 0,35 m] liegt (Koten als Gegenprobe) und die meisten Spalten trägt.
  type Gerade = { m: number; c: number; n: number }
  const kandidaten: Gerade[] = []
  let rest = pkt
  for (let runde = 0; runde < 4 && rest.length >= 20; runde++) {
    let best: Gerade | null = null
    const schritt = Math.max(1, Math.floor(rest.length / 60))
    for (let i = 0; i < rest.length; i += schritt) for (let j = i + schritt; j < rest.length; j += schritt) {
      const dx = rest[j].x - rest[i].x
      if (dx < laengeM * 0.3) continue
      const m = (rest[j].h - rest[i].h) / dx, c = rest[i].h - m * rest[i].x
      if (Math.abs(m) > 0.6) continue // flacher als ~30°
      const in_ = new Set<number>()
      for (const p of rest) if (Math.abs(p.h - (m * p.x + c)) <= 0.12) in_.add(Math.round(p.x * 50))
      if (!best || in_.size > best.n) best = { m, c, n: in_.size }
    }
    if (!best) break
    kandidaten.push(best)
    const g = best
    rest = rest.filter((p) => Math.abs(p.h - (g.m * p.x + g.c)) > 0.12)
  }
  const imBereich = (h: number) => h >= traufeM - 0.35 && h <= firstM + 0.35
  const passend = kandidaten.filter((g) => imBereich(g.c) && imBereich(g.m * laengeM + g.c) && g.n / spalten.length >= 0.35).sort((p, q) => q.n - p.n)
  if (!passend.length) return null
  // Bei fast gleich gut getragenen Geraden gilt die höchste (Dachoberkante statt Unterkante der Platte)
  const best = passend.filter((g) => g.n >= 0.6 * passend[0].n).sort((p, q) => (q.c + q.m * laengeM / 2) - (p.c + p.m * laengeM / 2))[0]
  const anteil = best.n / spalten.length
  const r2 = (v: number) => Math.round(v * 100) / 100
  return { linksM: r2(best.c), rechtsM: r2(best.m * laengeM + best.c), anteil: r2(Math.min(1, anteil)) }
}
