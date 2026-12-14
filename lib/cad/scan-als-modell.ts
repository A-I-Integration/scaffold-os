// ============================================================
// SCAFFOLD OS – Scan-Datei (E57, PTX, LAS, XYZ/PTS/TXT/CSV) direkt im CAD als 3D-Gebäudemodell (reine Logik)
//
// Weg: Punkte lesen (lib/cad/punktwolke-lesen, derselbe Leser wie der Worker) → Gebäudehülle als Dreiecksnetz
// (lib/cad/netz: Boden, Raster, größte zusammenhängende Insel) → Dreiecke wie bei OBJ/STL (Y oben, Meter) für den
// bestehenden Modell-Import (Maße, Gebäudeteile, Übernehmen) plus Punktwolke für „Echtes Gebäude“ in der Anzeige.
// Annahme: Scanner-Daten liegen in Metern mit Z oben; die Einheit bleibt in der Oberfläche änderbar.
// ============================================================
import { AUSSEHEN_MAX_BYTES, PUNKTE_MAX, type Aussehen } from '@/lib/cad/modell-aussehen'
import { fuerAnzeige, punkteAusScanDaten } from '@/lib/cad/punktwolke-lesen'
import { platziereAnzeigePunkte } from '@/lib/cad/huelle'
import { netzAusPunktwolke, type Netz } from '@/lib/cad/netz'
import type { Quader } from '@/lib/cad/modell-import'

export type ScanModellErgebnis =
  | { ok: true; dreiecke: Float32Array; quader: Quader; aussehen: Aussehen; punkte: number; hinweis: string; /** alle gelesenen Punkte (x y z, Z oben, Einheit der Datei) für die Abwicklung */ rohPunkte: ArrayLike<number>; /** Schwerpunkt, der beim Zentrieren der Anzeige-Punkte abgezogen wurde (Datei-Einheit) */ anzeigeMitte: [number, number, number] }
  | { ok: false; meldung: string }

/** Netz (Eckpunkte + Indizes) in flache Dreiecke (x y z je Eckpunkt) wie dreieckeAusObj. */
export function netzZuDreiecke(n: Netz): Float32Array {
  const out = new Float32Array(n.dreiecke.length * 3)
  for (let i = 0; i < n.dreiecke.length; i++) {
    const p = n.dreiecke[i] * 3
    out[i * 3] = n.punkte[p]; out[i * 3 + 1] = n.punkte[p + 1]; out[i * 3 + 2] = n.punkte[p + 2]
  }
  return out
}

/** Ausdehnung der Dreiecke je Achse (für den Quader des Modell-Imports). */
export function quaderAusDreiecken(d: Float32Array): Quader | null {
  if (d.length < 9) return null
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (let i = 0; i < d.length; i += 3) {
    const x = d[i], y = d[i + 1], z = d[i + 2]
    if (x < minX) minX = x; if (x > maxX) maxX = x
    if (y < minY) minY = y; if (y > maxY) maxY = y
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
  }
  return { groesse: { x: maxX - minX, y: maxY - minY, z: maxZ - minZ }, punkte: d.length / 3 }
}

/** Punkte (Z oben) in die CAD-Lage (Y oben) drehen, wie three.js es für oben = z tut: (x, y, z) → (x, z, −y). */
export function zObenNachYOben(positionen: Float32Array): Float32Array {
  const out = new Float32Array(positionen.length)
  for (let i = 0; i < positionen.length; i += 3) {
    out[i] = positionen[i]; out[i + 1] = positionen[i + 2]; out[i + 2] = -positionen[i + 1]
  }
  return out
}

/**
 * Rasterweite nach Punktdichte: dichte Scanner-Wolken 0,3 m; dünne Wolken (Drohne, ausgedünnter Export) gröber,
 * sonst zerfällt die Hülle in viele getrennte Zellen. Regel: doppelter mittlerer Punktabstand in der Grundfläche, 0,3–1,0 m, in 0,05-m-Schritten.
 */
