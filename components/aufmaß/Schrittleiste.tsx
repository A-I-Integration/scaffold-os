'use client'

import Link from 'next/link'
import { Check } from 'lucide-react'
import type { CockpitSchritt } from '@/lib/aufmass-cockpit'

// Runde Schrittleiste des Aufmaßes (Cockpit und alle sechs Schritt-Seiten): erledigt = grünes Häkchen, hervorgehoben = aktueller bzw. nächster Schritt.
const AKZENT = '#e8590c'

export default function Schrittleiste({ schritte, hervor, href, onWahl, kompakt, intern }: { schritte: Pick<CockpitSchritt, 'nr' | 'name' | 'fertig' | 'stand'>[]; hervor: number | null; href?: (nr: number) => string; onWahl?: (nr: number) => void; /** schmale Seiten (Assistent): kleinere Schrift und Abstände */ kompakt?: boolean; /** Schritte, die ohne Seitenwechsel im Cockpit bearbeitet werden: sie rufen onWahl auf, auch wenn href gesetzt ist */ intern?: (nr: number) => boolean }) {
  return (
    <nav aria-label="Schritte" className="overflow-x-auto rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <ol className={`flex items-center ${kompakt ? 'min-w-[560px]' : 'min-w-[720px]'}`}>
        {schritte.map((sch, i) => {
          const inhalt = (
            <>
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${sch.fertig ? 'bg-emerald-500 text-white' : hervor === sch.nr ? 'text-white' : 'bg-slate-200 text-slate-600'}`} style={!sch.fertig && hervor === sch.nr ? { background: AKZENT } : undefined}>{sch.fertig ? <Check className="h-4 w-4" aria-label="erledigt" /> : sch.nr}</span>
              <span className={`whitespace-nowrap ${kompakt ? 'text-xs' : 'text-sm'} ${hervor === sch.nr ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>{sch.name}</span>
            </>
          )
          const klasse = `flex items-center rounded-lg py-1.5 hover:bg-slate-50 ${kompakt ? 'gap-1.5 px-1' : 'gap-2 px-2'}`
          return (
            <li key={sch.nr} className="flex flex-1 items-center" aria-current={hervor === sch.nr ? 'step' : undefined}>
              {href && !intern?.(sch.nr) ? <Link href={href(sch.nr)} title={sch.stand} className={klasse} data-testid="cockpit-schritt">{inhalt}</Link>
                : <button type="button" title={sch.stand} onClick={() => onWahl?.(sch.nr)} className={klasse} data-testid="wizard-schritt">{inhalt}</button>}
              {i < schritte.length - 1 && <span className={`${kompakt ? 'mx-0.5' : 'mx-1'} h-px flex-1 ${sch.fertig ? 'bg-emerald-400' : 'bg-slate-200'}`} aria-hidden="true" />}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
