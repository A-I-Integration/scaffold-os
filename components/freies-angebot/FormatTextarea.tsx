'use client'

import { useRef } from 'react'
import { FARBEN, FARB_NAMEN, fuegeEin, umschliesse, type Farbe, type Format } from '@/lib/rich-text'

// Textfeld mit Knöpfen für fett, kursiv, unterstrichen und Farbe sowie optional einer Auswahl an Textbausteinen.
// Der Text bleibt einfacher Text mit Markierungen ([b]…[/b] usw.), siehe lib/rich-text.ts. Im PDF und auf der Kundenseite wird er formatiert.

export interface Baustein { id: string; titel: string; text: string }

const knopf = 'rounded border border-slate-300 bg-white px-2 py-0.5 text-xs hover:bg-slate-50'

export default function FormatTextarea({ value, onChange, rows, maxLength, className, bausteine = [], testId }: {
  value: string
  onChange: (neu: string) => void
  rows: number
  maxLength: number
  className: string
  bausteine?: Baustein[]
  testId: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const setzeAuswahl = (start: number, ende: number) => requestAnimationFrame(() => { const t = ref.current; if (t) { t.focus(); t.setSelectionRange(start, ende) } })

  const format = (f: Format) => {
    const t = ref.current
    const a = t?.selectionStart ?? value.length, b = t?.selectionEnd ?? value.length
    const r = umschliesse(value, a, b, f)
    if (r.text.length > maxLength) return
    onChange(r.text); setzeAuswahl(r.start, r.ende)
  }
  const baustein = (id: string) => {
    const b = bausteine.find((x) => x.id === id)
    if (!b) return
    const pos = ref.current?.selectionStart ?? value.length
    const r = fuegeEin(value, pos, b.text)
    if (r.text.length > maxLength) return
    onChange(r.text); setzeAuswahl(r.cursor, r.cursor)
  }

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-1" data-testid={`${testId}-leiste`}>
        <button type="button" className={`${knopf} font-bold`} title="Markierten Text fett" aria-label="Fett" onClick={() => format('b')}>F</button>
        <button type="button" className={`${knopf} italic`} title="Markierten Text kursiv" aria-label="Kursiv" onClick={() => format('i')}>K</button>
        <button type="button" className={`${knopf} underline`} title="Markierten Text unterstrichen" aria-label="Unterstrichen" onClick={() => format('u')}>U</button>
        {(Object.keys(FARBEN) as Farbe[]).map((f) => (
          <button key={f} type="button" className={knopf} title={`Markierten Text ${FARB_NAMEN[f]}`} aria-label={`Farbe ${FARB_NAMEN[f]}`} onClick={() => format(f)}>
            <span className="inline-block h-3 w-3 rounded-sm align-middle" style={{ backgroundColor: `rgb(${FARBEN[f].join(',')})` }} />
          </button>
        ))}
        {bausteine.length > 0 && (
          <select className="ml-2 rounded border border-slate-300 bg-white px-1 py-0.5 text-xs" value="" aria-label="Textbaustein einfügen" data-testid={`${testId}-baustein`} onChange={(e) => { baustein(e.target.value); e.target.value = '' }}>
            <option value="">Textbaustein einfügen …</option>
            {bausteine.map((b) => <option key={b.id} value={b.id}>{b.titel}</option>)}
          </select>
        )}
      </div>
      <textarea ref={ref} rows={rows} className={className} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
      <p className="mt-0.5 text-[11px] text-slate-500">Text markieren und F, K, U oder eine Farbe anklicken. Im PDF erscheint er formatiert.</p>
    </div>
  )
}
