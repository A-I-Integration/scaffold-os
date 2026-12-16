import { describe, it, expect } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { dateienAusZipBytes, istNuetzlicherEintrag, istZip } from '@/lib/cad/modell-zip'
import { texturZielgroesse } from '@/lib/cad/textur-verkleinern'
import { aussehenAusDatei, GLB_MAX_BYTES } from '@/lib/cad/modell-aussehen'

const glbKopf = (n: number) => { const b = new ArrayBuffer(n); const v = new DataView(b); v.setUint32(0, 0x46546c67, true); return b }

describe('ZIP mit Drohnenmodell', () => {
  it('liest die GLB, ignoriert Mac-Ballast und Unwichtiges', () => {
    const z = zipSync({ 'Modell/haus.glb': new Uint8Array([1, 2, 3]), '__MACOSX/Modell/._haus.glb': new Uint8Array([9]), 'Modell/._x.jpg': new Uint8Array([9]), 'Modell/info.txt': strToU8('x'), 'Modell/tex.jpg': new Uint8Array([4]) })
    const l = dateienAusZipBytes(z)
    expect(l.map((d) => d.name)).toEqual(['haus.glb', 'tex.jpg'])
    expect(Array.from(l[0].daten)).toEqual([1, 2, 3])
  })
  it('Modelle stehen vor Bildern', () => {
    const l = dateienAusZipBytes(zipSync({ 'a.jpg': new Uint8Array([1]), 'b.mtl': new Uint8Array([1]), 'c.obj': new Uint8Array([1]), 'd.glb': new Uint8Array([1]) }))
    expect(l.map((d) => d.name)).toEqual(['d.glb', 'b.mtl', 'c.obj', 'a.jpg'])
  })
  it('klare Meldungen bei leerer, kaputter und zu großer ZIP', () => {
    expect(() => dateienAusZipBytes(zipSync({ 'info.txt': strToU8('x') }))).toThrow(/kein Modell/)
    expect(() => dateienAusZipBytes(new Uint8Array([1, 2, 3, 4]))).toThrow(/nicht entpackt/)
  })
  it('Erkennung', () => {
    expect(istZip('14.10.2026.ZIP')).toBe(true); expect(istZip('a.glb')).toBe(false)
    expect(istNuetzlicherEintrag('x/')).toBe(false); expect(istNuetzlicherEintrag('Rhaunelbachtalbrücke .glb')).toBe(true)
  })
})

describe('Texturen und Größenlimit', () => {
  it('8192 → 4096, Seitenverhältnis bleibt, kleine bleiben', () => {
    expect(texturZielgroesse(8192, 8192)).toEqual({ breite: 4096, hoehe: 4096 })
    expect(texturZielgroesse(8192, 4096)).toEqual({ breite: 4096, hoehe: 2048 })
    expect(texturZielgroesse(4096, 4096)).toBeNull()
    expect(texturZielgroesse(0, 10)).toBeNull()
  })
  it('GLB bis 400 MB, andere Formate weiter 120 MB', () => {
    expect(GLB_MAX_BYTES).toBe(400 * 1024 * 1024)
    expect(aussehenAusDatei(glbKopf(164 * 1024 * 1024), 'Mariensaeule.glb').ok).toBe(true)
    const zuGross = aussehenAusDatei(glbKopf(GLB_MAX_BYTES + 1024), 'x.glb')
    expect(zuGross.ok).toBe(false)
    const ply = new ArrayBuffer(121 * 1024 * 1024); new Uint8Array(ply).set([0x70, 0x6c, 0x79])
    expect(aussehenAusDatei(ply, 'x.ply').ok).toBe(false)
  })
})
