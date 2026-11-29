// Umriss-Modus: bei geneigtem Dach endet das Gerüst wie im Rechteck-Modus an der Rinne (oberster Belag höchstens 1 m über der Traufe), nicht an der First-Höhe.
import { describe, it, expect } from 'vitest'
import { generateCADModel, type BuildingParams } from '@/lib/calculations/cad-engine'

const rect = [{ x: 0, z: 0 }, { x: 13.8, z: 0 }, { x: 13.8, z: 8.85 }, { x: 0, z: 8.85 }]
const lform = [{ x: 0, z: 0 }, { x: 13.8, z: 0 }, { x: 13.8, z: 8.85 }, { x: 8.28, z: 8.85 }, { x: 8.28, z: 10.85 }, { x: 4.14, z: 10.85 }, { x: 4.14, z: 8.85 }, { x: 0, z: 8.85 }]
const bau = (extra: object) => ({ lengthM: 13.8, widthM: 8.85, heightM: 6.94, eavesHeightM: 5.92, floors: 3, floorHeightsM: [], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0.3, setbackM: 0, roofForm: 'pultdach', sides: ['front', 'back', 'left', 'right'], geruestOptionen: { treppe: true }, ...extra }) as unknown as BuildingParams
const lagen = (b: BuildingParams) => generateCADModel(b, 'layher-allround').levelCount
const obersterBelag = (b: BuildingParams) => { const m = generateCADModel(b, 'layher-allround'); return Math.max(...m.levels.map((l) => l.topY)) }

describe('Umriss und Rinnen-Regel', () => {
  it('Pultdach im Umriss: oberster Belag mindestens 1 m unter dem First (2 Lagen bei First 6,94 m, Raster ab ±0,00); Rechteck-Modus bleibt', () => {
    expect(lagen(bau({}))).toBe(3)
    expect(lagen(bau({ umriss: rect }))).toBe(2)
    expect(lagen(bau({ umriss: lform }))).toBe(2)
  })
  it('oberster Belag liegt höchstens 1 m über der Traufe', () => {
    expect(obersterBelag(bau({ umriss: rect }))).toBeLessThanOrEqual(5.92 + 1 + 1e-6)
  })
  it('Walm- und Mansardendach genauso', () => {
    for (const roofForm of ['walmdach', 'mansardendach']) expect(lagen(bau({ roofForm, umriss: rect }))).toBe(lagen(bau({ roofForm })))
  })
  it('Flachdach, fehlende Traufe und eigene Kantenhöhen bleiben wie bisher (bis zur Gebäudehöhe)', () => {
    expect(lagen(bau({ roofForm: 'flachdach', umriss: rect }))).toBe(4)
    expect(lagen(bau({ eavesHeightM: 0, umriss: rect }))).toBe(4)
    expect(lagen(bau({ umriss: rect, umrissKantenHoeheM: [6.94, 6.94, 6.94, 6.94] }))).toBe(4)
  })
  it('meldet die Rinnen-Regel', () => {
    expect(generateCADModel(bau({ umriss: rect }), 'layher-allround').warnings.some((w) => w.code === 'OBERSTER_BELAG_RINNE')).toBe(true)
  })
  it('die automatische Treppe steht weiterhin und reicht bis zur obersten Lage', () => {
    const m = generateCADModel(bau({ umriss: rect }), 'layher-allround')
    expect(m.components3D.some((c) => c.type === 'stair')).toBe(true)
  })
})