export function rasterFuerDichte(px: ArrayLike<number>, py: ArrayLike<number>, anzahl: number): number {
  if (anzahl <= 0) return 0.3
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (let i = 0; i < px.length; i++) { const x = px[i], y = py[i]; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y }
  const flaeche = Math.max(0, maxX - minX) * Math.max(0, maxY - minY)
  if (!(flaeche > 0)) return 0.3
  const abstand = Math.sqrt(flaeche / anzahl)
  const roh = Math.min(1, Math.max(0.3, 2 * abstand))
  return Math.round(roh * 20) / 20
}

export function modellAusScan(daten: ArrayBuffer, name: string, opt: { rasterM?: number } = {}): ScanModellErgebnis {
  if (/\.laz$/i.test(name)) return { ok: false, meldung: 'LAZ (komprimiert) kann der Browser nicht lesen. Bitte als LAS oder E57 exportieren oder die Datei im Aufmaß (Schritt 1, LiDAR / 3D-Scan) hochladen.' }
  if (daten.byteLength > AUSSEHEN_MAX_BYTES) return { ok: false, meldung: 'Die Scan-Datei ist größer als 120 MB. Bitte auf das Gebäude zuschneiden oder im Aufmaß (Schritt 1, LiDAR / 3D-Scan) hochladen.' }
  let roh
  try { roh = punkteAusScanDaten(daten, name) } catch (e) { return { ok: false, meldung: e instanceof Error ? e.message : 'Die Scan-Datei konnte nicht gelesen werden.' } }
  if (roh.length < 60) return { ok: false, meldung: 'In der Scan-Datei wurden zu wenige Punkte gefunden.' }

  // Hülle aus allen Punkten (nicht aus der ausgedünnten Anzeige), Lage wie „Echtes Gebäude laden“ mit Z oben
  const lage = platziereAnzeigePunkte(roh, { faktor: 1, oben: 'z' })
  if (!lage) return { ok: false, meldung: 'In der Scan-Datei wurden zu wenige Punkte gefunden.' }
  const rasterM = opt.rasterM ?? rasterFuerDichte(lage.px, lage.py, roh.length / 3)
  const netz = netzAusPunktwolke(lage.px, lage.py, lage.pz, { rasterM })
  if (!netz || netz.netz.dreiecke.length < 3) return { ok: false, meldung: 'Aus den Punkten ließ sich kein Gebäude erkennen (zu wenige Punkte über dem Boden oder nur Gelände).' }
  const dreiecke = netzZuDreiecke(netz.netz)
  const quader = quaderAusDreiecken(dreiecke)
  if (!quader) return { ok: false, meldung: 'Aus den Punkten ließ sich kein Gebäude erkennen.' }

  const { positionen, anzahl, farben: echteFarben, mitte: anzeigeMitte } = fuerAnzeige(roh, PUNKTE_MAX, roh.farben)
  const farben = echteFarben ?? new Uint8Array(positionen.length).fill(190)
  const aussehen: Aussehen = { art: 'punkte', name, positionen: zObenNachYOben(positionen), farben }
  const ausgeduennt = roh.length / 3 > anzahl
  const hinweis = `Scan gelesen: ${(roh.length / 3).toLocaleString('de-DE')} Punkte${ausgeduennt ? ' (Anzeige ausgedünnt)' : ''}, Gebäudehülle aus ${netz.zellen.toLocaleString('de-DE')} Rasterzellen (Raster ${rasterM.toLocaleString('de-DE')} m). Einheit (Meter) und Maße bitte prüfen, dann „Übernehmen“.${netz.hinweise.length ? ' ' + netz.hinweise.join(' ') : ''}`
  return { ok: true, dreiecke, quader, aussehen, punkte: roh.length / 3, hinweis, rohPunkte: roh, anzeigeMitte }
}
