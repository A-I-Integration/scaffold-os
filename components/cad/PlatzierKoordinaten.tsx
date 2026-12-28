'use client'

// Neues Katalogteil an genauen Koordinaten setzen (Art C) – dazu braucht es keinen Klick ins 3D (auch im leeren Gerüst nutzbar).
import { useState } from 'react'

const zahl = (t: string): number | null => { const v = Number(t.trim().replace(',', '.')); return t.trim() !== '' && Number.isFinite(v) ? v : null }

/** Grenzen für die Länge einer Konsole entlang der Wand (m) – nur Eingabeschutz, keine Herstellerangabe */
export const KONSOLE_LAENGE_MIN_M = 0.2
export const KONSOLE_LAENGE_MAX_M = 6

export default function PlatzierKoordinaten({ name, einrasten, onEinrasten, onSetzen, onZu, laenge }: {
  name: string; einrasten: boolean; onEinrasten: (v: boolean) => void; onSetzen: (p: [number, number, number]) => void; onZu: () => void
  /** nur beim Werkzeug „Konsole“: Länge entlang der Wand (m); Vorschläge = Feldlängen des gewählten Systems */
  laenge?: { wertM: number; onAendern: (v: number) => void; vorschlaegeM: number[] }
}) {
  const [w, setW] = useState(['0', '1', '0'])
  const [lt, setLt] = useState(laenge ? String(laenge.wertM).replace('.', ',') : '')
  const lz = zahl(lt)
  const lOk = lz !== null && lz >= KONSOLE_LAENGE_MIN_M && lz <= KONSOLE_LAENGE_MAX_M
  const z = w.map(zahl)
  const ok = z.every((v) => v !== null)
  return (
    <div role='region' aria-label='Teil an Koordinaten setzen' data-testid='platzier-koordinaten' className='flex flex-wrap items-end gap-x-4 gap-y-2 border-b border-black/5 bg-[#f4f1fa] px-4 py-2 text-[13px]'>
      <strong className='self-center'>{name}: Klick ins Modell oder Koordinaten (m)</strong>
      {['x', 'y', 'z'].map((n, i) => (
        <label key={n} className='flex flex-col text-[11px] text-[#6e6e73]'>{n === 'y' ? 'y (Höhe)' : n}
          <input aria-label={`Koordinate ${n}`} value={w[i]} inputMode='decimal' onChange={(e) => setW((a) => a.map((v, j) => (j === i ? e.target.value : v)))}
            className='mt-0.5 w-20 rounded border bg-white px-2 py-1 text-[13px] text-[#1d1d1f]' style={{ borderColor: z[i] === null ? '#e7b4b0' : 'rgba(0,0,0,.15)' }} />
        </label>
      ))}
      {laenge && (
        <label className='flex flex-col text-[11px] text-[#6e6e73]'>Länge entlang der Wand (m)
          <input aria-label='Länge der Konsole' list='konsole-laengen' value={lt} inputMode='decimal'
            onChange={(e) => { setLt(e.target.value); const v = zahl(e.target.value); if (v !== null && v >= KONSOLE_LAENGE_MIN_M && v <= KONSOLE_LAENGE_MAX_M) laenge.onAendern(v) }}
            className='mt-0.5 w-24 rounded border bg-white px-2 py-1 text-[13px] text-[#1d1d1f]' style={{ borderColor: lOk ? 'rgba(0,0,0,.15)' : '#e7b4b0' }} />
          <datalist id='konsole-laengen'>{[0.73, ...laenge.vorschlaegeM].filter((v, i, a) => a.indexOf(v) === i).map((v) => <option key={v} value={String(v).replace('.', ',')} />)}</datalist>
        </label>
      )}
      <label className='flex items-center gap-1.5 text-[12.5px]'><input type='checkbox' checked={einrasten} onChange={(e) => onEinrasten(e.target.checked)} />An Anschlüsse einrasten (bis 15 cm)</label>
      <button type='button' disabled={!ok || (!!laenge && !lOk)} onClick={() => onSetzen(z as [number, number, number])} className='rounded bg-[#0071e3] px-3 py-1.5 text-white disabled:opacity-40'>An Koordinaten setzen</button>
      <button type='button' onClick={onZu} aria-label='Werkzeug beenden' className='ml-auto rounded px-2 py-1 text-[#6e6e73]'>Werkzeug beenden ✕</button>
    </div>
  )
}
