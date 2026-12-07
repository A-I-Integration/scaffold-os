'use client'

import Nordpfeil from './Nordpfeil'
import { ansichtsName } from '@/lib/cad/ausrichtung'
import { useState, useMemo, useRef, useEffect } from 'react'
import { CADModel, generateGrundriss, generateAnsicht, generateSchnitt } from '@/lib/calculations/cad-engine'
import { generateDetailFusspunkt, generateDetailAnker } from '@/lib/cad/plan-details'
import Zeichenschicht from './Zeichenschicht'
import type { Figur, FigurArt } from '@/lib/cad/zeichnung'

export type ViewType = 'grundriss' | 'ansicht-vorne' | 'ansicht-hinten' | 'ansicht-links' | 'ansicht-seite' | 'schnitt-aa' | 'detail-fusspunkt' | 'detail-anker'
type ScaleType = 'fit' | '1:25' | '1:50' | '1:100' | '1:200'

interface Props {
  model: CADModel
  /** Freie Zeichnung (Linie, Kreis, Polylinie, Maß) – wird im Grundriss über den Plan gelegt */
  /** Für den Kopf der Gerüstplan-PDF; fehlt der Name, steht dort „Gerüstplan“ */
  projektName?: string
  objektadresse?: string
  firma?: string
  /** Von außen gesteuerte Ansicht (Reiter über der Arbeitsfläche); ohne Angabe gelten die eigenen Knöpfe */
  ansicht?: ViewType
  /** Sichtbarkeit laut CAD-Zeichenebenen (Gebäude, Gerüst, Treppen); fehlt = alles sichtbar. Nur Anzeige, die Plan-PDF bleibt vollständig. */
  ebenen?: { gebaeude: boolean; geruest: boolean; treppen: boolean }
  zeichnung?: { figuren: Figur[]; werkzeug: FigurArt | null; onNeu: (f: Figur) => void; onWerkzeug: (w: FigurArt | null) => void }
}

const SCALE_FACTORS: Record<Exclude<ScaleType, 'fit'>, number> = {
  '1:25': 40,
  '1:50': 20,
  '1:100': 10,
  '1:200': 5,
}

