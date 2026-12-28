import { describe, it, expect } from 'vitest'
import { writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateCADModel, type BuildingParams, type Projection2D, type CADModel } from '@/lib/calculations/cad-engine'
import { generateDetailFusspunkt, generateDetailAnker, kritischerFusspunkt, wandabstandDesFeldes, SPINDEL_AUSZUG_MAX_M } from '../plan-details'

const umriss = [{ x: 0, z: 0 }, { x: 13.78, z: 0 }, { x: 13.78, z: 8.68 }, { x: 9.42, z: 8.68 }, { x: 9.42, z: 10.18 }, { x: 3.11, z: 10.18 }, { x: 3.11, z: 8.84 }, { x: 0, z: 8.84 }]
const basis: BuildingParams = {
  lengthM: 13.78, widthM: 10.34, heightM: 6.94, eavesHeightM: 6.94, roofHeightM: 0, roofForm: 'flachdach',
  floors: 2, floorHeightsM: [3.5, 3.44], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0, setbackM: 0,
  sides: ['front', 'back', 'left', 'right'], umriss,
}
const texte = (p: Projection2D) => p.elements.filter((e) => e.type === 'text').map((e) => e.text ?? '')
const mass = (p: Projection2D, id: string) => p.dimensions.find((d) => d.id === id)

/** einfache SVG-Ausgabe zum Ansehen (nur wenn PLAN_DETAIL_SVG gesetzt ist) */
function svg(p: Projection2D, datei: string) {
  if (!process.env.PLAN_DETAIL_SVG) return
  const s = 110, vb = p.viewBox
  const el = p.elements.map((e) => e.type === 'rect' ? `<rect x="${e.x * s}" y="${e.y * s}" width="${(e.width || 0) * s}" height="${(e.height || 0) * s}" fill="${e.fill || 'none'}" stroke="${e.stroke || '#000'}" stroke-width="${e.strokeWidth || 1}"/>`
    : e.type === 'line' ? `<line x1="${e.x * s}" y1="${e.y * s}" x2="${(e.x2 || 0) * s}" y2="${(e.y2 || 0) * s}" stroke="${e.stroke}" stroke-width="${e.strokeWidth || 1}"/>`
    : e.type === 'circle' ? `<circle cx="${e.x * s}" cy="${e.y * s}" r="${(e.r || 0) * s}" fill="${e.fill || 'none'}" stroke="${e.stroke}" stroke-width="${e.strokeWidth || 1}"/>`
    : e.type === 'path' ? `<path d="${e.d}" transform="scale(${s})" vector-effect="non-scaling-stroke" fill="${e.fill || 'none'}" stroke="${e.stroke}" stroke-width="${e.strokeWidth || 1}"/>`
    : `<text x="${e.x * s}" y="${e.y * s}" font-size="14" font-family="sans-serif" fill="${e.fill}" text-anchor="${e.anker ?? 'middle'}">${(e.text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`).join('')
  const dm = p.dimensions.map((d) => { const ox = (d.offsetX || 0) * s, oy = (d.offsetY || 0) * s; return `<line x1="${d.fromX * s + ox}" y1="${d.fromY * s + oy}" x2="${d.toX * s + ox}" y2="${d.toY * s + oy}" stroke="#f59e0b" stroke-width="2"/><text x="${(d.fromX + d.toX) / 2 * s + ox}" y="${(d.fromY + d.toY) / 2 * s + oy - 8}" font-size="11" font-family="sans-serif" fill="#ea580c" text-anchor="middle">${d.value}</text>` }).join('')
  writeFileSync(datei, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.minX * s} ${vb.minY * s} ${vb.width * s} ${vb.height * s}" width="${vb.width * s}" height="${vb.height * s}"><rect x="${vb.minX * s}" y="${vb.minY * s}" width="100%" height="100%" fill="#fff"/>${el}${dm}</svg>`)
}

