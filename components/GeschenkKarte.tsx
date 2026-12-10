'use client'

import { useState } from 'react'

// ============================================================
// SCAFFOLD OS – Geschenkkarte im Zugang des Mitarbeiters („Meine Dokumente“)
// Grußtext, Gutscheincode zum Kopieren und – falls hinterlegt – der Gutschein als Datei.
// Oben rechts drei Luftballons in verschiedenen Farben.
// ============================================================

export interface Geschenk { id: string; kategorie?: string; bezeichnung: string; gruss?: string | null; gutschein_code?: string | null; file_name?: string | null }

/** Drei Luftballons (rot, gelb, blau) mit Schnur und Glanzlicht; rein dekorativ. */
export function Luftballons({ className = '' }: { className?: string }) {
  const ballon = (cx: number, cy: number, farbe: string, dunkel: string, schnurEnde: number) => (
    <g>
      <path d={`M${cx} ${cy + 30} C ${cx - 6} ${cy + 48}, ${cx + 6} ${cy + 60}, ${cx} ${schnurEnde}`} stroke="#9ca3af" strokeWidth="1.2" fill="none" />
      <path d={`M${cx - 3} ${cy + 29} L${cx} ${cy + 24} L${cx + 3} ${cy + 29} Z`} fill={dunkel} />
      <ellipse cx={cx} cy={cy} rx="20" ry="25" fill={farbe} />
      <ellipse cx={cx - 7} cy={cy - 9} rx="4.5" ry="8" fill="#ffffff" opacity="0.45" transform={`rotate(-20 ${cx - 7} ${cy - 9})`} />
    </g>
  )
  return (
    <svg viewBox="0 0 130 120" className={className} aria-hidden="true" data-testid="geschenk-luftballons">
      {ballon(30, 42, '#ef4444', '#b91c1c', 112)}
      {ballon(66, 28, '#facc15', '#ca8a04', 106)}
      {ballon(101, 46, '#3b82f6', '#1d4ed8', 114)}
    </svg>
  )
}

export default function GeschenkKarte({ g, oeffne }: { g: Geschenk; oeffne: (id: string, laden: boolean) => void }) {
  const [kopiert, setKopiert] = useState(false)
  const sachbezug = g.kategorie === 'sachbezug'
  async function kopieren() {
    try { await navigator.clipboard.writeText(g.gutschein_code || ''); setKopiert(true); setTimeout(() => setKopiert(false), 2000) } catch { /* Zwischenablage nicht erlaubt: Code steht zum Markieren da */ }
  }
  return (
    <li className="relative overflow-hidden rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-rose-50 p-5 sm:p-6" data-testid={sachbezug ? 'sachbezug-karte' : 'geschenk-karte'}>
      {!sachbezug && <Luftballons className="absolute right-2 top-1 h-24 w-28 sm:h-28 sm:w-32" />}
      <div className={sachbezug ? '' : 'pr-28 sm:pr-36'}>
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">{sachbezug ? 'Dein Sachbezug' : 'Ein Geschenk für dich'}</p>
        <h3 className="mt-1 text-lg font-semibold text-[#1d1d1f]" data-testid="geschenk-titel">{g.bezeichnung}</h3>
      </div>
      {g.gruss && <p className="mt-3 whitespace-pre-line text-sm text-[#424245]" data-testid="geschenk-gruss">{g.gruss}</p>}
      {g.gutschein_code && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-amber-300 bg-white/80 px-4 py-3">
          <div>
            <p className="text-xs text-[#6e6e73]">Gutscheincode</p>
            <p className="select-all font-mono text-base font-semibold tracking-wide text-[#1d1d1f]" data-testid="geschenk-code">{g.gutschein_code}</p>
          </div>
          <button type="button" onClick={kopieren} className="ml-auto rounded-lg bg-[#e8590c] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#d9480f]" data-testid="geschenk-kopieren">{kopiert ? 'Kopiert' : 'Code kopieren'}</button>
        </div>
      )}
      {g.file_name && (
        <div className="mt-3 flex gap-4 text-sm font-medium">
          <button type="button" onClick={() => oeffne(g.id, false)} className="text-[#e8590c] underline">Gutschein ansehen</button>
          <button type="button" onClick={() => oeffne(g.id, true)} className="text-[#e8590c] underline">Herunterladen</button>
        </div>
      )}
    </li>
  )
}