export default function Scaffold2D({ model, zeichnung, projektName, objektadresse, firma, ansicht, ebenen }: Props) {
  const [eigeneAnsicht, setActiveView] = useState<ViewType>('grundriss')
  const activeView: ViewType = ansicht ?? eigeneAnsicht
  // Standard: Zeichnung in die Arbeitsfläche einpassen (feste Maßstäbe bleiben wählbar)
  const [scale, setScale] = useState<ScaleType>('fit')
  const flaecheRef = useRef<HTMLDivElement>(null)
  const [flaeche, setFlaeche] = useState<{ b: number; h: number }>({ b: 900, h: 560 })
  useEffect(() => {
    const el = flaecheRef.current
    if (!el) return
    const messen = () => setFlaeche((alt) => (alt.b === el.clientWidth && alt.h === el.clientHeight ? alt : { b: el.clientWidth, h: el.clientHeight }))
    messen()
    const ro = new ResizeObserver(messen)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const [showDimensions, setShowDimensions] = useState(true)
  const [showBuilding, setShowBuilding] = useState(true)
  const [showScaffold, setShowScaffold] = useState(true)
  const [showLegend, setShowLegend] = useState(true)

  const nord = model.building.nordrichtungGrad ?? null
  const [pdfFehler, setPdfFehler] = useState<string | null>(null)
  const planPdf = async () => {
    setPdfFehler(null)
    try {
      const { erzeugeGeruestplanPdf } = await import('@/lib/export/geruestplan-pdf')
      const daten = erzeugeGeruestplanPdf(model, { projektName: projektName || 'Gerüstplan', objektadresse, firma, datum: new Date().toLocaleDateString('de-DE') })
      const url = URL.createObjectURL(new Blob([daten as BlobPart], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url; a.download = 'Geruestplan.pdf'; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
    } catch (err) {
      setPdfFehler(err instanceof Error ? err.message : 'PDF konnte nicht erzeugt werden.')
    }
  }

  const zeigeTreppen = ebenen?.treppen !== false
  // Ausgeblendete Treppenebene: die Treppenteile fallen aus der Teileliste der Ansicht (die Plan-PDF nutzt weiter das vollständige Modell)
  const anzeigeModell = useMemo(() => (zeigeTreppen ? model : { ...model, components3D: model.components3D.filter((c) => c.type !== 'stair') }), [model, zeigeTreppen])
  const projection = useMemo(() => {
    const model = anzeigeModell
    switch (activeView) {
      case 'grundriss': return generateGrundriss(model)
      case 'ansicht-vorne': return generateAnsicht(model, 'front')
      case 'ansicht-hinten': return generateAnsicht(model, 'back')
      case 'ansicht-links': return generateAnsicht(model, 'left')
      case 'ansicht-seite': return generateAnsicht(model, 'right')
      case 'schnitt-aa': return generateSchnitt(model)
      case 'detail-fusspunkt': return generateDetailFusspunkt(model)
      case 'detail-anker': return generateDetailAnker(model)
      default: return generateGrundriss(model)
    }
  }, [activeView, anzeigeModell])

  const { viewBox, elements, dimensions } = projection
  // Detailzeichnungen zeigen nur ein bis zwei Meter: dort darf der eingepasste Maßstab deutlich größer werden als bei Gebäudeplänen
  const istDetail = activeView === 'detail-fusspunkt' || activeView === 'detail-anker'
  // Einpassen: größter Faktor, bei dem das Blatt (Zeichnung plus Rand, Kopf und Legende) in die Fläche passt
  const scaleFactor = scale === 'fit'
    ? Math.max(6, Math.min(istDetail ? 320 : 60, Math.floor(Math.min((flaeche.b - 32 - 80) / viewBox.width, (flaeche.h - 32 - 150) / viewBox.height))))
    : SCALE_FACTORS[scale]
  const feinerStrich = scale === 'fit' ? scaleFactor >= 15 : scale === '1:50' || scale === '1:25'
  const svgWidth = viewBox.width * scaleFactor
  const svgHeight = viewBox.height * scaleFactor

  const viewButtons: { key: ViewType; label: string }[] = [
    { key: 'grundriss', label: 'Grundriss' },
    { key: 'ansicht-vorne', label: ansichtsName('ansicht-vorne', nord) },
    { key: 'ansicht-hinten', label: ansichtsName('ansicht-hinten', nord) },
    { key: 'ansicht-links', label: ansichtsName('ansicht-links', nord) },
    { key: 'ansicht-seite', label: ansichtsName('ansicht-seite', nord) },
    { key: 'schnitt-aa', label: 'Schnitt A-A' },
    { key: 'detail-fusspunkt', label: 'Detail: Fußpunkt' },
    { key: 'detail-anker', label: 'Detail: Anker' },
  ]

  // Schraffur-Muster
  const hatchPatterns = {
    concrete: 'url(#hatch-concrete)',
    steel: 'url(#hatch-steel)',
    wood: 'url(#hatch-wood)',
    glass: 'url(#hatch-glass)',
  }

  return (
    <div className='w-full h-full flex flex-col bg-[#f8fafc]'>
      {/* Toolbar */}
      <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 bg-white border-b border-black/5'>
        <div className='flex flex-wrap gap-1'>
          {!ansicht && viewButtons.map((btn) => (
            <button
              key={btn.key}
              onClick={() => setActiveView(btn.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${activeView === btn.key ? 'bg-[#e8590c] text-white' : 'bg-black/5 text-[#424245] hover:bg-black/10'}`}
            >
              {btn.label}
            </button>
          ))}
        </div>
        <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5'>
          <select value={scale} onChange={(e) => setScale(e.target.value as ScaleType)} className='text-xs border rounded-lg px-2 py-1'>
            <option value='fit'>Einpassen</option>
            <option value='1:25'>1:25</option>
            <option value='1:50'>1:50</option>
            <option value='1:100'>1:100</option>
            <option value='1:200'>1:200</option>
          </select>
          <label className='flex items-center gap-1.5 text-xs text-[#424245] cursor-pointer'>
            <input type='checkbox' checked={showBuilding} onChange={(e) => setShowBuilding(e.target.checked)} className='w-3.5 h-3.5 accent-[#e8590c]' />
            Gebäude
          </label>
          <label className='flex items-center gap-1.5 text-xs text-[#424245] cursor-pointer'>
            <input type='checkbox' checked={showScaffold} onChange={(e) => setShowScaffold(e.target.checked)} className='w-3.5 h-3.5 accent-[#e8590c]' />
            Gerüst
          </label>
          <label className='flex items-center gap-1.5 text-xs text-[#424245] cursor-pointer'>
            <input type='checkbox' checked={showDimensions} onChange={(e) => setShowDimensions(e.target.checked)} className='w-3.5 h-3.5 accent-[#e8590c]' />
            Bemaßung
          </label>
          <button type='button' onClick={planPdf} className='px-3 py-1.5 text-xs font-medium rounded-lg bg-black/5 text-[#424245] hover:bg-black/10' title='Grundriss, vier Ansichten und Schnitt A-A als PDF (A4 quer, mit Maßstab)'>Gerüstplan (PDF)</button>
          {pdfFehler && <span className='text-[11px] text-red-600'>{pdfFehler}</span>}
          <label className='flex items-center gap-1.5 text-xs text-[#424245] cursor-pointer'>
            <input type='checkbox' checked={showLegend} onChange={(e) => setShowLegend(e.target.checked)} className='w-3.5 h-3.5 accent-[#e8590c]' />
            Legende
          </label>
        </div>
      </div>

      {/* Zeichnungsbereich */}
      <div ref={flaecheRef} className='flex-1 min-h-0 overflow-auto p-4 flex justify-center'>
        <div className='cad-papier bg-white rounded-lg shadow-sm border border-black/5' style={{ width: svgWidth + 80, minHeight: svgHeight + 120 }}>
          {/* Titelblock */}
          <div className='px-4 py-2 border-b border-black/5 flex justify-between items-center'>
            <div>
              <h3 className='text-sm font-semibold text-[#1d1d1f]'>
                {activeView === 'grundriss' ? 'Grundriss' : activeView === 'ansicht-vorne' ? (nord == null ? 'Ansicht von vorne' : `${ansichtsName('ansicht-vorne', nord)} (Seite vorne)`) : activeView === 'ansicht-hinten' ? (nord == null ? 'Ansicht von hinten' : `${ansichtsName('ansicht-hinten', nord)} (Seite hinten)`) : activeView === 'ansicht-links' ? (nord == null ? 'Ansicht von links' : `${ansichtsName('ansicht-links', nord)} (Seite links)`) : activeView === 'ansicht-seite' ? (nord == null ? 'Ansicht von rechts' : `${ansichtsName('ansicht-seite', nord)} (Seite rechts)`) : activeView === 'schnitt-aa' ? 'Schnitt A-A' : activeView === 'detail-fusspunkt' ? 'Detail: Fußpunkt' : 'Detail: Fassadenanker'}
              </h3>
              <p className='text-[10px] text-[#86868b]'>{scale === 'fit' ? 'eingepasst' : `M 1:${scale.split(':')[1]}`} · SCAFFOLD OS CAD</p>
            </div>
            <div className='text-right text-[10px] text-[#86868b]'>
              <p>{model.system?.hersteller} {model.system?.systemName}</p>
              <p>{model.fieldCount} Felder · {model.levelCount} Lagen</p>
            </div>
          </div>

          {/* SVG */}
          <svg
            width={svgWidth}
            height={svgHeight}
            viewBox={`${viewBox.minX * scaleFactor} ${viewBox.minY * scaleFactor} ${viewBox.width * scaleFactor} ${viewBox.height * scaleFactor}`}
            className='mx-auto'
            style={{ minWidth: svgWidth, minHeight: svgHeight }}
          >
            {/* Defs: Schraffuren, Marker, Patterns */}
            <defs>
              {/* Beton-Schraffur */}
              <pattern id='hatch-concrete' width='8' height='8' patternUnits='userSpaceOnUse' patternTransform='rotate(45)'>
                <line x1='0' y1='0' x2='0' y2='8' stroke='#94a3b8' strokeWidth='0.5' />
              </pattern>
              {/* Stahl-Schraffur */}
              <pattern id='hatch-steel' width='4' height='4' patternUnits='userSpaceOnUse' patternTransform='rotate(30)'>
                <line x1='0' y1='0' x2='0' y2='4' stroke='#64748b' strokeWidth='0.3' />
              </pattern>
              {/* Holz-Schraffur */}
              <pattern id='hatch-wood' width='10' height='10' patternUnits='userSpaceOnUse'>
                <line x1='0' y1='5' x2='10' y2='5' stroke='#d4a574' strokeWidth='0.3' />
              </pattern>
              {/* Glas-Schraffur */}
              <pattern id='hatch-glass' width='6' height='6' patternUnits='userSpaceOnUse'>
                <line x1='0' y1='0' x2='6' y2='6' stroke='#a5d8ff' strokeWidth='0.3' />
              </pattern>
              {/* Pfeil-Marker für Bemaßung */}
              <marker id='arrow-start' markerWidth='10' markerHeight='10' refX='9' refY='3' orient='auto' markerUnits='strokeWidth'>
                <path d='M9,0 L9,6 L0,3 z' fill='#f59e0b' />
              </marker>
              <marker id='arrow-end' markerWidth='10' markerHeight='10' refX='0' refY='3' orient='auto' markerUnits='strokeWidth'>
                <path d='M0,0 L0,6 L9,3 z' fill='#f59e0b' />
              </marker>
              {/* Raster */}
              <pattern id='grid' width={scaleFactor} height={scaleFactor} patternUnits='userSpaceOnUse'>
                <path d={`M ${scaleFactor} 0 L 0 0 0 ${scaleFactor}`} fill='none' stroke='#e2e8f0' strokeWidth='0.3' />
              </pattern>
            </defs>

            {/* Hintergrund-Raster */}
            <rect x={viewBox.minX * scaleFactor} y={viewBox.minY * scaleFactor} width={viewBox.width * scaleFactor} height={viewBox.height * scaleFactor} fill='url(#grid)' />

            {/* Achsen */}
            {activeView === 'grundriss' && (
              <>
                <line x1={-1 * scaleFactor} y1={0} x2={-1 * scaleFactor} y2={(model.building.widthM || 6) * scaleFactor} stroke='#64748b' strokeWidth='1' strokeDasharray='4,2' />
                <line x1={0} y1={-1 * scaleFactor} x2={model.building.lengthM * scaleFactor} y2={-1 * scaleFactor} stroke='#64748b' strokeWidth='1' strokeDasharray='4,2' />
                <text x={-1.5 * scaleFactor} y={(model.building.widthM || 6) / 2 * scaleFactor} fontSize={10} fill='#64748b' textAnchor='end' dominantBaseline='middle'>A</text>
                <text x={model.building.lengthM / 2 * scaleFactor} y={-1.5 * scaleFactor} fontSize={10} fill='#64748b' textAnchor='middle'>1</text>
              </>
            )}

            {/* Elemente */}
            {elements.map((el) => {
              if ((!showBuilding || ebenen?.gebaeude === false) && el.id.startsWith('building')) return null
              if ((!showScaffold || ebenen?.geruest === false) && el.id.startsWith('field')) return null

              const strokeW = (el.strokeWidth || 1) * (feinerStrich ? 1.5 : scale === '1:100' ? 1 : scale === 'fit' ? 1 : 0.8)

              switch (el.type) {
                case 'rect':
                  return (
                    <g key={el.id}>
                      <rect
                        x={el.x * scaleFactor}
                        y={el.y * scaleFactor}
                        width={(el.width || 0) * scaleFactor}
                        height={(el.height || 0) * scaleFactor}
                        fill={el.id === 'building' ? hatchPatterns.concrete : el.fill || 'none'}
                        stroke={el.stroke || '#000'}
                        strokeWidth={strokeW}
                        rx={el.id === 'building' ? 0 : 2}
                      />
                      {el.id === 'building' && (
                        <>
                          {/* Wand-Schraffur */}
                          <rect x={el.x * scaleFactor} y={el.y * scaleFactor} width={(el.width || 0) * scaleFactor} height={(el.height || 0) * scaleFactor} fill={hatchPatterns.concrete} opacity={0.3} />
                        </>
                      )}
                    </g>
                  )
                case 'line':
                  return <line key={el.id} x1={el.x * scaleFactor} y1={el.y * scaleFactor} x2={(el.x2 || 0) * scaleFactor} y2={(el.y2 || 0) * scaleFactor} stroke={el.stroke || '#000'} strokeWidth={strokeW} />
                case 'circle':
                  return <circle key={el.id} cx={el.x * scaleFactor} cy={el.y * scaleFactor} r={(el.r || 0) * scaleFactor} fill={el.fill || 'none'} stroke={el.stroke || '#000'} strokeWidth={strokeW} />
                case 'path':
                  // d in Metern: auf den Maßstab skalieren, Strichstärke bleibt in Pixeln
                  return <path key={el.id} d={el.d || ''} transform={`scale(${scaleFactor})`} vectorEffect='non-scaling-stroke' fill={el.fill || 'none'} stroke={el.stroke || '#000'} strokeWidth={strokeW} />
                case 'text':
                  return <text key={el.id} x={el.x * scaleFactor} y={el.y * scaleFactor} fontSize={feinerStrich ? 14 : 12} fill={el.fill || '#000'} textAnchor={el.anker ?? 'middle'} style={{ fontFamily: 'var(--schrift)' }}>{el.text}</text>
                default:
                  return null
              }
            })}

            {/* Bemaßungen */}
            {showDimensions && dimensions.map((dim) => (
              <g key={dim.id}>
                {/* Hilfslinien */}
                <line x1={dim.fromX * scaleFactor} y1={dim.fromY * scaleFactor} x2={dim.fromX * scaleFactor + (dim.offsetX || 0) * scaleFactor * 2} y2={dim.fromY * scaleFactor + (dim.offsetY || 0) * scaleFactor * 2} stroke='#94a3b8' strokeWidth='0.5' strokeDasharray='2,2' />
                <line x1={dim.toX * scaleFactor} y1={dim.toY * scaleFactor} x2={dim.toX * scaleFactor + (dim.offsetX || 0) * scaleFactor * 2} y2={dim.toY * scaleFactor + (dim.offsetY || 0) * scaleFactor * 2} stroke='#94a3b8' strokeWidth='0.5' strokeDasharray='2,2' />
                {/* Maßlinie */}
                <line
                  x1={dim.fromX * scaleFactor + (dim.offsetX || 0) * scaleFactor}
                  y1={dim.fromY * scaleFactor + (dim.offsetY || 0) * scaleFactor}
                  x2={dim.toX * scaleFactor + (dim.offsetX || 0) * scaleFactor}
                  y2={dim.toY * scaleFactor + (dim.offsetY || 0) * scaleFactor}
                  stroke='#f59e0b'
                  strokeWidth={2}
                  markerStart='url(#arrow-start)'
                  markerEnd='url(#arrow-end)'
                />
                {/* Maßtext */}
                <text
                  x={((dim.fromX + dim.toX) / 2 + (dim.offsetX || 0)) * scaleFactor}
                  y={((dim.fromY + dim.toY) / 2 + (dim.offsetY || 0)) * scaleFactor - 8}
                  fontSize={scale === '1:50' || scale === '1:25' ? 13 : 11}
                  fill='#f59e0b'
                  fontWeight='bold'
                  textAnchor='middle'
                  dominantBaseline='middle'
                  style={{ textShadow: '0 0 4px white, 0 0 4px white' }}
                >
                  {dim.value}
                </text>
              </g>
            ))}

            {activeView === 'grundriss' && zeichnung && (
              <Zeichenschicht figuren={zeichnung.figuren} werkzeug={zeichnung.werkzeug} massstab={scaleFactor}
                minX={viewBox.minX * scaleFactor} minY={viewBox.minY * scaleFactor} breite={viewBox.width * scaleFactor} hoehe={viewBox.height * scaleFactor}
                onNeu={zeichnung.onNeu} onWerkzeug={zeichnung.onWerkzeug} />
            )}

            {/* Nordpfeil (nur Grundriss) */}
            {/* Mit Nordrichtung zeigt der Pfeil die echte Richtung; ohne bleibt der bisherige Pfeil (alte Projekte unverändert) */}
            {activeView === 'grundriss' && nord != null && <Nordpfeil nordrichtungGrad={nord} x={viewBox.minX * scaleFactor + 30} y={viewBox.minY * scaleFactor + 36} />}
            {activeView === 'grundriss' && nord == null && (
              <g transform={`translate(${(viewBox.minX + 1) * scaleFactor}, ${(viewBox.minY + 1) * scaleFactor})`}>
                <polygon points='0,-15 5,5 -5,5' fill='#ef4444' />
                <text x='0' y='15' fontSize={12} fill='#ef4444' textAnchor='middle' fontWeight='bold'>N</text>
              </g>
            )}

            {/* Schnittlinie A-A (nur Ansicht) */}
            {(activeView === 'ansicht-vorne' || activeView === 'ansicht-hinten' || activeView === 'ansicht-links' || activeView === 'ansicht-seite') && (
              <g>
                <line x1={0} y1={-(model.building.heightM + 1.2) * scaleFactor} x2={model.building.lengthM * scaleFactor} y2={-(model.building.heightM + 1.2) * scaleFactor} stroke='#dc2626' strokeWidth='1.5' strokeDasharray='8,4' />
                <text x={model.building.lengthM / 2 * scaleFactor} y={-(model.building.heightM + 1.6) * scaleFactor} fontSize={12} fill='#dc2626' textAnchor='middle' fontWeight='bold'>A</text>
                <text x={model.building.lengthM / 2 * scaleFactor - 10} y={-(model.building.heightM + 1.6) * scaleFactor} fontSize={12} fill='#dc2626' textAnchor='end' fontWeight='bold'>A</text>
              </g>
            )}
          </svg>

          {/* Legend */}
          {showLegend && (
            <div className='cad-legende px-4 py-3 border-t border-black/5 bg-[#fafafa]' data-testid='plan-legende'>
              <h4 className='text-[10px] font-semibold text-[#424245] uppercase mb-2'>Legende</h4>
              <div className='flex flex-wrap gap-3'>
                <div className='flex items-center gap-1.5'>
                  <div className='w-4 h-4 border border-[#475569] bg-[#e2e8f0]' style={{ backgroundImage: 'repeating-linear-gradient(45deg, transparent, transparent 2px, #94a3b8 2px, #94a3b8 3px)' }} />
                  <span className='text-[10px] text-[#424245]'>Gebäude / Beton</span>
                </div>
                <div className='flex items-center gap-1.5'>
                  <div className='w-4 h-4 border-2 border-[#3b82f6] bg-transparent' />
                  <span className='text-[10px] text-[#424245]'>Gerüst</span>
                </div>
                <div className='flex items-center gap-1.5'>
                  <div className='w-4 h-0.5 bg-[#f59e0b]' />
                  <span className='text-[10px] text-[#424245]'>Bemaßung</span>
                </div>
                <div className='flex items-center gap-1.5'>
                  <div className='w-4 h-4 border border-dashed border-[#64748b]' />
                  <span className='text-[10px] text-[#424245]'>Achse</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