describe('Detailzeichnungen', () => {
  const m = generateCADModel(basis, 'layher-allround')
  const mitFuss: CADModel = { ...m, fields: m.fields.map((f, i) => ({ ...f, fuss: { stielM: i === 3 ? 1 : 0.5, spindelM: i === 3 ? 0.35 : 0.2, spindel80: false, ...(i === 3 ? { vonAussen: { stielM: 1.5, spindelM: 0.3, spindel80: false } } : {}) } })) }

  it('Wandabstand wird aus der Geometrie gemessen', () => {
    const a = wandabstandDesFeldes(m, m.fields[0])
    expect(a).not.toBeNull()
    expect(a!).toBeGreaterThan(0.04)
    expect(a!).toBeLessThan(0.61)
    expect(wandabstandDesFeldes(m, { positionX: 50, positionZ: 50 })).toBeNull() // weit weg: nicht ermittelbar statt geraten
  })

  it('Fußpunkt: gewählt wird der Fuß mit dem größten Ausgleich', () => {
    const k = kritischerFusspunkt(mitFuss)!
    expect(k.feld.id).toBe(mitFuss.fields[3].id)
    expect(k.tiefeM).toBeCloseTo(1.8, 6) // außen: 1,5 + 0,3
    expect(k.innen).toEqual(expect.objectContaining({ stielM: 1, spindelM: 0.35 }))
    expect(k.aussen).toEqual(expect.objectContaining({ stielM: 1.5, spindelM: 0.3 }))
  })

  it('Fußpunkt: Maße für Spindelauszug und Ausgleichsstiel entsprechen dem Modell; Fuß reicht bis zum Gelände', () => {
    const p = generateDetailFusspunkt(mitFuss)
    svg(p, '/tmp/detail-fuss.svg')
    expect(mass(p, 'dim-innen-spindel')!.value).toBe('0,35 m')
    expect(mass(p, 'dim-innen-stiel')!.value).toBe('1,00 m')
    expect(mass(p, 'dim-aussen-spindel')!.value).toBe('0,30 m')
    expect(mass(p, 'dim-aussen-stiel')!.value).toBe('1,50 m')
    expect(mass(p, 'dim-wandabstand')).toBeDefined()
    // Fußplatte innen liegt auf dem Gelände 1,35 m unter Unterkante Rahmen (y nach unten positiv)
    const platte = p.elements.find((e) => e.id === 'detail-fuss-innen-platte')!
    expect(platte.y + (platte.height || 0)).toBeCloseTo(1.35, 6)
    const stiel = p.elements.find((e) => e.id === 'detail-fuss-innen-stiel')!
    expect(stiel.y).toBeCloseTo(0, 6) // Stiel endet an Unterkante Rahmen
    expect(stiel.height).toBeCloseTo(1, 6)
    expect(texte(p).some((t) => t.includes('Kante') || t.includes('Seite'))).toBe(true)
  })

  it('Fußpunkt mit Zusatzrahmen: Rahmen, Stiel und Spindel ergeben zusammen die Lücke; Maß und Text nennen den Zusatzrahmen', () => {
    const zr: CADModel = { ...m, fields: m.fields.map((f, i) => ({ ...f, fuss: i === 2
      ? { stielM: 0.5, spindelM: 0.38, spindel80: false, rahmenM: 2, von: { stielM: 0.5, spindelM: 0.38, spindel80: false, rahmenM: 2 }, vonAussen: { stielM: 1, spindelM: 0, spindel80: false, rahmenM: 2 } }
      : { stielM: 0.5, spindelM: 0.2, spindel80: false } })) }
    const p = generateDetailFusspunkt(zr)
    svg(p, '/tmp/detail-fuss-zr.svg')
    expect(mass(p, 'dim-innen-rahmen')!.value).toBe('2,00 m')
    expect(mass(p, 'dim-innen-stiel')!.value).toBe('0,50 m')
    expect(mass(p, 'dim-innen-spindel')!.value).toBe('0,38 m')
    const platte = p.elements.find((e) => e.id === 'detail-fuss-innen-platte')!
    expect(platte.y + (platte.height || 0)).toBeCloseTo(2.88, 6)
    const rahmen = p.elements.find((e) => e.id === 'detail-fuss-innen-zusatzrahmen')!
    expect(rahmen.y).toBeCloseTo(0, 6) // beginnt an der Unterkante der untersten Lage
    expect(rahmen.height).toBeCloseTo(2, 6)
    expect(texte(p).some((t) => t.includes('Zusatzrahmen 2,00 m') && t.includes('Einzelnachweis'))).toBe(true)
    expect(texte(p).some((t) => t.includes('überschreitet'))).toBe(false)
  })

  it('Fußpunkt: Auszug über dem zulässigen Wert wird rot gemeldet', () => {
    const zuWeit: CADModel = { ...m, fields: m.fields.map((f) => ({ ...f, fuss: { stielM: 0, spindelM: SPINDEL_AUSZUG_MAX_M.s60 + 0.1, spindel80: false } })) }
    const p = generateDetailFusspunkt(zuWeit)
    const warn = p.elements.filter((e) => e.type === 'text' && e.fill === '#b91c1c')
    expect(warn.length).toBeGreaterThanOrEqual(1)
    expect(warn.some((e) => (e.text ?? '').includes('überschreitet'))).toBe(true)
    expect(generateDetailFusspunkt(mitFuss).elements.some((e) => (e.text ?? '').includes('überschreitet'))).toBe(false)
  })

  it('Fußpunkt ohne Ausgleich: keine erfundenen Maße, Hinweis im Text', () => {
    const ohne: CADModel = { ...m, fields: m.fields.map((f) => ({ ...f, fuss: undefined })) }
    const p = generateDetailFusspunkt(ohne)
    expect(p.dimensions.some((d) => d.id.includes('spindel') || d.id.includes('stiel'))).toBe(false)
    expect(texte(p).some((t) => t.includes('ohne Ausgleich'))).toBe(true)
    expect(texte(p).some((t) => t.includes('Kein Feld im Modell hat einen Höhenausgleich'))).toBe(true)
  })

  it('Anker: Höhe, Länge und Anzahl aus dem Modell; ohne Anker ein klarer Hinweis', () => {
    // Ein Feld mitten an der Wand (Standard-Wandabstand 0,30 m); das erste Feld kann an einer Ecke über die Wand hinausragen
    const mitte = m.fields.find((f) => wandabstandDesFeldes(m, f) === 0.3) ?? m.fields[0]
    const mitAnker: CADModel = { ...m, anchors: [
      { id: 'a1', positionX: mitte.positionX, positionY: 4.92, positionZ: mitte.positionZ, side: 'front', type: 'standard', laengeM: 0.4 },
      { id: 'a2', positionX: mitte.positionX, positionY: 2.92, positionZ: mitte.positionZ, side: 'front', type: 'standard', laengeM: 0.4 },
    ] }
    const p = generateDetailAnker(mitAnker)
    svg(p, '/tmp/detail-anker.svg')
    expect(texte(p)).toContain('Ankerhöhe +2,92') // unterste Ankerlage
    expect(texte(p)).toContain('Anker im Modell: 2')
    expect(texte(p).some((t) => t.includes('+2,92 · +4,92'))).toBe(true)
    expect(mass(p, 'dim-ankerlaenge')!.value).toBe('0,40 m')
    const rohr = p.elements.find((e) => e.id === 'detail-anker-rohr')!
    expect(rohr.width).toBeCloseTo(0.4, 2) // gezeichnete Länge = Länge aus dem Modell
    const leer = generateDetailAnker({ ...m, anchors: [] })
    expect(texte(leer)).toContain('Im Modell sind keine Anker vorhanden.')
    expect(leer.dimensions.length).toBe(0)
  })

  it('2D-Plan nutzt die Detailzeichnungen statt Grundriss und Ansicht', () => {
    const t = readFileSync(join(process.cwd(), 'components/cad/Scaffold2D.tsx'), 'utf8')
    expect(t).toContain("case 'detail-fusspunkt': return generateDetailFusspunkt(model)")
    expect(t).toContain("case 'detail-anker': return generateDetailAnker(model)")
  })
})
