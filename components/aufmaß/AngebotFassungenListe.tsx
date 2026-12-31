'use client'

import { useState } from 'react'
import { datumDe } from '@/lib/angebot-haltefrist'
import { PREISBASIS_TEXT } from '@/lib/angebot-aus-projekt'
import { vergleicheAngebote, type AngebotFassung } from '@/lib/angebot-fassungen'

const eur = (n: number) => (Number(n) || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const vorz = (n: number) => (n > 0 ? '+' : '') + eur(n)

/** Versendete Fassungen des Angebots und der Vergleich einer Fassung mit dem aktuellen Stand. */
export default function AngebotFassungenListe({ fassungen, aktuell }: { fassungen: AngebotFassung[]; aktuell: AngebotFassung }) {
  const [offen, setOffen] = useState(false)
  const [nr, setNr] = useState<number | null>(null)
  if (fassungen.length === 0) return null
  const gewaehlt = fassungen.find((f) => f.nr === nr) ?? fassungen[0]
  const v = vergleicheAngebote(gewaehlt, aktuell)
  return (
    <div className='mt-2 text-[12.5px]' data-testid='angebot-fassungen'>
      <button type='button' className='underline text-slate-700' onClick={() => setOffen((o) => !o)} data-testid='fassungen-oeffnen'>
        {offen ? 'Fassungen ausblenden' : `Fassungen (${fassungen.length}) und Vergleich`}
      </button>
      {offen && (
        <div className='mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3'>
          <ul className='space-y-0.5' data-testid='fassungen-liste'>
            {[...fassungen].reverse().map((f) => (
              <li key={f.nr}><b>Fassung {f.nr}</b> · {f.am ? datumDe(f.am) : '–'}{f.weg ? ` · ${f.weg}` : ''} · {eur(f.netto)} netto{f.preisbasis in PREISBASIS_TEXT ? ` · ${PREISBASIS_TEXT[f.preisbasis as keyof typeof PREISBASIS_TEXT]}` : ''}</li>
            ))}
          </ul>
          <label className='flex flex-wrap items-center gap-2'>
            Aktueller Stand im Vergleich zu
            <select className='h-8 rounded border border-slate-300 bg-white px-2' value={gewaehlt.nr} onChange={(e) => setNr(Number(e.target.value))} data-testid='fassung-vergleich-wahl'>
              {fassungen.map((f) => <option key={f.nr} value={f.nr}>Fassung {f.nr} ({f.am ? datumDe(f.am) : '–'})</option>)}
            </select>
          </label>
          {v.unveraendert ? (
            <p data-testid='fassung-unveraendert'>Das Angebot ist unverändert gegenüber Fassung {gewaehlt.nr}.</p>
          ) : (
            <table className='w-full text-left' data-testid='fassung-vergleich'>
              <thead><tr className='text-slate-500'><th className='font-normal'>Posten</th><th className='text-right font-normal'>Fassung {gewaehlt.nr}</th><th className='text-right font-normal'>Aktuell</th><th className='text-right font-normal'>Unterschied</th></tr></thead>
              <tbody>
                {v.zeilen.map((z) => (
                  <tr key={z.schluessel} className={z.differenz !== 0 ? 'font-semibold text-slate-900' : 'text-slate-600'}>
                    <td>{z.text}</td><td className='text-right'>{eur(z.alt)}</td><td className='text-right'>{eur(z.neu)}</td><td className='text-right'>{z.differenz === 0 ? '–' : vorz(z.differenz)}</td>
                  </tr>
                ))}
                <tr className='border-t border-slate-300 font-semibold text-slate-900'>
                  <td>Netto</td><td className='text-right'>{eur(v.nettoAlt)}</td><td className='text-right'>{eur(v.nettoNeu)}</td>
                  <td className='text-right' data-testid='fassung-netto-diff'>{vorz(v.differenz)}{v.prozent !== null ? ` (${v.prozent > 0 ? '+' : ''}${v.prozent.toLocaleString('de-DE')} %)` : ''}</td>
                </tr>
              </tbody>
            </table>
          )}
          <p className='text-[11px] text-slate-500'>Festgehalten werden die Beträge der versendeten Fassung, nicht das PDF.</p>
        </div>
      )}
    </div>
  )
}
