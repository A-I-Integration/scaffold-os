// ============================================================
// SCAFFOLD OS – Abwicklung aus einer Punktwolke (reine Logik)
//
// Aus den Scanpunkten (x y z, Z oben) werden die Außenwände des Gebäudes gefunden und je Wand Länge und Höhe gemessen.
// „Abwicklung“ = alle Wände nebeneinander gelegt: Summe der Längen (Breite der Abwicklung) und die größte Höhe.
//
// Weg: 1) Einheit erkennen und in Meter umrechnen. 2) Wandzellen (0,2-m-Raster) = Zellen mit großer senkrechter Ausdehnung
// (Boden und Dach haben die nicht). 3) Hauptrichtung des Gebäudes aus den Wandzellen (viele Zellen auf wenigen Geraden).
// 4) Geraden als Spitzen im Querschnitt, je Gerade zusammenhängende Abschnitte = Wände. 5) Höhe je 0,2 m entlang der Wand
// aus den Punkten (Oberkante bis Fuß, Fuß aus dem Gelände vor der Wand).
// Annahmen: Gebäude hat überwiegend rechtwinklige Wände; die Wandseite zum Gebäude hin ist im Scan hohl (nicht gescannt).
// ============================================================
import { schaetzeEinheit } from '@/lib/cad/modell-analyse'
import { EINHEIT_FAKTOR, type Einheit } from '@/lib/cad/modell-import'

export interface AbwicklungSeite {
  nr: number
  laengeM: number
  /** größte gemessene Wandhöhe (Fuß bis Oberkante, bei Giebel bis zum First) */
  hoeheMaxM: number
  hoeheMittelM: number
  flaecheM2: number
  /** Anteil der Wandlänge, der im Scan tatsächlich Punkte hat (der Rest ist verdeckt und wird überbrückt) */
  abdeckungProzent: number
  /** Geländehöhe am Wandfuß (tiefster Wert) und Oberkante der Wand (Mittel / höchster Wert), absolut in Metern (Z der Datei) */
  fussMinM: number
  obenMittelM: number
  obenMaxM: number
  /** Wand des Hauptgebäudes (das umlaufende Rechteck); weitere Wände (Anbauten, Mauern, Garagen) sind zum Zuschalten da */
  hauptbau: boolean
  /** Anfang und Ende der Wand in den Koordinaten der Datei, umgerechnet in Meter */
  von: [number, number]
  bis: [number, number]
}

export interface AbwicklungErgebnis {
  einheit: Einheit
  einheitSicher: boolean
  drehungGrad: number
  /** Faktor Dateieinheit → Meter (die Wandkoordinaten `von`/`bis` sind bereits in Metern) */
  faktor: number
  seiten: AbwicklungSeite[]
  summeLaengeM: number
  hoeheMaxM: number
  summeFlaecheM2: number
  hinweise: string[]
}

const ZELLE = 0.2
const MIN_WAND_HOEHE_M = 2.5
const MIN_PUNKTE_ZELLE = 8
const MIN_WAND_LAENGE_M = 3
const LUECKE_M = 1.0
const STREIFEN_M = 0.35

function prozentil(sortiert: number[], q: number): number {
  if (sortiert.length === 0) return NaN
  return sortiert[Math.min(sortiert.length - 1, Math.max(0, Math.floor(q * (sortiert.length - 1) + 0.5)))]
}

/** Erkennt die Einheit aus den Ausmaßen (Z oben) und gibt den Faktor in Meter zurück. */
export function einheitDerPunkte(p: ArrayLike<number>): { einheit: Einheit; faktor: number; sicher: boolean } {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i + 2 < p.length; i += 3) for (let a = 0; a < 3; a++) { const v = p[i + a]; if (Number.isFinite(v)) { if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v } }
  const spann: [number, number, number] = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]]
  const { einheit, sicher } = schaetzeEinheit(spann, 'z')
  return { einheit, faktor: EINHEIT_FAKTOR[einheit], sicher }
}

