// ============================================================
// SCAFFOLD OS – Balkone / Vorsprünge aus einem Scan erkennen (reine Logik)
//
// Idee: Ein Balkon ist eine waagerechte Platte, die ein Stück vor der Wand steht. Pro Hauptwand werden die Punkte
// im Streifen vor der Wand (QMIN–QMAX m Abstand) und zwischen „2,4 m über dem Fuß“ und „0,8 m unter der Wandoberkante“
// betrachtet (so fallen Gelände, Fahrzeuge und das Dach/der Dachüberstand heraus). In jeder 10-cm-Höhenschicht werden
// Abschnitte entlang der Wand gesucht, in denen viele Punkte liegen; Abschnitte ab 0,8 m Länge, die über mehrere
// Schichten übereinander passen, sind EIN Balkon. Mehrere Balkone übereinander (gleicher Grundriss, ≥ 1,8 m Abstand)
// zählen als Stapel („ebenen“).
//
// Ergebnis ist ein VORSCHLAG: Vordächer, Erker, Regenrinnen-Halter oder dichter Bewuchs können mit erkannt werden
// bzw. dünne Scans können Balkone auslassen – die Person prüft und wählt je Balkon.
//
// Koordinaten: Die Wandpunkte `von`/`bis` und `haus.mitte*` sind Meter in der Datei-Ebene; die Rohpunkte sind in
// Dateieinheit (Faktor → Meter). Umrechnung in das CAD-Haus wie lib/cad/haus-platzierung.ts:
//   Anzeige-Ebene: x = X, z = −Y; Drehung um −th mit th = atan2(achseZ, achseX), achseZ = −achseY;
//   u = Position entlang der langen Achse (CAD-x), w = Position quer dazu (CAD-z relativ zur Hausmitte, vorne = +).
// ============================================================
import type { AbwicklungSeite, Haupthaus } from './abwicklung'

export const VS = {
  BIN_M: 0.1,
  QMIN_M: 0.35,
  QMAX_M: 3.2,
  UEBER_FUSS_M: 2.4,
  UNTER_OBEN_M: 0.8,
  MIN_PUNKTE: 8,
  MIN_BREITE_M: 0.8,
  MIN_TIEFE_M: 0.45,
  LUECKE_M: 0.3,
  STAPEL_ABSTAND_M: 1.8,
} as const

export type VorsprungSeite = 'front' | 'back' | 'left' | 'right'
export interface ScanVorsprung {
  /** Nummer der Wand (AbwicklungSeite.nr), an der der Vorsprung sitzt */
  wandNr: number
  side: VorsprungSeite
  /** Mitte entlang der Fassade, 0 = Fassadenmitte (wie CadBalkon.offsetAlongM) */
  offsetAlongM: number
  widthM: number
  depthM: number
  /** Unterkante der untersten Platte über dem Wandfuß */
  untereKanteM: number
  /** Anzahl übereinanderliegender Platten mit gleichem Grundriss */
  ebenen: number
}

const runde2 = (n: number) => Math.round(n * 100) / 100
const prozentil = (s: number[], q: number) => s.length ? s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1) + 0.5)))] : NaN

interface Lauf { iz: number; b0: number; b1: number; tiefe: number }

function erkenneAnWand(punkte: ArrayLike<number>, faktor: number, w: AbwicklungSeite, haus: Pick<Haupthaus, 'mitteX' | 'mitteY'>): Lauf[] {
  const dx = w.bis[0] - w.von[0], dy = w.bis[1] - w.von[1], len = Math.hypot(dx, dy)
  if (!(len > 0)) return []
  const ex = dx / len, ey = dy / len, nx = -ey, ny = ex
  const innen = (haus.mitteX - w.von[0]) * nx + (haus.mitteY - w.von[1]) * ny
  if (innen === 0) return []
  const aussen = innen > 0 ? -1 : 1
  const zmin = w.fussMinM + VS.UEBER_FUSS_M, zmax = w.obenMittelM - VS.UNTER_OBEN_M
  if (!(zmax > zmin)) return []
  const nb = Math.ceil(len / VS.BIN_M)
  const zellen = new Map<number, number[]>() // Schlüssel iz * nb + ib → Abstände q
  const n = Math.floor(punkte.length / 3)
  for (let i = 0; i < n; i++) {
    const z = punkte[i * 3 + 2] * faktor
    if (z < zmin || z > zmax) continue
    const rx = punkte[i * 3] * faktor - w.von[0], ry = punkte[i * 3 + 1] * faktor - w.von[1]
    const q = (rx * nx + ry * ny) * aussen
    if (q < VS.QMIN_M || q > VS.QMAX_M) continue
    const t = rx * ex + ry * ey
    if (t < 0 || t >= len) continue
    const key = Math.floor((z - zmin) / VS.BIN_M) * nb + Math.floor(t / VS.BIN_M)
    const arr = zellen.get(key)
    if (arr) arr.push(q); else zellen.set(key, [q])
  }
  const jeSchicht = new Map<number, Map<number, number[]>>()
  for (const [key, qs] of zellen) {
    if (qs.length < VS.MIN_PUNKTE) continue
    const iz = Math.floor(key / nb), ib = key % nb
    let m = jeSchicht.get(iz); if (!m) { m = new Map(); jeSchicht.set(iz, m) }
    m.set(ib, qs)
  }
  const luecke = Math.round(VS.LUECKE_M / VS.BIN_M)
  const laeufe: Lauf[] = []
  for (const [iz, m] of jeSchicht) {
    const bins = [...m.keys()].sort((a, b) => a - b)
    let start = bins[0], letzte = bins[0]
    const abschluss = (b0: number, b1: number) => {
      if ((b1 - b0 + 1) * VS.BIN_M < VS.MIN_BREITE_M) return
      const alle: number[] = []
      for (let b = b0; b <= b1; b++) { const qs = m.get(b); if (qs) for (const q of qs) alle.push(q) }
      alle.sort((a, b) => a - b)
      const tiefe = prozentil(alle, 0.9)
      if (tiefe >= VS.MIN_TIEFE_M) laeufe.push({ iz, b0, b1, tiefe })
    }
    for (let k = 1; k < bins.length; k++) {
      if (bins[k] - letzte - 1 > luecke) { abschluss(start, letzte); start = bins[k] }
      letzte = bins[k]
    }
    abschluss(start, letzte)
  }
  return laeufe
}