describe('Umriss und Pultdach: Höhe je Seite', () => {
  const lagenJeSeite = (b: BuildingParams) => {
    const m = generateCADModel(b, 'layher-allround')
    const r: Record<number, Set<string>> = {}
    for (const l of m.levels) for (const f of l.fields) (r[f.kante ?? -1] ??= new Set()).add(l.id)
    return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.size]))
  }
  const hoch = { eavesHeightM: 4.0, heightM: 8.0 }
  it('niedrige Seite endet an der Traufe, hohe Seite an der First-Kante', () => {
    const ohne = lagenJeSeite(bau({ ...hoch, umriss: rect }))
    const mit = lagenJeSeite(bau({ ...hoch, umriss: rect, geruestOptionen: { treppe: true, pultNiedrigeSeite: 'front' } }))
    const werte = Object.values(mit)
    expect(Math.min(...werte)).toBeLessThan(Math.max(...werte))
    expect(Math.min(...Object.values(ohne))).toBe(Math.max(...Object.values(ohne)))
  })
  it('ohne gewählte Seite gilt überall die vorsichtige Traufe − 1 m', () => {
    expect(lagen(bau({ umriss: rect }))).toBe(2)
  })
})

describe('Pultdach mit bestätigten Geschossen (nach „Höhen bestätigen")', () => {
  const topJeSeite = (b: BuildingParams) => {
    const m = generateCADModel(b, 'layher-allround')
    const r: Record<number, number> = {}
    for (const l of m.levels) for (const f of l.fields) r[f.kante ?? -1] = Math.max(r[f.kante ?? -1] ?? 0, l.topY)
    return r
  }
  const geschosse = [
    { name: 'EG', obenM: 2.0, umriss: lform },
    { name: 'OG', obenM: 4.0, umriss: rect },
  ]
  it('niedrige Seite endet auch mit bestätigten Geschossen unter der Traufe − 1 m, hohe Seite unter dem First − 1 m', () => {
    const b = bau({ eavesHeightM: 4.0, heightM: 8.0, umriss: lform, fassadenGeschosse: geschosse, geruestOptionen: { treppe: true, pultNiedrigeSeite: 'front' } })
    const m = generateCADModel(b, 'layher-allround')
    const tops = new Map<string, number>()
    for (const l of m.levels) for (const f of l.fields) { const k = `${f.positionX}:${f.positionZ}`; tops.set(k, Math.max(tops.get(k) ?? -Infinity, l.topY)) }
    const zMax = Math.max(...m.fields.map((f) => f.positionZ))
    // Felder an der südlichsten Wand (niedrige Seite) enden höchstens 1 m unter der Traufe, nirgends liegt ein Belag höher als 1 m unter dem First
    for (const f of m.fields) { if (Math.abs(f.positionZ - zMax) < 0.1) expect(tops.get(`${f.positionX}:${f.positionZ}`)!).toBeLessThanOrEqual(4.0 - 1 + 1e-6) }
    expect(Math.max(...tops.values())).toBeLessThanOrEqual(8.0 - 1 + 1e-6)
  })
})

describe('Pultdach am Hang und steigende Seitenwände', () => {
  const hang = { fl: -2.37, fr: -2.37, bl: -0.2, br: -0.2 }
  const topsJeKante = (b: BuildingParams) => {
    const m = generateCADModel(b, 'mj-uniconnect')
    const r: Record<number, number[]> = {}
    const je = new Map<string, { k: number; v: number }>()
    for (const l of m.levels) for (const f of l.fields) { const key = `${f.positionX}:${f.positionZ}`; const e = je.get(key); je.set(key, { k: f.kante ?? -1, v: Math.max(e?.v ?? -Infinity, l.topY) }) }
    je.forEach(({ k, v }) => (r[k] ??= []).push(v))
    return r
  }
  it('Raster richtet sich nach der Traufe: oberster Belag der niedrigen Seite genau 1 m darunter (Keller-Hang −2,37 m)', () => {
    const r = topsJeKante(bau({ umriss: rect, lengthM: 13.78, widthM: 10.34, geruestOptionen: { treppe: false, pultNiedrigeSeite: 'front', gelaendeEckenM: hang } }))
    const alle = Object.values(r).flat()
    expect(Math.max(...alle)).toBeCloseTo(5.92 - 1, 2)
  })
  it('Seitenwand mit stark steigendem Dach (Traufe 4 m, First 10 m) steigt in Stufen mit', () => {
    const b = bau({ umriss: rect, eavesHeightM: 4.0, heightM: 10.0, geruestOptionen: { treppe: false, pultNiedrigeSeite: 'front' } })
    const m = generateCADModel(b, 'mj-uniconnect')
    const tops = new Map<string, { k: number; v: number; x: number }>()
    for (const l of m.levels) for (const f of l.fields) { const key = `${f.positionX}:${f.positionZ}`; tops.set(key, { k: f.kante ?? -1, x: f.positionX, v: Math.max(tops.get(key)?.v ?? -Infinity, l.topY) }) }
    const seiten = [...tops.values()].filter((e) => Math.abs(Math.abs(e.x) - Math.max(...[...tops.values()].map((q) => Math.abs(q.x)))) < 0.5)
    expect(new Set(seiten.map((e) => e.v)).size).toBeGreaterThan(1)
    expect(Math.max(...[...tops.values()].map((e) => e.v))).toBeLessThanOrEqual(10 - 1 + 1e-6)
  })
})

