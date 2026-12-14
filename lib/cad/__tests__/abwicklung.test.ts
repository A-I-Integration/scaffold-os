import { describe, it, expect } from 'vitest'
import { abwicklungAusPunkten, summiereAbwicklung, einheitDerPunkte } from '@/lib/cad/abwicklung'

// Deterministischer Zufall
function rng(seed: number) { let t = seed; return () => { t = (t + 0x6D2B79F5) | 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296 } }

/** Haus L × B (m), Traufe T, First F über Traufe (Giebel an den kurzen Seiten), um `grad` gedreht, Gelände mit Gefälle, Bewuchs daneben. */
function haus(L: number, B: number, T: number, F: number, grad: number, faktor = 1): Float64Array {
  const r = rng(7), out: number[] = []
  const a = (grad * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  const gel = (x: number, y: number) => 0.05 * x + 0.03 * y // Gelände
  const put = (u: number, v: number, h: number) => {
    const x = 30 + u * c - v * s, y = 20 + u * s + v * c
    out.push(x * faktor, y * faktor, (gel(x, y) + h) * faktor)
  }
  // Gelände ringsum, nicht unter dem Haus (dort nicht gescannt)
  for (let i = 0; i < 60000; i++) {
    const u = (r() - 0.5) * 60, v = (r() - 0.5) * 50
    if (Math.abs(u) < L / 2 + 0.2 && Math.abs(v) < B / 2 + 0.2) continue
    put(u, v, 0)
  }
  // Wände (Außenseite) – lange Seiten bis Traufe, kurze Seiten mit Giebel
  for (let i = 0; i < 200000; i++) {
    const h = r() * T
    put(-L / 2 + r() * L, -B / 2, h); put(-L / 2 + r() * L, B / 2, h)
  }
  for (let i = 0; i < 150000; i++) {
    const v = -B / 2 + r() * B
    const hMax = T + F * (1 - Math.abs(v) / (B / 2))
    const h = r() * hMax
    put(-L / 2, v, h); put(L / 2, v, h)
  }
  // Dach
  for (let i = 0; i < 40000; i++) {
    const u = -L / 2 + r() * L, v = -B / 2 + r() * B
    put(u, v, T + F * (1 - Math.abs(v) / (B / 2)))
  }
  // Baum daneben (kein gerader Wandzug)
  for (let i = 0; i < 8000; i++) put(24 + (r() - 0.5) * 4, (r() - 0.5) * 4, r() * 7)
  return Float64Array.from(out)
}

describe('Abwicklung aus der Punktwolke', () => {
  it('findet die vier Wände eines gedrehten Hauses mit Länge und Höhe', () => {
    const r = abwicklungAusPunkten(haus(20, 10, 6, 3, 12))
    expect('fehler' in r).toBe(false)
    if ('fehler' in r) return
    const haupt = r.seiten.filter((s) => s.hauptbau)
    expect(haupt.length).toBe(4)
    const lang = haupt.filter((s) => s.laengeM > 15), kurz = haupt.filter((s) => s.laengeM <= 15)
    expect(lang.length).toBe(2); expect(kurz.length).toBe(2)
    for (const s of lang) { expect(s.laengeM).toBeGreaterThan(19.5); expect(s.laengeM).toBeLessThan(20.6); expect(s.hoeheMaxM).toBeGreaterThan(5.6); expect(s.hoeheMaxM).toBeLessThan(6.4) }
    for (const s of kurz) { expect(s.laengeM).toBeGreaterThan(9.5); expect(s.laengeM).toBeLessThan(10.6); expect(s.hoeheMaxM).toBeGreaterThan(8.4); expect(s.hoeheMaxM).toBeLessThan(9.4) }
    expect(r.summeLaengeM).toBeGreaterThan(59); expect(r.summeLaengeM).toBeLessThan(62)
    expect(r.hoeheMaxM).toBeGreaterThan(8.4)
    // Fläche: 2 × 20 × 6 + 2 × (10 × 6 + 10 × 3 / 2) = 240 + 150 = 390
    expect(r.summeFlaecheM2).toBeGreaterThan(370); expect(r.summeFlaecheM2).toBeLessThan(410)
    expect(r.einheit).toBe('m')
  })

  it('erkennt Zentimeter und rechnet in Meter um', () => {
    const p = haus(20, 10, 6, 3, 5, 100)
    expect(einheitDerPunkte(p).einheit).toBe('cm')
    const r = abwicklungAusPunkten(p)
    expect('fehler' in r).toBe(false)
    if ('fehler' in r) return
    expect(r.einheit).toBe('cm')
    expect(r.summeLaengeM).toBeGreaterThan(59); expect(r.summeLaengeM).toBeLessThan(62)
  })

  it('ohne Gebäude: klare Meldung statt Zahlen', () => {
    const r = rng(3), a: number[] = []
    for (let i = 0; i < 20000; i++) a.push(r() * 40, r() * 40, r() * 0.3)
    const e = abwicklungAusPunkten(Float64Array.from(a))
    expect('fehler' in e).toBe(true)
  })

  it('Summe nur über gewählte Wände', () => {
    const r = abwicklungAusPunkten(haus(20, 10, 6, 3, 0))
    if ('fehler' in r) throw new Error(r.fehler)
    const alle = summiereAbwicklung(r.seiten, new Set(r.seiten.map((s) => s.nr)))
    const eine = summiereAbwicklung(r.seiten, new Set([r.seiten[0].nr]))
    expect(eine.anzahl).toBe(1)
    expect(alle.laengeM).toBeGreaterThanOrEqual(eine.laengeM)
  })
})
