// ============================================================
// SCAFFOLD OS – Detailzeichnungen des Gerüstplans (Schnitt senkrecht zur Wand)
//
//  • Detail Fußpunkt: der Fuß mit dem größten Höhenausgleich – Gelände, Fußplatte, Spindel mit Auszug,
//    Ausgleichsstiel, Unterkante Rahmen; innerer und äußerer Ständer.
//  • Detail Anker: ein Anker im Schnitt – Wand, Ankerrohr, innerer Ständer, Wandabstand, Höhe.
//
// Gezeichnet wird nur, was im Modell steht. Fehlt eine Angabe (z. B. kein Ausgleich, keine Anker), sagt die Zeichnung das.
// Maße sind schematisch für die Lage der Teile; Rohrdurchmesser und Plattengröße sind feste Darstellungswerte.
// ============================================================
import type { CADModel, Projection2D, SVGElement2D, Dimension2D, ScaffoldField, ScaffoldLevel, ScaffoldAnchor } from '@/lib/calculations/cad-engine'
import { untersteFelderJeStandflaeche } from '@/lib/calculations/cad-engine'
import { normalisiereUmriss, zentriereUmriss } from '@/lib/calculations/cad-umriss'

const m2 = (v: number) => `${v.toFixed(2).replace('.', ',')} m`
const kote = (v: number) => (Math.abs(v) < 0.005 ? '±0,00' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2).replace('.', ',')}`)
const SEITE: Record<string, string> = { front: 'vorne', back: 'hinten', left: 'links', right: 'rechts' }

/** Größter zulässiger Auszug der Fußspindel in m (wie in der Stückliste: Spindel 60 bis 0,41 m, Spindel 80 bis 0,55 m) */
export const SPINDEL_AUSZUG_MAX_M = { s60: 0.41, s80: 0.55 } as const
const ROHR = 0.048, SPINDEL = 0.036, PLATTE_B = 0.15, PLATTE_H = 0.02
const BLAU = '#2563eb', STAHL = '#475569', ROT = '#b91c1c', ERDE = '#15803d', TEXT = '#0f172a', GRAU = '#64748b'

type Teil = { stielM: number; spindelM: number; spindel80: boolean; rahmenM?: number }
const tiefe = (t?: Teil) => (t ? (t.rahmenM ?? 0) + t.stielM + t.spindelM : 0)

/** Umriss der Außenwand in Modellkoordinaten (zentriert): echter Umriss oder das Rechteck aus Länge × Breite */
function wandPolygon(model: CADModel): Array<{ x: number; z: number }> {
  const b = model.building
  if (b.umriss && b.umriss.length >= 3) return zentriereUmriss(normalisiereUmriss(b.umriss))
  const hx = b.lengthM / 2, hz = (b.widthM || 0) / 2
  return [{ x: -hx, z: -hz }, { x: hx, z: -hz }, { x: hx, z: hz }, { x: -hx, z: hz }]
}

/**
 * Abstand der inneren Ständerlinie eines Feldes zur nächsten Außenwand, aus der Geometrie gemessen.
 * Liegt der Wert außerhalb des plausiblen Bereichs (3 cm … 80 cm), gilt er als nicht ermittelbar (null) – dann wird kein Maß gezeichnet.
 */
export function wandabstandDesFeldes(model: CADModel, f: { positionX: number; positionZ: number }): number | null {
  const p = wandPolygon(model)
  if (p.length < 3) return null
  let best = Infinity
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length]
    const dx = b.x - a.x, dz = b.z - a.z
    const l2 = dx * dx + dz * dz
    const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((f.positionX - a.x) * dx + (f.positionZ - a.z) * dz) / l2))
    best = Math.min(best, Math.hypot(f.positionX - (a.x + t * dx), f.positionZ - (a.z + t * dz)))
  }
  return best >= 0.03 && best <= 0.8 ? Math.round(best * 100) / 100 : null
}

const lageDes = (model: CADModel, f: ScaffoldField): ScaffoldLevel | undefined =>
  model.levels.find((l) => l.index === f.levelIndex && l.fields.some((x) => x.id === f.id)) ?? model.levels.find((l) => l.index === f.levelIndex)

const feldName = (f: ScaffoldField) => `${f.kante !== undefined && f.kante < 1000 ? `Kante ${f.kante + 1}` : `Seite ${SEITE[f.side] ?? f.side}`}, Feld ${f.index + 1}`

/** Fuß mit dem größten Ausgleich unter den untersten Feldern: Feld, Lage und die beiden Füße (innen/außen) am tieferen Feldende */
export function kritischerFusspunkt(model: CADModel): { feld: ScaffoldField; lage: ScaffoldLevel; innen?: Teil; aussen?: Teil; tiefeM: number } | null {
  let best: { feld: ScaffoldField; lage: ScaffoldLevel; innen?: Teil; aussen?: Teil; tiefeM: number } | null = null
  for (const f of untersteFelderJeStandflaeche(model.fields)) {
    const lage = lageDes(model, f)
    if (!lage) continue
    const fu = f.fuss as (Teil & { von?: Teil; bis?: Teil; vonAussen?: Teil; bisAussen?: Teil }) | undefined
    const enden: Array<{ innen?: Teil; aussen?: Teil }> = fu
      ? [{ innen: fu.von ?? fu, aussen: fu.vonAussen ?? fu.von ?? fu }, { innen: fu.bis ?? fu, aussen: fu.bisAussen ?? fu.bis ?? fu }]
      : [{}]
    for (const e of enden) {
      const t = Math.max(tiefe(e.innen), tiefe(e.aussen))
      if (!best || t > best.tiefeM + 1e-9) best = { feld: f, lage, innen: e.innen, aussen: e.aussen, tiefeM: t }
    }
  }
  return best
}

function hinweisBlatt(titel: string, zeilen: string[]): Projection2D {
  const elements: SVGElement2D[] = [{ id: 'detail-titel', type: 'text', x: 0, y: 0, text: titel, fill: TEXT, anker: 'start' }]
  zeilen.forEach((z, i) => elements.push({ id: `detail-hinweis-${i}`, type: 'text', x: 0, y: 0.25 * (i + 1.4), text: z, fill: GRAU, anker: 'start' }))
  return { type: 'schnitt', viewBox: { minX: -0.4, minY: -0.5, width: 5, height: 2.2 }, elements, dimensions: [] }
}

/** Wand links der Zeichnung (x ≤ 0), als gefülltes Rechteck mit Kante */
function wand(elements: SVGElement2D[], yOben: number, yUnten: number) {
  elements.push({ id: 'detail-wand', type: 'rect', x: -0.3, y: yOben, width: 0.3, height: yUnten - yOben, fill: '#e2e8f0', stroke: '#64748b', strokeWidth: 1.5 })
  elements.push({ id: 'detail-wand-text', type: 'text', x: -0.15, y: yUnten + 0.16, text: 'Wand', fill: GRAU })
}

/** Ein Fuß: Fußplatte auf dem Gelände, Spindel, Ausgleichsstiel, darüber der Rahmenständer bis `hOben` (Höhen in m über dem Bezug, y nach oben) */
function fuss(elements: SVGElement2D[], id: string, x: number, hGelaende: number, t: Teil | undefined, hRahmenUK: number, hOben: number) {
  const y = (h: number) => -h
  elements.push({ id: `${id}-platte`, type: 'rect', x: x - PLATTE_B / 2, y: y(hGelaende + PLATTE_H), width: PLATTE_B, height: PLATTE_H, fill: STAHL, stroke: STAHL, strokeWidth: 1 })
  const sp = t?.spindelM ?? 0, st = t?.stielM ?? 0
  if (sp > 0.005) {
    elements.push({ id: `${id}-spindel`, type: 'rect', x: x - SPINDEL / 2, y: y(hGelaende + sp), width: SPINDEL, height: sp - PLATTE_H > 0 ? sp - PLATTE_H : sp, fill: '#cbd5e1', stroke: STAHL, strokeWidth: 1 })
    elements.push({ id: `${id}-mutter`, type: 'rect', x: x - 0.05, y: y(hGelaende + sp), width: 0.1, height: 0.025, fill: STAHL, stroke: STAHL, strokeWidth: 1 })
  }
  if (st > 0.005) elements.push({ id: `${id}-stiel`, type: 'rect', x: x - ROHR / 2, y: y(hGelaende + sp + st), width: ROHR, height: st, fill: '#fde68a', stroke: '#b45309', strokeWidth: 1 })
  const rm = t?.rahmenM ?? 0
  if (rm > 0.005) elements.push({ id: `${id}-zusatzrahmen`, type: 'rect', x: x - ROHR / 2, y: y(hGelaende + sp + st + rm), width: ROHR, height: rm, fill: '#bfdbfe', stroke: BLAU, strokeWidth: 1.2 })
  elements.push({ id: `${id}-staender`, type: 'rect', x: x - ROHR / 2, y: y(hOben), width: ROHR, height: hOben - hRahmenUK, fill: '#dbeafe', stroke: BLAU, strokeWidth: 1 })
}

export function generateDetailFusspunkt(model: CADModel): Projection2D {
  const k = kritischerFusspunkt(model)
  if (!k) return hinweisBlatt('Detail Fußpunkt', ['Im Modell steht kein Gerüstfeld auf dem Boden.'])
  const { feld, innen, aussen } = k
  const elements: SVGElement2D[] = []
  const dimensions: Dimension2D[] = []
  const y = (h: number) => -h
  const a = wandabstandDesFeldes(model, feld)
  const xi = a ?? 0.3
  const breite = (feld.widthM || 0.73)
  const xa = xi + Math.max(0.3, breite - 0.075)
  // Bezug: Unterkante Rahmen = Höhe 0 der Zeichnung; das Gelände liegt je Fuß um den Ausgleich darunter
  const ti = tiefe(innen), ta = tiefe(aussen)
  const gi = -ti, ga = -ta
  const hOben = 0.55
  const unten = Math.min(gi, ga) - 0.25

  wand(elements, y(hOben + 0.15), y(unten))
  // Gelände: von der Wand über beide Aufstandspunkte nach außen
  elements.push({ id: 'detail-gelaende', type: 'path', x: 0, y: 0, d: `M -0.3,${y(gi)} L ${xi},${y(gi)} L ${xa},${y(ga)} L ${xa + 0.6},${y(ga)}`, fill: 'none', stroke: ERDE, strokeWidth: 2.5 })
  elements.push({ id: 'detail-gelaende-text', type: 'text', x: xa + 0.62, y: y(ga) + 0.04, text: 'Gelände', fill: ERDE, anker: 'start' })
  fuss(elements, 'detail-fuss-innen', xi, gi, innen, 0, hOben)
  fuss(elements, 'detail-fuss-aussen', xa, ga, aussen, 0, hOben)
  // Zusatzrahmen: unterer Querriegel des Rahmens zwischen den Ständern
  if ((innen?.rahmenM ?? 0) > 0.005 && (aussen?.rahmenM ?? 0) > 0.005) elements.push({ id: 'detail-zusatzrahmen-riegel', type: 'rect', x: xi, y: y(-(innen!.rahmenM as number) + 0.06), width: xa - xi, height: 0.045, fill: '#bfdbfe', stroke: BLAU, strokeWidth: 1 })
  // Unterkante Rahmen (Querriegel zwischen den Ständern) und Bruchlinie oben
  elements.push({ id: 'detail-riegel', type: 'rect', x: xi, y: y(0.06), width: xa - xi, height: 0.045, fill: '#dbeafe', stroke: BLAU, strokeWidth: 1 })
  elements.push({ id: 'detail-uk', type: 'line', x: xi - 0.45, y: y(0), x2: xa + 0.3, y2: y(0), stroke: GRAU, strokeWidth: 0.6 })
  elements.push({ id: 'detail-uk-text', type: 'text', x: xa + 0.32, y: y(0) + 0.04, text: `Unterkante Rahmen ${kote(k.lage.bottomY)}`, fill: TEXT, anker: 'start' })
  elements.push({ id: 'detail-bruch', type: 'path', x: 0, y: 0, d: `M ${xi - 0.15},${y(hOben)} L ${(xi + xa) / 2 - 0.05},${y(hOben)} L ${(xi + xa) / 2},${y(hOben + 0.06)} L ${(xi + xa) / 2 + 0.05},${y(hOben - 0.06)} L ${(xi + xa) / 2 + 0.1},${y(hOben)} L ${xa + 0.15},${y(hOben)}`, fill: 'none', stroke: GRAU, strokeWidth: 0.8 })

  // Maße
  if (a !== null) dimensions.push({ id: 'dim-wandabstand', fromX: 0, fromY: y(hOben + 0.02), toX: xi, toY: y(hOben + 0.02), value: m2(a), label: 'Wandabstand', offsetY: -0.12 })
  dimensions.push({ id: 'dim-breite', fromX: xi, fromY: y(hOben + 0.02), toX: xa, toY: y(hOben + 0.02), value: m2(xa - xi), label: 'Achsabstand der Ständer', offsetY: -0.12 })
  const massFuss = (id: string, x: number, g: number, t: Teil | undefined, seite: 1 | -1) => {
    if (!t || tiefe(t) <= 0.005) return
    if (t.spindelM > 0.005) dimensions.push({ id: `${id}-spindel`, fromX: x, fromY: y(g), toX: x, toY: y(g + t.spindelM), value: m2(t.spindelM), label: 'Spindelauszug', offsetX: 0.16 * seite })
    if (t.stielM > 0.005) dimensions.push({ id: `${id}-stiel`, fromX: x, fromY: y(g + t.spindelM), toX: x, toY: y(g + t.spindelM + t.stielM), value: m2(t.stielM), label: 'Ausgleichsstiel', offsetX: 0.16 * seite })
    if ((t.rahmenM ?? 0) > 0.005) dimensions.push({ id: `${id}-rahmen`, fromX: x, fromY: y(g + t.spindelM + t.stielM), toX: x, toY: y(0), value: m2(t.rahmenM ?? 0), label: 'Zusatzrahmen', offsetX: 0.16 * seite })
  }
  massFuss('dim-innen', xi, gi, innen, 1)
  massFuss('dim-aussen', xa, ga, aussen, 1)

  // Angaben rechts
  const zeilen: Array<[string, string]> = [['Detail Fußpunkt – größter Höhenausgleich', TEXT], [feldName(feld), GRAU]]
  const zeileFuss = (name: string, t?: Teil) => {
    if (!t || tiefe(t) <= 0.005) { zeilen.push([`${name}: Fußplatte ohne Ausgleich`, TEXT]); return }
    const max = t.spindel80 ? SPINDEL_AUSZUG_MAX_M.s80 : SPINDEL_AUSZUG_MAX_M.s60
    zeilen.push([`${name}: Fußspindel ${t.spindel80 ? '80' : '60'}, Auszug ${m2(t.spindelM)} (zulässig bis ${m2(max)})`, t.spindelM > max + 0.005 ? ROT : TEXT])
    if (t.spindelM > max + 0.005) zeilen.push([`Auszug überschreitet den zulässigen Wert um ${m2(t.spindelM - max)}`, ROT])
    if (t.stielM > 0.005) zeilen.push([`${name}: Ausgleichsstiel ${m2(t.stielM)}`, TEXT])
    if ((t.rahmenM ?? 0) > 0.005) zeilen.push([`${name}: Zusatzrahmen ${m2(t.rahmenM ?? 0)} (Einzelnachweis erforderlich)`, TEXT])
    zeilen.push([`${name}: Gelände ${m2(tiefe(t))} unter Unterkante Rahmen`, GRAU])
  }
  zeileFuss('Innen', innen)
  zeileFuss('Außen', aussen)
  if (a === null) zeilen.push(['Wandabstand: aus dem Modell nicht eindeutig messbar, daher ohne Maß', GRAU])
  if (k.tiefeM <= 0.005) zeilen.push(['Kein Feld im Modell hat einen Höhenausgleich.', GRAU])
  const xText = xa + 2.1
  zeilen.forEach(([t, farbe], i) => elements.push({ id: `detail-text-${i}`, type: 'text', x: xText, y: y(hOben + 0.1) + 0.2 * i, text: t, fill: farbe, anker: 'start' }))

  const minX = -0.75, maxX = xText + 4.4
  const minY = y(hOben + 0.45)
  const hoehe = Math.max(y(unten) - minY + 0.4, 0.2 * (zeilen.length + 1) + 0.6)
  return { type: 'schnitt', viewBox: { minX, minY, width: maxX - minX, height: hoehe }, elements, dimensions }
}

export function generateDetailAnker(model: CADModel): Projection2D {
  const anker = model.anchors ?? []
  if (!anker.length) return hinweisBlatt('Detail Anker', ['Im Modell sind keine Anker vorhanden.'])
  // gezeichnet wird der unterste Anker (erste Ankerlage); bei gleicher Höhe der erste im Modell
  const an: ScaffoldAnchor = [...anker].sort((p, q) => p.positionY - q.positionY)[0]
  const naechstes = [...model.fields].sort((p, q) => Math.hypot(p.positionX - an.positionX, p.positionZ - an.positionZ) - Math.hypot(q.positionX - an.positionX, q.positionZ - an.positionZ))[0]
  const a = naechstes ? wandabstandDesFeldes(model, naechstes) : null
  const elements: SVGElement2D[] = []
  const dimensions: Dimension2D[] = []
  const y = (h: number) => -h
  const xi = a ?? 0.3
  const breite = naechstes?.widthM || 0.73
  const xa = xi + Math.max(0.3, breite - 0.075)
  const laenge = an.laengeM ?? 0.3
  const inWand = Math.max(0, Math.min(0.25, laenge - xi)) // Teil des Ankerrohrs in der Wand (Rest der Länge über den Wandabstand hinaus)
  const hO = 0.6, hU = -0.6

  wand(elements, y(hO + 0.1), y(hU - 0.1))
  // Ständer innen/außen (Ausschnitt) und Belagebene als Bezug
  for (const [id, x] of [['innen', xi], ['aussen', xa]] as const) elements.push({ id: `detail-staender-${id}`, type: 'rect', x: x - ROHR / 2, y: y(hO), width: ROHR, height: hO - hU, fill: '#dbeafe', stroke: BLAU, strokeWidth: 1 })
  // Ankerrohr: von der Verankerung in der Wand bis zum inneren Ständer, dort mit Kupplung
  elements.push({ id: 'detail-anker-rohr', type: 'rect', x: -inWand, y: y(0) - ROHR / 2, width: xi + inWand, height: ROHR, fill: '#fecaca', stroke: ROT, strokeWidth: 1.2 })
  elements.push({ id: 'detail-anker-duebel', type: 'circle', x: 0, y: y(0), r: 0.035, fill: '#ffffff', stroke: ROT, strokeWidth: 1.5 })
  elements.push({ id: 'detail-anker-kupplung', type: 'rect', x: xi - 0.05, y: y(0) - 0.05, width: 0.1, height: 0.1, fill: 'none', stroke: STAHL, strokeWidth: 1.5 })
  elements.push({ id: 'detail-anker-achse', type: 'line', x: -0.3, y: y(0), x2: xa + 0.3, y2: y(0), stroke: GRAU, strokeWidth: 0.5 })
  elements.push({ id: 'detail-anker-kote', type: 'text', x: xa + 0.32, y: y(0) + 0.04, text: `Ankerhöhe ${kote(an.positionY)}`, fill: TEXT, anker: 'start' })

  if (a !== null) dimensions.push({ id: 'dim-wandabstand', fromX: 0, fromY: y(hO), toX: xi, toY: y(hO), value: m2(a), label: 'Wandabstand', offsetY: -0.12 })
  dimensions.push({ id: 'dim-ankerlaenge', fromX: -inWand, fromY: y(hU), toX: xi, toY: y(hU), value: m2(laenge), label: 'Länge Ankerrohr', offsetY: 0.14 })
  dimensions.push({ id: 'dim-breite', fromX: xi, fromY: y(hO), toX: xa, toY: y(hO), value: m2(xa - xi), label: 'Achsabstand der Ständer', offsetY: -0.12 })

  const hoehen = [...new Set(anker.map((q) => Math.round(q.positionY * 100) / 100))].sort((p, q) => p - q)
  const laengen = [...new Set(anker.map((q) => Math.round((q.laengeM ?? 0.3) * 100) / 100))].sort((p, q) => p - q)
  const zeilen: Array<[string, string]> = [
    ['Detail Anker – unterste Ankerlage', TEXT],
    [`Anker im Modell: ${anker.length}`, TEXT],
    [`Ankerhöhen: ${hoehen.slice(0, 6).map(kote).join(' · ')}${hoehen.length > 6 ? ' …' : ''}`, TEXT],
    [`Länge Ankerrohr: ${laengen.length === 1 ? m2(laengen[0]) : `${m2(laengen[0])} bis ${m2(laengen[laengen.length - 1])}`}`, TEXT],
    ['Ankerrohr mit Kupplung am inneren Ständer, Befestigung in der Wand', GRAU],
    ['Verankerungsgrund und Dübel sind nicht Teil des Modells', GRAU],
  ]
  if (a === null) zeilen.push(['Wandabstand: aus dem Modell nicht eindeutig messbar, daher ohne Maß', GRAU])
  const xText = xa + 2.1
  zeilen.forEach(([t, farbe], i) => elements.push({ id: `detail-text-${i}`, type: 'text', x: xText, y: y(hO) + 0.2 * i, text: t, fill: farbe, anker: 'start' }))
  const minX = -0.75, maxX = xText + 4.4
  const minY = y(hO + 0.45)
  return { type: 'schnitt', viewBox: { minX, minY, width: maxX - minX, height: Math.max(hO - hU + 1.2, 0.2 * (zeilen.length + 1) + 0.6) }, elements, dimensions }
}