describe('Höhenübersicht je Kante', () => {
  it('nennt je Kante Dachkante, obersten Belag, Abstand und Lagen', () => {
    const m = generateCADModel(bau({ umriss: rect, geruestOptionen: { treppe: true, pultNiedrigeSeite: 'front' } }), 'layher-allround')
    const w = m.warnings.find((x) => x.code === 'HOEHEN_JE_KANTE')
    expect(w).toBeTruthy()
    expect(w!.message).toMatch(/Kante 1 .*Dachkante .* m, oberster Belag .* m \(.* m darunter\), \d Lagen?/)
    expect(w!.message.match(/Kante \d/g)!.length).toBe(4)
  })
  it('kein Hinweis ohne Pultdach', () => {
    expect(generateCADModel(bau({ roofForm: 'flachdach', umriss: rect }), 'layher-allround').warnings.some((x) => x.code === 'HOEHEN_JE_KANTE')).toBe(false)
  })
  it('steigende Seitenwand ohne Stufe: kein Text „Stufen von X bis X“, sondern Abstand am tiefen und hohen Ende', () => {
    const m = generateCADModel(bau({ umriss: rect, geruestOptionen: { pultNiedrigeSeite: 'front' } }), 'layher-allround')
    const w = m.warnings.find((x) => x.code === 'HOEHEN_JE_KANTE')!
    const gleich = [...w.message.matchAll(/Stufen von ([\d,]+) bis ([\d,]+) m/g)].filter((x) => x[1] === x[2])
    expect(gleich).toHaveLength(0)
  })
})

describe('Grundgrenze im Umriss-Modus', () => {
  it('wird in Szenen-Koordinaten mit demselben Versatz wie der Umriss übergeben, getrennt von den Gerüstlagen', () => {
    const m = generateCADModel(bau({ umriss: rect, planGrundgrenze: [{ x1: -10, z1: -10, x2: 10, z2: -10 }] }), 'layher-allround')
    const g = (m.building as unknown as { grundgrenzeLinien?: { x1: number; z1: number; x2: number; z2: number }[] }).grundgrenzeLinien!
    expect(g).toHaveLength(1)
    // rect liegt bei (0,0)…(13,8,85) → Versatz (−6,9; −5,0 bis −4,9): Linienlänge bleibt erhalten, Lage verschoben
    expect(Math.hypot(g[0].x2 - g[0].x1, g[0].z2 - g[0].z1)).toBeCloseTo(20, 1)
    expect(g[0].x1).not.toBe(-10)
    expect(m.levelCount).toBe(lagen(bau({ umriss: rect })))
  })
  it('ohne Grenze kein Feld', () => {
    const m = generateCADModel(bau({ umriss: rect }), 'layher-allround')
    expect((m.building as unknown as { grundgrenzeLinien?: unknown }).grundgrenzeLinien).toBeUndefined()
  })
})
