import { describe, it, expect } from 'vitest'
import { abwicklungAusPunkten, haupthausAus, type AbwicklungErgebnis } from '@/lib/cad/abwicklung'
import { platziereHaus } from '@/lib/cad/haus-platzierung'
import { fuerAnzeige } from '@/lib/cad/punktwolke-lesen'
import { zObenNachYOben } from '@/lib/cad/scan-als-modell'

function rng(seed: number) { let t = seed; return () => { t = (t + 0x6D2B79F5) | 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296 } }
/** Haus L × B, Traufe T, First F, um `grad` gedreht an (30|20), Gelände mit Gefälle, Bewuchs. Rohdaten wie aus dem Scanner (Z oben). */
function haus(L: number, B: number, T: number, F: number, grad: number): Float64Array {
  const r = rng(11), out: number[] = []
  const a = (grad * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  const put = (u: number, v: number, h: number) => { const x = 30 + u * c - v * s, y = 20 + u * s + v * c; out.push(x, y, 0.05 * x + 0.03 * y + h) }
  for (let i = 0; i < 60000; i++) { const u = (r() - 0.5) * 60, v = (r() - 0.5) * 50; if (Math.abs(u) < L / 2 + 0.2 && Math.abs(v) < B / 2 + 0.2) continue; put(u, v, 0) }
  for (let i = 0; i < 200000; i++) { const h = r() * T; put(-L / 2 + r() * L, -B / 2, h); put(-L / 2 + r() * L, B / 2, h) }
  for (let i = 0; i < 150000; i++) { const v = -B / 2 + r() * B; const h = r() * (T + F * (1 - Math.abs(v) / (B / 2))); put(-L / 2, v, h); put(L / 2, v, h) }
  for (let i = 0; i < 40000; i++) { const u = -L / 2 + r() * L, v = -B / 2 + r() * B; put(u, v, T + F * (1 - Math.abs(v) / (B / 2))) }
  return Float64Array.from(out)
}

describe('Haus im Gerüst platzieren', () => {
  const roh = haus(20, 10, 6, 3, 12)
  const e = abwicklungAusPunkten(roh) as AbwicklungErgebnis

  it('Hauptgebäude: Maße, Traufe, First, Satteldach', () => {
    const h = haupthausAus(e)!
    expect(h).not.toBeNull()
    expect(h.laengeM).toBeGreaterThan(19.5); expect(h.laengeM).toBeLessThan(20.6)
    expect(h.breiteM).toBeGreaterThan(9.5); expect(h.breiteM).toBeLessThan(10.6)
    // über dem tiefsten Wandfuß gemessen: Gelände steigt im Test um ca. 1 m am Haus an
    expect(h.traufeM).toBeGreaterThan(5.8); expect(h.traufeM).toBeLessThan(7.2)
    expect(h.firstM).toBeGreaterThan(8.8); expect(h.firstM).toBeLessThan(10.6)
    expect(h.dachform).toBe('satteldach')
  })

  it('nach Drehung und Versatz liegt das Haus im Gerüstrechteck (x −L/2…L/2, z −0,5−B…−0,5, Boden y = 0)', () => {
    const h = haupthausAus(e)!
    const anz = fuerAnzeige(roh, 400000)
    const farben = new Uint8Array(anz.positionen.length).fill(200)
    const pos = zObenNachYOben(anz.positionen)
    const pl = platziereHaus(pos, farben, anz.mitte, 1, h)
    expect(pl.entfernt).toBeGreaterThan(0)
    // Anzeige nachrechnen: Box-Mitte → Ursprung, Drehung um Y, Versatz, tiefster Punkt auf y = 0
    let mnX = Infinity, mxX = -Infinity, mnZ = Infinity, mxZ = -Infinity, mnY = Infinity
    for (let i = 0; i < pl.positionen.length; i += 3) { mnX = Math.min(mnX, pl.positionen[i]); mxX = Math.max(mxX, pl.positionen[i]); mnY = Math.min(mnY, pl.positionen[i + 1]); mnZ = Math.min(mnZ, pl.positionen[i + 2]); mxZ = Math.max(mxZ, pl.positionen[i + 2]) }
    const cx = (mnX + mxX) / 2, cz = (mnZ + mxZ) / 2
    const th = (pl.versatz.grad * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th)
    const modell = (i: number) => { const x = pl.positionen[i] - cx, z = pl.positionen[i + 2] - cz; return { x: x * c + z * s + pl.versatz.x, y: pl.positionen[i + 1] - mnY, z: -x * s + z * c + pl.versatz.z } }
    // Wandpunkte: im Modell nahe der Rechteckkante (Außenwand) → x in ±L/2 bzw. z in {−0,5−B, −0,5}
    let nahe = 0, gesamt = 0
    for (let i = 0; i < pl.positionen.length; i += 3) {
      const p = modell(i)
      if (p.y < 1 || p.y > 5) continue // Wandhöhe
      if (Math.abs(p.x) > 12 || p.z < -12 || p.z > 2) continue // nur Umgebung des Hauses
      gesamt++
      const aufKante = (Math.abs(Math.abs(p.x) - 10) < 0.4 && p.z > -10.9 && p.z < 0.4) || ((Math.abs(p.z + 0.5) < 0.4 || Math.abs(p.z + 10.5) < 0.4) && Math.abs(p.x) < 10.4)
      if (aufKante) nahe++
    }
    expect(nahe / gesamt).toBeGreaterThan(0.6)
  })
})
