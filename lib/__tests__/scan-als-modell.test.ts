import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { modellAusScan, netzZuDreiecke, quaderAusDreiecken, rasterFuerDichte, zObenNachYOben } from '../cad/scan-als-modell'
import { masseAusQuader } from '../cad/modell-import'
import { punkteAusScanDaten, sorge64BitLeser } from '../cad/punktwolke-lesen'

const lies = (n: string) => { const b = readFileSync(join(__dirname, '../../workers/punktwolke/testdaten', n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }

describe('Scan-Datei direkt im CAD als 3D-Gebäudemodell', () => {
  it('E57-Haus (Referenzdatei): Hülle mit Maßen ≈ 12 × 9 m, Höhe ≈ 8,5 m, Y oben, Punktwolke zur Anzeige', () => {
    const r = modellAusScan(lies('klein-haus.e57'), 'klein-haus.e57')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const m = masseAusQuader(r.quader, 'm', 'y')
    expect(m.lengthM).toBeGreaterThan(11); expect(m.lengthM).toBeLessThan(13.5)
    expect(m.widthM).toBeGreaterThan(8); expect(m.widthM).toBeLessThan(10.5)
    expect(m.heightM).toBeGreaterThan(7.5); expect(m.heightM).toBeLessThan(9.5)
    expect(r.dreiecke.length % 9).toBe(0)
    expect(r.aussehen.art).toBe('punkte')
    if (r.aussehen.art === 'punkte') expect(r.aussehen.positionen.length).toBeGreaterThan(0)
    expect(r.punkte).toBe(9100)
    expect(r.hinweis).toContain('Übernehmen')
  })
  it('XYZ-Quader 10 × 6 × 4 m mit Boden: Maße stimmen auf 0,5 m, Anzeige ist nach Y oben gedreht', () => {
    const zeilen: string[] = []
    for (let x = 0; x <= 10; x += 0.25) for (let y = 0; y <= 6; y += 0.25) { zeilen.push(`${x} ${y} 4`); zeilen.push(`${x - 3} ${y - 3} 0`) }
    for (let x = 0; x <= 10; x += 0.25) for (let z = 0; z <= 4; z += 0.25) { zeilen.push(`${x} 0 ${z}`); zeilen.push(`${x} 6 ${z}`) }
    const daten = new TextEncoder().encode(zeilen.join('\n')).buffer
    const r = modellAusScan(daten, 'haus.xyz')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const m = masseAusQuader(r.quader, 'm', 'y')
    expect(Math.abs(m.lengthM - 10)).toBeLessThan(0.6)
    expect(Math.abs(m.widthM - 6)).toBeLessThan(0.6)
    expect(Math.abs(m.heightM - 4)).toBeLessThan(0.6)
    // Punkt (x=1, y=2, z=3) → (1, 3, −2)
    expect(Array.from(zObenNachYOben(new Float32Array([1, 2, 3])))).toEqual([1, 3, -2])
  })
  it('LAZ, zu große und leere Dateien werden mit klarer Meldung abgelehnt', () => {
    expect(modellAusScan(new ArrayBuffer(10), 'x.laz')).toMatchObject({ ok: false, meldung: expect.stringContaining('LAZ') })
    expect(modellAusScan(new ArrayBuffer(121 * 1024 * 1024), 'x.e57')).toMatchObject({ ok: false, meldung: expect.stringContaining('120 MB') })
    expect(modellAusScan(new TextEncoder().encode('1 2 3\n4 5 6').buffer, 'x.xyz').ok).toBe(false)
  })
  it('Hilfsfunktionen: Netz → flache Dreiecke, Quader aus Dreiecken', () => {
    const d = netzZuDreiecke({ punkte: [0, 0, 0, 2, 0, 0, 0, 3, 0], dreiecke: [0, 1, 2] })
    expect(Array.from(d)).toEqual([0, 0, 0, 2, 0, 0, 0, 3, 0])
    expect(quaderAusDreiecken(d)).toEqual({ groesse: { x: 2, y: 3, z: 0 }, punkte: 3 })
    expect(quaderAusDreiecken(new Float32Array(3))).toBeNull()
  })
  it('Rasterweite nach Dichte: dichte Wolke 0,3 m, dünne Wolke gröber, nie über 1 m', () => {
    const px = new Float64Array([0, 10, 0, 10]), py = new Float64Array([0, 0, 10, 10]) // 100 m²
    expect(rasterFuerDichte(px, py, 1_000_000)).toBe(0.3)
    expect(rasterFuerDichte(px, py, 1600)).toBe(0.5)   // Abstand 0,25 → 0,5
    expect(rasterFuerDichte(px, py, 10)).toBe(1)
    expect(rasterFuerDichte(px, py, 0)).toBe(0.3)
  })

  it('Browser-Buffer ohne readBigUInt64LE (Fehler „is not a function“): E57 wird trotzdem gelesen', () => {
    const proto = Buffer.prototype as unknown as Record<string, unknown>
    const [a, b] = [proto.readBigUInt64LE, proto.readBigInt64LE]
    try {
      delete proto.readBigUInt64LE; delete proto.readBigInt64LE
      expect(typeof proto.readBigUInt64LE).toBe('undefined')
      const p = punkteAusScanDaten(lies('klein-haus.e57'), 'klein-haus.e57')
      expect(p.length / 3).toBe(9100)
      expect(typeof proto.readBigUInt64LE).toBe('function')
    } finally { proto.readBigUInt64LE = a; proto.readBigInt64LE = b }
  })
  it('nachgerüstete 64-Bit-Leser rechnen wie Node (klein, groß, negativ) und lassen vorhandene Methoden in Ruhe', () => {
    class Alt extends Uint8Array { readUInt32LE(o: number) { return new DataView(this.buffer, this.byteOffset).getUint32(o, true) } }
    sorge64BitLeser(Alt)
    const roh = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 255, 255, 255, 255, 255, 255, 255, 255])
    const alt = Alt.from(roh) as unknown as { readBigUInt64LE: (o: number) => bigint; readBigInt64LE: (o: number) => bigint }
    expect(alt.readBigUInt64LE(0)).toBe(roh.readBigUInt64LE(0))
    expect(alt.readBigUInt64LE(8)).toBe(roh.readBigUInt64LE(8))
    expect(alt.readBigInt64LE(8)).toBe(roh.readBigInt64LE(8))
    const vorher = Buffer.prototype.readBigUInt64LE
    sorge64BitLeser(Buffer)
    expect(Buffer.prototype.readBigUInt64LE).toBe(vorher)
    expect(() => sorge64BitLeser(undefined)).not.toThrow()
  })
})