interface Zellen { w: number; h: number; x0: number; y0: number; zmin: Float32Array; zmax: Float32Array; n: Uint16Array }

function zellenAus(px: Float64Array, py: Float64Array, pz: Float64Array): Zellen {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < px.length; i++) { if (px[i] < x0) x0 = px[i]; if (px[i] > x1) x1 = px[i]; if (py[i] < y0) y0 = py[i]; if (py[i] > y1) y1 = py[i] }
  const w = Math.floor((x1 - x0) / ZELLE) + 1, h = Math.floor((y1 - y0) / ZELLE) + 1
  const zmin = new Float32Array(w * h).fill(Infinity), zmax = new Float32Array(w * h).fill(-Infinity), n = new Uint16Array(w * h)
  for (let i = 0; i < px.length; i++) {
    const k = Math.floor((py[i] - y0) / ZELLE) * w + Math.floor((px[i] - x0) / ZELLE)
    if (pz[i] < zmin[k]) zmin[k] = pz[i]
    if (pz[i] > zmax[k]) zmax[k] = pz[i]
    if (n[k] < 65535) n[k]++
  }
  return { w, h, x0, y0, zmin, zmax, n }
}

/** Dreht um den Winkel und gibt die Verteilung (Histogramme) der beiden Achsen zurück. */
function bewerteWinkel(zx: number[], zy: number[], grad: number): number {
  const a = (grad * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  const hu = new Map<number, number>(), hv = new Map<number, number>()
  for (let i = 0; i < zx.length; i++) {
    const u = Math.round((zx[i] * c + zy[i] * s) / ZELLE), v = Math.round((-zx[i] * s + zy[i] * c) / ZELLE)
    hu.set(u, (hu.get(u) ?? 0) + 1); hv.set(v, (hv.get(v) ?? 0) + 1)
  }
  let sum = 0
  for (const n of hu.values()) sum += n * n
  for (const n of hv.values()) sum += n * n
  return sum
}

function findeHauptrichtung(zx: number[], zy: number[]): number {
  let best = 0, bestS = -1
  for (let g = 0; g < 90; g += 1) { const s = bewerteWinkel(zx, zy, g); if (s > bestS) { bestS = s; best = g } }
  let fein = best, feinS = bestS
  for (let g = best - 1; g <= best + 1; g += 0.1) { const s = bewerteWinkel(zx, zy, g); if (s > feinS) { feinS = s; fein = g } }
  return fein
}

/** Spitzen im Histogramm (Position in Metern), zusammengefasst über 3 Bins, mit Mindestabstand. */
function spitzen(werte: number[], minAnzahl: number): number[] {
  const h = new Map<number, number>()
  for (const v of werte) { const b = Math.round(v / ZELLE); h.set(b, (h.get(b) ?? 0) + 1) }
  const fenster = (b: number) => (h.get(b - 1) ?? 0) + (h.get(b) ?? 0) + (h.get(b + 1) ?? 0)
  const kand = [...h.keys()].map((b) => ({ b, s: fenster(b) })).filter((k) => k.s >= minAnzahl).sort((a, b) => b.s - a.s)
  const aus: { b: number; s: number }[] = []
  for (const k of kand) if (aus.every((a) => Math.abs(a.b - k.b) > 4)) aus.push(k)
  return aus.map((a) => {
    // gewichteter Mittelpunkt der 3 Bins
    const ws = [a.b - 1, a.b, a.b + 1].map((b) => h.get(b) ?? 0)
    return ((a.b - 1) * ws[0] + a.b * ws[1] + (a.b + 1) * ws[2]) / (ws[0] + ws[1] + ws[2]) * ZELLE
  }).sort((a, b) => a - b)
}

/**
 * Punkte (x y z hintereinander, Z oben, beliebige Einheit) → Wände und Abwicklung.
 * `einheit` überschreibt die automatische Erkennung.
 */
export function abwicklungAusPunkten(punkte: ArrayLike<number>, opt: { einheit?: Einheit } = {}): AbwicklungErgebnis | { fehler: string } {
  const n = Math.floor(punkte.length / 3)
  if (n < 1000) return { fehler: 'Zu wenige Punkte für eine Abwicklung.' }
  const erk = opt.einheit ? { einheit: opt.einheit, faktor: EINHEIT_FAKTOR[opt.einheit], sicher: true } : einheitDerPunkte(punkte)
  const px = new Float64Array(n), py = new Float64Array(n), pz = new Float64Array(n)
  for (let i = 0; i < n; i++) { px[i] = punkte[i * 3] * erk.faktor; py[i] = punkte[i * 3 + 1] * erk.faktor; pz[i] = punkte[i * 3 + 2] * erk.faktor }
  const hinweise: string[] = []

  const z = zellenAus(px, py, pz)
  const wx: number[] = [], wy: number[] = []
  for (let r = 0; r < z.h; r++) for (let c = 0; c < z.w; c++) {
    const k = r * z.w + c
    if (z.n[k] >= MIN_PUNKTE_ZELLE && z.zmax[k] - z.zmin[k] >= MIN_WAND_HOEHE_M) { wx.push(z.x0 + (c + 0.5) * ZELLE); wy.push(z.y0 + (r + 0.5) * ZELLE) }
  }
  if (wx.length < 30) return { fehler: 'Im Scan wurden keine senkrechten Wände gefunden (Gebäude zu klein, nur Gelände oder falsche Einheit).' }

  const grad = findeHauptrichtung(wx, wy)
  const a = (grad * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a)
  const toU = (x: number, y: number) => x * co + y * si
  const toV = (x: number, y: number) => -x * si + y * co
  const fromUV = (u: number, v: number): [number, number] => [u * co - v * si, u * si + v * co]

  const wu = wx.map((x, i) => toU(x, wy[i])), wv = wx.map((x, i) => toV(x, wy[i]))
  const minZellen = Math.round(MIN_WAND_LAENGE_M / ZELLE) * 3 / 2 // mindestens ~4,5 m Wand über 3 Bins
  const uLinien = spitzen(wu, minZellen), vLinien = spitzen(wv, minZellen)

  // Punkte einmal in u/v umrechnen
  const pu = new Float64Array(n), pv = new Float64Array(n)
  for (let i = 0; i < n; i++) { pu[i] = toU(px[i], py[i]); pv[i] = toV(px[i], py[i]) }

  const seiten: Omit<AbwicklungSeite, 'nr'>[] = []

  /** Misst eine Wand: Linie (Querwert), Abschnitt [t0,t1] entlang. Gibt null zurück, wenn der Scan dort zu lückenhaft ist. */
  const messeWand = (achseU: boolean, linie: number, t0: number, t1: number, hauptbau: boolean): Omit<AbwicklungSeite, 'nr'> | null => {
    const laenge = t1 - t0
    const anf = t0
    const bins = Math.max(1, Math.round(laenge / ZELLE))
    const wand: number[][] = Array.from({ length: bins }, () => [])
    const vorneP: number[][] = Array.from({ length: bins }, () => []), vorneN: number[][] = Array.from({ length: bins }, () => [])
    for (let i = 0; i < n; i++) {
      const quer = (achseU ? pu[i] : pv[i]) - linie
      if (quer > 2 || quer < -2) continue
      const t = (achseU ? pv[i] : pu[i]) - anf
      if (t < 0 || t >= laenge) continue
      const b = Math.min(bins - 1, Math.floor(t / ZELLE))
      if (Math.abs(quer) <= STREIFEN_M) wand[b].push(pz[i])
      else if (quer > 0) vorneP[b].push(pz[i])
      else vorneN[b].push(pz[i])
    }
    const hoehen: number[] = new Array(bins).fill(NaN)
    const fussBins: number[] = new Array(bins).fill(NaN)
    for (let b = 0; b < bins; b++) {
      if (wand[b].length < 5) continue
      const w = [...wand[b]].sort((p, q) => p - q)
      const oben = prozentil(w, 0.98)
      // Fuß = tiefster Punkt: an der Wand selbst oder im Gelände davor. Die Innenseite (Dach, hohl) liegt höher und zählt dadurch nicht.
      let fuss = prozentil(w, 0.02)
      for (const seite of [vorneP[b], vorneN[b]]) {
        if (seite.length >= 5) fuss = Math.min(fuss, prozentil([...seite].sort((p, q) => p - q), 0.05))
      }
      const h = oben - fuss
      if (h > 0.5) { hoehen[b] = h; fussBins[b] = fuss }
    }
    const belegt = hoehen.filter((h) => Number.isFinite(h)).length
    if (belegt < bins * 0.3) return null // zu lückenhaft: kein verlässlicher Wandabschnitt
    // Lücken (verdeckt) aus den Nachbarn überbrücken
    let letzte = -1
    for (let b = 0; b < bins; b++) {
      if (!Number.isFinite(hoehen[b])) continue
      if (letzte >= 0 && b - letzte > 1) for (let k = letzte + 1; k < b; k++) hoehen[k] = hoehen[letzte] + ((hoehen[b] - hoehen[letzte]) * (k - letzte)) / (b - letzte)
      letzte = b
    }
    const erster = hoehen.findIndex((h) => Number.isFinite(h))
    for (let b = 0; b < erster; b++) hoehen[b] = hoehen[erster]
    for (let b = bins - 1; b >= 0 && !Number.isFinite(hoehen[b]); b--) hoehen[b] = hoehen[letzte]
    // Fußhöhe in den Lücken: letzter bekannter Wert (nur für Mittel/Maximum der Oberkante)
    let lf = fussBins.find((f) => Number.isFinite(f)) as number
    const fussFuell = fussBins.map((f) => { if (Number.isFinite(f)) lf = f; return lf })
    const obenAbs = hoehen.map((h, b) => fussFuell[b] + h)
    const flaeche = hoehen.reduce((sum, h) => sum + h * (laenge / bins), 0)
    const von = achseU ? fromUV(linie, anf) : fromUV(anf, linie)
    const bis = achseU ? fromUV(linie, anf + laenge) : fromUV(anf + laenge, linie)
    return { laengeM: laenge, hoeheMaxM: Math.max(...hoehen), hoeheMittelM: flaeche / laenge, flaecheM2: flaeche, abdeckungProzent: Math.round((belegt / bins) * 100), fussMinM: Math.min(...fussFuell), obenMittelM: obenAbs.reduce((a, b) => a + b, 0) / bins, obenMaxM: Math.max(...obenAbs), hauptbau, von, bis }
  }

  // --- 1) Hauptgebäude: das Rechteck, dessen vier Seiten am meisten durch Wandzellen gestützt sind ---
  const belegtZelle = new Set<number>()
  const SCHL = 100000
  for (let i = 0; i < wu.length; i++) belegtZelle.add(Math.round(wu[i] / ZELLE) * SCHL + Math.round(wv[i] / ZELLE))
  const hatWand = (u: number, v: number): boolean => {
    const cu = Math.round(u / ZELLE), cv = Math.round(v / ZELLE)
    for (let du = -1; du <= 1; du++) for (let dv = -1; dv <= 1; dv++) if (belegtZelle.has((cu + du) * SCHL + (cv + dv))) return true
    return false
  }
  const stuetzung = (achseU: boolean, linie: number, t0: number, t1: number): number => {
    let ok = 0, alle = 0
    for (let t = t0; t <= t1; t += ZELLE) { alle++; if (achseU ? hatWand(linie, t) : hatWand(t, linie)) ok++ }
    return alle ? ok / alle : 0
  }
  let rechteck: { u0: number; u1: number; v0: number; v1: number; punkte: number } | null = null
  for (let i = 0; i < uLinien.length; i++) for (let j = i + 1; j < uLinien.length; j++) {
    const u0 = uLinien[i], u1 = uLinien[j]
    if (u1 - u0 < 4) continue
    for (let k = 0; k < vLinien.length; k++) for (let l = k + 1; l < vLinien.length; l++) {
      const v0 = vLinien[k], v1 = vLinien[l]
      if (v1 - v0 < 4) continue
      const sides = [stuetzung(false, v0, u0, u1), stuetzung(false, v1, u0, u1), stuetzung(true, u0, v0, v1), stuetzung(true, u1, v0, v1)]
      if (Math.min(...sides) < 0.5) continue
      const gestuetzt = sides[0] * (u1 - u0) + sides[1] * (u1 - u0) + sides[2] * (v1 - v0) + sides[3] * (v1 - v0)
      if (!rechteck || gestuetzt > rechteck.punkte) rechteck = { u0, u1, v0, v1, punkte: gestuetzt }
    }
  }
  const hauptLinien: { achseU: boolean; linie: number; t0: number; t1: number }[] = []
  if (rechteck) {
    const r = rechteck
    hauptLinien.push({ achseU: false, linie: r.v0, t0: r.u0, t1: r.u1 }, { achseU: false, linie: r.v1, t0: r.u0, t1: r.u1 }, { achseU: true, linie: r.u0, t0: r.v0, t1: r.v1 }, { achseU: true, linie: r.u1, t0: r.v0, t1: r.v1 })
    for (const h of hauptLinien) { const m = messeWand(h.achseU, h.linie, h.t0, h.t1, true); if (m) seiten.push(m) }
  } else hinweise.push('Kein geschlossenes Rechteck als Hauptgebäude erkannt – bitte die erkannten Wände einzeln prüfen und auswählen.')

  // --- 2) weitere Wände (Anbauten, Mauern, Garagen): zusammenhängende Abschnitte entlang der übrigen Geraden ---
  const liegtAufHaupt = (achseU: boolean, linie: number, t0: number, t1: number): boolean =>
    hauptLinien.some((h) => h.achseU === achseU && Math.abs(h.linie - linie) < 0.8 && Math.min(t1, h.t1) - Math.max(t0, h.t0) > 0.5 * (t1 - t0))
  const weitere = (achseU: boolean, linie: number) => {
    const entlang: number[] = []
    for (let i = 0; i < wu.length; i++) {
      const quer = achseU ? wu[i] : wv[i]
      if (Math.abs(quer - linie) <= STREIFEN_M) entlang.push(achseU ? wv[i] : wu[i])
    }
    entlang.sort((p, q) => p - q)
    const laeufe: [number, number][] = []
    for (const t of entlang) {
      const l = laeufe[laeufe.length - 1]
      if (l && t - l[1] <= LUECKE_M) l[1] = t; else laeufe.push([t, t])
    }
    for (const [a0, a1] of laeufe) {
      const t0 = a0 - ZELLE / 2, t1 = a1 + ZELLE / 2
      if (t1 - t0 < MIN_WAND_LAENGE_M || liegtAufHaupt(achseU, linie, t0, t1)) continue
      const m = messeWand(achseU, linie, t0, t1, false)
      if (m) seiten.push(m)
    }
  }
  for (const u of uLinien) weitere(true, u)
  for (const v of vLinien) weitere(false, v)

  if (seiten.length === 0) return { fehler: 'Es wurden keine zusammenhängenden Wände von mindestens 3 m Länge gefunden.' }
  // Hauptgebäude zuerst, dann die weiteren Wände nach Länge
  seiten.sort((p, q) => Number(q.hauptbau) - Number(p.hauptbau) || q.laengeM - p.laengeM)
  const fertig = seiten.map((s, i) => ({ nr: i + 1, ...s }))
  if (fertig.some((s) => s.abdeckungProzent < 60)) hinweise.push('Bei einigen Wänden fehlen Scan-Punkte (verdeckt durch Bewuchs, Fahrzeuge o. Ä.); die Höhe wurde dort aus den Nachbarbereichen überbrückt.')
  if (!erk.sicher) hinweise.push(`Einheit der Datei als ${erk.einheit === 'm' ? 'Meter' : erk.einheit} angenommen (nicht eindeutig) – bitte prüfen.`)
  const summe = fertig.some((x) => x.hauptbau) ? fertig.filter((x) => x.hauptbau) : fertig
  return {
    einheit: erk.einheit,
    einheitSicher: erk.sicher,
    drehungGrad: Math.round(grad * 10) / 10,
    faktor: erk.faktor,
    seiten: fertig,
    summeLaengeM: summe.reduce((s, x) => s + x.laengeM, 0),
    hoeheMaxM: Math.max(...summe.map((x) => x.hoeheMaxM)),
    summeFlaecheM2: summe.reduce((s, x) => s + x.flaecheM2, 0),
    hinweise,
  }
}

/** Abwicklung nur aus den gewählten Wänden (die Person kann falsch erkannte abwählen). */
export function summiereAbwicklung(seiten: AbwicklungSeite[], gewaehlt: ReadonlySet<number>): { laengeM: number; hoeheMaxM: number; flaecheM2: number; anzahl: number } {
  const g = seiten.filter((s) => gewaehlt.has(s.nr))
  return { laengeM: g.reduce((s, x) => s + x.laengeM, 0), hoeheMaxM: g.reduce((m, x) => Math.max(m, x.hoeheMaxM), 0), flaecheM2: g.reduce((s, x) => s + x.flaecheM2, 0), anzahl: g.length }
}

export interface Haupthaus {
  /** Mitte des Hauses in Metern (Koordinaten der Datei, Einheit schon umgerechnet) */
  mitteX: number
  mitteY: number
  /** Richtung der langen Seite in der Datei-Ebene (Einheitsvektor) */
  achseX: number
  achseY: number
  laengeM: number
  breiteM: number
  /** Traufe und First über dem tiefsten Wandfuß */
  traufeM: number
  firstM: number
  dachform: 'satteldach' | 'flachdach'
  /** Absolute Höhe (Z der Datei, Meter) des tiefsten Wandfußes: dort liegt später der Boden des Gerüsts */
  bodenZM: number
  hinweise: string[]
}

/** Maße des Hauptgebäudes (Rechteck aus vier Wänden). Ohne die vier Hauptwände: null. */
export function haupthausAus(e: AbwicklungErgebnis, gewaehlt?: ReadonlySet<number>): Haupthaus | null {
  const w = e.seiten.filter((s) => s.hauptbau && (!gewaehlt || gewaehlt.has(s.nr)))
  if (w.length !== 4) return null
  const lang = [...w].sort((a, b) => b.laengeM - a.laengeM)
  const laengs = lang.slice(0, 2), quer = lang.slice(2)
  const dx = laengs[0].bis[0] - laengs[0].von[0], dy = laengs[0].bis[1] - laengs[0].von[1], dl = Math.hypot(dx, dy) || 1
  const pts = w.flatMap((s) => [s.von, s.bis])
  const mitteX = pts.reduce((a, p) => a + p[0], 0) / pts.length, mitteY = pts.reduce((a, p) => a + p[1], 0) / pts.length
  const boden = Math.min(...w.map((s) => s.fussMinM))
  const traufe = (laengs[0].obenMittelM + laengs[1].obenMittelM) / 2 - boden
  const first = Math.max(...quer.map((s) => s.obenMaxM), ...laengs.map((s) => s.obenMaxM)) - boden
  const hinweise: string[] = []
  const giebel = first - traufe >= 1.5
  if (e.seiten.some((s) => s.hauptbau && s.fussMinM - boden > 0.8)) hinweise.push('Das Gelände steigt an dem Haus an; das Gerüst steht im Modell auf dem tiefsten Wandfuß.')
  return {
    mitteX, mitteY, achseX: dx / dl, achseY: dy / dl,
    laengeM: Math.round(((laengs[0].laengeM + laengs[1].laengeM) / 2) * 100) / 100,
    breiteM: Math.round(((quer[0].laengeM + quer[1].laengeM) / 2) * 100) / 100,
    traufeM: Math.round(traufe * 100) / 100,
    firstM: Math.round((giebel ? first : traufe) * 100) / 100,
    dachform: giebel ? 'satteldach' : 'flachdach',
    bodenZM: boden,
    hinweise,
  }
}

// ============================================================
// Technisch längste Abwicklung: Wände, die an den Ecken aneinanderstoßen, bilden einen zusammenhängenden Gerüstzug.
// Je Zug: Länge (Breite der Abwicklung), größte Höhe, Wandfläche. Die „technisch längste Abwicklung“ ist der längste Zug;
// die Gesamtabwicklung die Summe aller gewählten Wände. Getrennte Züge (Anbau ohne Verbindung, Mauer) zählen nicht zusammen.
// ============================================================
export interface GeruestZug {
  /** Nummern der Wände in diesem Zug */
  waende: number[]
  laengeM: number
  hoeheMaxM: number
  flaecheM2: number
  /** Zahl der Ecken innerhalb des Zuges (Verbindungen zwischen zwei Wänden); beim geschlossenen Umlauf = Wandzahl */
  ecken: number
  geschlossen: boolean
}
export interface Kennzahlen {
  /** Längster zusammenhängender Zug (technisch längste Abwicklung in der Breite) */
  laengsterZug: GeruestZug
  /** Zug mit der größten Wandfläche (größte zusammenhängende Gerüstfläche) */
  groessterZug: GeruestZug
  /** größte Höhe über alle gewählten Wände (technisch längste Abwicklung in der Höhe) */
  hoeheMaxM: number
  gesamtLaengeM: number
  gesamtFlaecheM2: number
  zuege: GeruestZug[]
}

const ECKE_M = 1.2

/** Gewählte Wände zu zusammenhängenden Zügen verbinden (Endpunkte näher als 1,2 m = Ecke). Ohne Wände: null. */
export function kennzahlenAus(seiten: AbwicklungSeite[], gewaehlt?: ReadonlySet<number>): Kennzahlen | null {
  const w = seiten.filter((s) => !gewaehlt || gewaehlt.has(s.nr))
  if (w.length === 0) return null
  const nah = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= ECKE_M
  const ecken = new Map<number, Set<number>>()
  for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) {
    const a = w[i], b = w[j]
    const treffer = [a.von, a.bis].some((p) => [b.von, b.bis].some((q) => nah(p, q)))
    if (!treffer) continue
    ecken.set(a.nr, (ecken.get(a.nr) ?? new Set()).add(b.nr))
    ecken.set(b.nr, (ecken.get(b.nr) ?? new Set()).add(a.nr))
  }
  const besucht = new Set<number>()
  const zuege: GeruestZug[] = []
  for (const start of w) {
    if (besucht.has(start.nr)) continue
    const stapel = [start.nr]; const teil: AbwicklungSeite[] = []
    besucht.add(start.nr)
    while (stapel.length) {
      const nr = stapel.pop()!
      teil.push(w.find((s) => s.nr === nr)!)
      for (const n of ecken.get(nr) ?? []) if (!besucht.has(n)) { besucht.add(n); stapel.push(n) }
    }
    let eckenImZug = 0
    for (const s of teil) eckenImZug += [...(ecken.get(s.nr) ?? [])].filter((n) => teil.some((t) => t.nr === n)).length
    eckenImZug /= 2
    teil.sort((p, q) => p.nr - q.nr)
    zuege.push({
      waende: teil.map((s) => s.nr),
      laengeM: teil.reduce((s, x) => s + x.laengeM, 0),
      hoeheMaxM: teil.reduce((m, x) => Math.max(m, x.hoeheMaxM), 0),
      flaecheM2: teil.reduce((s, x) => s + x.flaecheM2, 0),
      ecken: eckenImZug,
      geschlossen: teil.length >= 3 && eckenImZug >= teil.length,
    })
  }
  zuege.sort((p, q) => q.laengeM - p.laengeM)
  const groesster = [...zuege].sort((p, q) => q.flaecheM2 - p.flaecheM2)[0]
  return {
    laengsterZug: zuege[0],
    groessterZug: groesster,
    hoeheMaxM: w.reduce((m, x) => Math.max(m, x.hoeheMaxM), 0),
    gesamtLaengeM: w.reduce((s, x) => s + x.laengeM, 0),
    gesamtFlaecheM2: w.reduce((s, x) => s + x.flaecheM2, 0),
    zuege,
  }
}