/**
 * @param punkte Rohpunkte (x y z hintereinander, Z oben, Dateieinheit)
 * @param faktor Dateieinheit → Meter (AbwicklungErgebnis.faktor)
 * @param waende die Hauptwände des Hauses (gewählt, hauptbau)
 * @param haus erkanntes Hauptgebäude (Mitte, Achse, Maße)
 */
export function erkenneVorspruenge(punkte: ArrayLike<number>, faktor: number, waende: AbwicklungSeite[], haus: Haupthaus): ScanVorsprung[] {
  const th = Math.atan2(-haus.achseY, haus.achseX), c = Math.cos(th), s = Math.sin(th)
  const nachHaus = (X: number, Y: number) => { const dX = X - haus.mitteX, dZ = -(Y - haus.mitteY); return { u: dX * c + dZ * s, w: -dX * s + dZ * c } }
  const aus: ScanVorsprung[] = []
  for (const wand of waende) {
    const laeufe = erkenneAnWand(punkte, faktor, wand, haus)
    if (laeufe.length === 0) continue
    const dx = wand.bis[0] - wand.von[0], dy = wand.bis[1] - wand.von[1], len = Math.hypot(dx, dy)
    const ex = dx / len, ey = dy / len
    // Läufe mit gleichem Grundriss (≥ 60 % Überdeckung des kürzeren) gehören zu einem Balkon
    const gruppen: Lauf[][] = []
    for (const l of [...laeufe].sort((a, b) => a.b0 - b.b0 || a.iz - b.iz)) {
      const g = gruppen.find((gr) => {
        const r = gr[0]
        const ueber = Math.min(r.b1, l.b1) - Math.max(r.b0, l.b0) + 1
        return ueber >= 0.6 * Math.min(r.b1 - r.b0 + 1, l.b1 - l.b0 + 1)
      })
      if (g) g.push(l); else gruppen.push([l])
    }
    for (const g of gruppen) {
      const ls = [...g].sort((a, b) => (a.b1 - a.b0) - (b.b1 - b.b0))
      const m = ls[Math.floor(ls.length / 2)]
      const t0 = m.b0 * VS.BIN_M, t1 = (m.b1 + 1) * VS.BIN_M, tm = (t0 + t1) / 2
      const tiefen = g.map((x) => x.tiefe).sort((a, b) => a - b)
      const izs = [...new Set(g.map((x) => x.iz))].sort((a, b) => a - b)
      const zUnten = wand.fussMinM + VS.UEBER_FUSS_M + izs[0] * VS.BIN_M
      let ebenen = 1, letzteEbene = izs[0]
      for (const iz of izs) if ((iz - letzteEbene) * VS.BIN_M >= VS.STAPEL_ABSTAND_M) { ebenen++; letzteEbene = iz }
      const mitte = nachHaus(wand.von[0] + ex * tm, wand.von[1] + ey * tm)
      const wMitte = nachHaus((wand.von[0] + wand.bis[0]) / 2, (wand.von[1] + wand.bis[1]) / 2)
      const quer = Math.abs(wMitte.w) / Math.max(0.01, haus.breiteM / 2) >= Math.abs(wMitte.u) / Math.max(0.01, haus.laengeM / 2)
      const side: VorsprungSeite = quer ? (wMitte.w >= 0 ? 'front' : 'back') : (wMitte.u >= 0 ? 'right' : 'left')
      aus.push({
        wandNr: wand.nr, side,
        offsetAlongM: runde2(quer ? mitte.u : mitte.w),
        widthM: runde2(t1 - t0),
        depthM: runde2(tiefen[Math.floor(tiefen.length / 2)]),
        untereKanteM: runde2(zUnten - wand.fussMinM),
        ebenen,
      })
    }
  }
  return aus.sort((a, b) => a.side.localeCompare(b.side) || a.offsetAlongM - b.offsetAlongM)
}

/** Vorschlag → CAD-Balkon. `geschosshoeheM` aus dem Gebäude (Traufe / Geschosse); Annahme: Platte liegt an der Unterkante des Geschosses. */
export function vorsprungAlsCadBalkon(v: ScanVorsprung, i: number, geschosse: number, geschosshoeheM: number, modus: 'durchlaufend' | 'ausgespart' = 'durchlaufend') {
  const idx = geschosshoeheM > 0 ? Math.round(v.untereKanteM / geschosshoeheM) : 1
  return {
    id: `scan-${i + 1}`,
    side: v.side,
    offsetAlongM: v.offsetAlongM,
    widthM: v.widthM,
    depthM: v.depthM,
    floorIndex: Math.max(0, Math.min(Math.max(0, geschosse - 1), idx)),
    alleLagen: v.ebenen >= 2,
    modus,
  }
}
