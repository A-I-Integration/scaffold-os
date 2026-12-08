'use client'

// Fassadenansicht im Aufmaß-Cockpit: maßstäbliche Zeichnung einer Fassade mit Fenstern, Türen und Maßketten.
// Die Zeichnung ist bedienbar: Öffnung antippen = wählen, ziehen = seitlich verschieben (rastet auf 5 cm),
// Gesamtlänge oder Höhe antippen = das zugehörige Eingabefeld öffnen. Gerechnet wird in lib/aufmass-oeffnungen.ts.
import { useRef, useState } from 'react'
import { massKette, rasteAbstand, type Oeffnung } from '@/lib/aufmass-oeffnungen'

const B = 1000          // Breite der Zeichnung in Zeichnungseinheiten
const RAND_L = 30, RAND_R = 128, RAND_O = 24, RAND_U = 92
/** größte Höhe der Zeichnung am Bildschirm; breite Bildschirme würden sie sonst bildschirmfüllend machen */
const MAX_HOEHE_PX = 440
const m2 = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function FassadenAnsicht({ laengeM, hoeheM, oeffnungen, gewaehlt, onWaehlen, onVerschieben, onLaenge, onHoehe, pins = [], gewaehlterPin = null, onPin, pinSetzen = false, onPinSetzen }: {
  laengeM: number; hoeheM: number; oeffnungen: Oeffnung[]; gewaehlt: string | null
  onWaehlen: (id: string | null) => void
  /** Öffnung wurde in der Zeichnung an einen neuen Abstand gezogen (schon eingerastet) */
  onVerschieben: (id: string, abstandM: number) => void
  onLaenge: () => void; onHoehe: () => void
  /** Foto-Pins der Fassade (Lage in Metern: von links, über Gelände) */
  pins?: { id: string; xM: number; yM: number; foto: boolean }[]
  gewaehlterPin?: string | null
  onPin?: (id: string) => void
  /** true: der nächste Tipp auf die Wand setzt einen Pin */
  pinSetzen?: boolean
  onPinSetzen?: (xM: number, yM: number) => void
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [zieh, setZieh] = useState<{ id: string; startX: number; startAbstand: number; abstand: number; bewegt: boolean; mProPx: number } | null>(null)
  // Maßstab: die Fassade füllt die Breite; sehr hohe Fassaden werden so verkleinert, dass sie höchstens 520 Einheiten hoch sind
  const s = Math.min((B - RAND_L - RAND_R) / laengeM, 520 / hoeheM)
  const wandB = laengeM * s, wandH = hoeheM * s
  const x0 = RAND_L + (B - RAND_L - RAND_R - wandB) / 2, yBoden = RAND_O + wandH
  const H = yBoden + RAND_U
  const kette = massKette(oeffnungen, laengeM)
  const lageVon = (o: Oeffnung) => (zieh && zieh.id === o.id ? zieh.abstand : o.abstandM)

  return (
    <svg ref={svg} viewBox={`0 0 ${B} ${H}`} className='w-full touch-none select-none rounded-xl border border-black/10 bg-white' style={{ maxHeight: MAX_HOEHE_PX }} role='img' aria-label={`Fassade ${m2(laengeM)} m lang, ${m2(hoeheM)} m hoch, ${oeffnungen.length} Öffnungen`} data-testid='fassaden-ansicht'
      onPointerDown={() => onWaehlen(null)}>
      {/* Gelände und Wand */}
      <line x1={0} y1={yBoden} x2={B} y2={yBoden} stroke='#8a8f98' strokeWidth={2} />
      <rect x={x0} y={RAND_O} width={wandB} height={wandH} fill='#f5f5f7' stroke='#1d1d1f' strokeWidth={2.5} />
      {/* Öffnungen */}
      {oeffnungen.map((o) => {
        const a = lageVon(o)
        const aktiv = gewaehlt === o.id
        const farbe = o.art === 'tuer' ? { f: '#fde7d3', l: '#e8590c' } : { f: '#dbeafe', l: '#2563eb' }
        return (
          <g key={o.id} data-testid={o.art === 'tuer' ? 'ansicht-tuer' : 'ansicht-fenster'} style={{ cursor: 'grab' }}
            onPointerDown={(e) => {
              e.stopPropagation()
              const r = svg.current?.getBoundingClientRect()
              if (!r || r.width === 0) return
              ;(e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId)
              onWaehlen(o.id)
              setZieh({ id: o.id, startX: e.clientX, startAbstand: o.abstandM, abstand: o.abstandM, bewegt: false, mProPx: 1 / (Math.min(r.width / B, r.height / H) * s) })   // die Zeichnung wird eingepasst (kleinerer der beiden Maßstäbe)
            }}
            onPointerMove={(e) => {
              if (!zieh || zieh.id !== o.id) return
              const dx = e.clientX - zieh.startX
              if (!zieh.bewegt && Math.abs(dx) < 6) return
              setZieh({ ...zieh, bewegt: true, abstand: rasteAbstand(zieh.startAbstand + dx * zieh.mProPx, o.breiteM, laengeM) })
            }}
            onPointerUp={() => {
              if (zieh && zieh.id === o.id && zieh.bewegt && Math.abs(zieh.abstand - o.abstandM) > 0.001) onVerschieben(o.id, zieh.abstand)
              setZieh(null)
            }}
            onPointerCancel={() => setZieh(null)}>
            <rect x={x0 + a * s} y={yBoden - (o.bruestungM + o.hoeheM) * s} width={o.breiteM * s} height={o.hoeheM * s} fill={farbe.f} stroke={farbe.l} strokeWidth={aktiv ? 5 : 2} />
            {o.art === 'fenster' && <line x1={x0 + (a + o.breiteM / 2) * s} y1={yBoden - (o.bruestungM + o.hoeheM) * s} x2={x0 + (a + o.breiteM / 2) * s} y2={yBoden - o.bruestungM * s} stroke={farbe.l} strokeWidth={1} />}
            {aktiv && <text x={x0 + (a + o.breiteM / 2) * s} y={yBoden - (o.bruestungM + o.hoeheM) * s - 6} textAnchor='middle' fontSize={15} fontWeight={600} fill={farbe.l}>{m2(o.breiteM)} × {m2(o.hoeheM)}</text>}
          </g>
        )
      })}
      {/* Foto-Pins: nummerierte Marken; mit Foto ein weißer Ring */}
      {pins.map((p, i) => {
        const cx = x0 + p.xM * s, cy = yBoden - p.yM * s, aktiv = gewaehlterPin === p.id
        return (
          <g key={p.id} role='button' tabIndex={0} aria-label={`Pin ${i + 1}`} style={{ cursor: 'pointer' }} data-testid='ansicht-pin'
            onPointerDown={(e) => { e.stopPropagation(); onPin?.(p.id) }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onPin?.(p.id) }}>
            <circle cx={cx} cy={cy} r={aktiv ? 19 : 15} fill='#0f172a' stroke={aktiv ? '#e8590c' : '#ffffff'} strokeWidth={aktiv ? 5 : 2.5} />
            {p.foto && <circle cx={cx + 12} cy={cy - 12} r={6} fill='#16a34a' stroke='#ffffff' strokeWidth={2} />}
            <text x={cx} y={cy + 5.5} textAnchor='middle' fontSize={15} fontWeight={700} fill='#ffffff'>{i + 1}</text>
          </g>
        )
      })}
      {/* Pin setzen: die ganze Wand nimmt den nächsten Tipp an */}
      {pinSetzen && (
        <rect x={x0} y={RAND_O} width={wandB} height={wandH} fill='#e8590c' fillOpacity={0.08} stroke='#e8590c' strokeWidth={3} strokeDasharray='10 8' style={{ cursor: 'crosshair' }} data-testid='ansicht-pin-flaeche'
          onPointerDown={(e) => {
            e.stopPropagation()
            const el = svg.current, m = el?.getScreenCTM()
            if (!el || !m) return
            const pt = el.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY
            const u = pt.matrixTransform(m.inverse())
            onPinSetzen?.(Math.min(laengeM, Math.max(0, (u.x - x0) / s)), Math.min(hoeheM, Math.max(0, (yBoden - u.y) / s)))
          }} />
      )}
      {/* Maßkette unten: Wandstücke und Öffnungen */}
      {kette.map((k, i) => {
        const xa = x0 + k.vonM * s, xb = x0 + k.bisM * s, y = yBoden + 26
        return (
          <g key={i} stroke='#c0392b' fill='#c0392b'>
            <line x1={xa} y1={y} x2={xb} y2={y} strokeWidth={1.2} />
            <line x1={xa} y1={y - 7} x2={xa} y2={y + 7} strokeWidth={1.2} /><line x1={xb} y1={y - 7} x2={xb} y2={y + 7} strokeWidth={1.2} />
            {xb - xa >= 46 && <text x={(xa + xb) / 2} y={y + 20} textAnchor='middle' fontSize={14} stroke='none' fontWeight={k.oeffnung ? 600 : 400}>{m2(k.bisM - k.vonM)}</text>}
          </g>
        )
      })}
      {/* Gesamtlänge (antippen = Länge ändern) */}
      <g role='button' tabIndex={0} aria-label='Länge ändern' style={{ cursor: 'pointer' }} data-testid='ansicht-mass-laenge'
        onPointerDown={(e) => { e.stopPropagation(); onLaenge() }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onLaenge() }}>
        <line x1={x0} y1={yBoden + 62} x2={x0 + wandB} y2={yBoden + 62} stroke='#c0392b' strokeWidth={1.6} />
        <line x1={x0} y1={yBoden + 54} x2={x0} y2={yBoden + 70} stroke='#c0392b' strokeWidth={1.6} /><line x1={x0 + wandB} y1={yBoden + 54} x2={x0 + wandB} y2={yBoden + 70} stroke='#c0392b' strokeWidth={1.6} />
        <rect x={x0 + wandB / 2 - 62} y={yBoden + 66} width={124} height={24} rx={6} fill='#fff' stroke='#c0392b' strokeWidth={1} />
        <text x={x0 + wandB / 2} y={yBoden + 84} textAnchor='middle' fontSize={16} fontWeight={700} fill='#c0392b'>{m2(laengeM)} m</text>
      </g>
      {/* Höhe rechts (antippen = Höhe ändern) */}
      <g role='button' tabIndex={0} aria-label='Höhe ändern' style={{ cursor: 'pointer' }} data-testid='ansicht-mass-hoehe'
        onPointerDown={(e) => { e.stopPropagation(); onHoehe() }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onHoehe() }}>
        <line x1={x0 + wandB + 26} y1={RAND_O} x2={x0 + wandB + 26} y2={yBoden} stroke='#c0392b' strokeWidth={1.6} />
        <line x1={x0 + wandB + 18} y1={RAND_O} x2={x0 + wandB + 34} y2={RAND_O} stroke='#c0392b' strokeWidth={1.6} /><line x1={x0 + wandB + 18} y1={yBoden} x2={x0 + wandB + 34} y2={yBoden} stroke='#c0392b' strokeWidth={1.6} />
        <rect x={x0 + wandB + 34} y={RAND_O + wandH / 2 - 13} width={72} height={26} rx={6} fill='#fff' stroke='#c0392b' strokeWidth={1} />
        <text x={x0 + wandB + 70} y={RAND_O + wandH / 2 + 6} textAnchor='middle' fontSize={15} fontWeight={700} fill='#c0392b'>{m2(hoeheM)} m</text>
      </g>
    </svg>
  )
}