/** Gerüstlänge eines Zuges: Wandlänge + 2 × Abstand je Ecke (das Gerüst läuft außen um die Ecke). */
export const geruestLaengeM = (zug: GeruestZug, abstandM: number): number => zug.laengeM + 2 * Math.max(0, abstandM) * zug.ecken

/**
 * Dreiecke eines Modells (x y z je Eckpunkt, 9 Werte je Dreieck) → Punkte (x y z, Z oben) für die Abwicklung.
 * Fotogrammetrie- und CAD-Modelle sind Flächen; sie werden gleichmäßig abgetastet, damit auch große Dreiecke Punkte liefern.
 * `oben` sagt, welche Achse in der Datei nach oben zeigt (glTF: Y). Höchstens `maxPunkte` Punkte.
 */
export function punkteAusDreiecken(dreiecke: ArrayLike<number>, oben: 'y' | 'z', maxPunkte = 1_500_000): Float32Array {
  const n = Math.floor(dreiecke.length / 9)
  if (n === 0) return new Float32Array(0)
  const flaeche = new Float64Array(n)
  let gesamt = 0
  for (let i = 0; i < n; i++) {
    const o = i * 9
    const ax = dreiecke[o + 3] - dreiecke[o], ay = dreiecke[o + 4] - dreiecke[o + 1], az = dreiecke[o + 5] - dreiecke[o + 2]
    const bx = dreiecke[o + 6] - dreiecke[o], by = dreiecke[o + 7] - dreiecke[o + 1], bz = dreiecke[o + 8] - dreiecke[o + 2]
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx
    flaeche[i] = 0.5 * Math.hypot(cx, cy, cz)
    gesamt += flaeche[i]
  }
  // Punktabstand so, dass maxPunkte nicht überschritten wird; mindestens 0,1 m, höchstens 1 Punkt je Dreieck-Ecke
  const abstand = Math.max(0.1, Math.sqrt(gesamt / Math.max(1, maxPunkte / 2)))
  const proFlaeche = 1 / (abstand * abstand)
  const stride = Math.max(1, Math.ceil((n * 3) / maxPunkte))
  const out: number[] = []
  const push = (x: number, y: number, z: number) => { if (oben === 'y') out.push(x, -z, y); else out.push(x, y, z) }
  let saat = 12345
  const zufall = () => { saat = (saat * 1103515245 + 12345) & 0x7fffffff; return saat / 0x7fffffff }
  for (let i = 0; i < n; i++) {
    const o = i * 9
    if (i % stride === 0) push(dreiecke[o], dreiecke[o + 1], dreiecke[o + 2])
    const k = Math.min(2000, Math.floor(flaeche[i] * proFlaeche))
    for (let j = 0; j < k && out.length / 3 < maxPunkte; j++) {
      let r1 = zufall(), r2 = zufall()
      if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2 }
      const r0 = 1 - r1 - r2
      push(r0 * dreiecke[o] + r1 * dreiecke[o + 3] + r2 * dreiecke[o + 6], r0 * dreiecke[o + 1] + r1 * dreiecke[o + 4] + r2 * dreiecke[o + 7], r0 * dreiecke[o + 2] + r1 * dreiecke[o + 5] + r2 * dreiecke[o + 8])
    }
    if (out.length / 3 >= maxPunkte) break
  }
  return Float32Array.from(out)
}
