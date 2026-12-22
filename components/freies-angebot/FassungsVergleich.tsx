'use client'

import { useMemo, useState } from 'react'
import { vergleicheFassungen, type VergleichArt } from '@/lib/angebot-vergleich'
import type { FreiePosition } from '@/lib/freies-angebot'

const eur = (cent: number) => (cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const zahl = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 3 })
const LABEL: Record<VergleichArt, string> = { gleich: 'gleich', geaendert: 'geändert', neu: 'neu', entfaellt: 'entfällt' }
const FARBE: Record<VergleichArt, string> = { gleich: 'text-slate-500', geaendert: 'text-amber-800', neu: 'text-emerald-700', entfaellt: 'text-red-700' }

/** Positionsgenauer Vergleich: Stand bei Annahme gegen die jetzigen Positionen */
export default function FassungsVergleich({ alt, neu }: { alt: FreiePosition[]; neu: FreiePosition[] }) {
  const [offen, setOffen] = useState(false)
  const [nurAenderungen, setNurAenderungen] = useState(true)
  const v = useMemo(() => vergleicheFassungen(alt, neu), [alt, neu])
  const zeilen = nurAenderungen ? v.zeilen.filter((z) => z.art !== 'gleich') : v.zeilen
  return (
    <div className="mt-2" data-testid="fa-fassungsvergleich">
      <button type="button" className="rounded border border-amber-400 bg-white px-2 py-1 text-xs hover:bg-amber-100" onClick={() => setOffen((o) => !o)} data-testid="fa-fassungsvergleich-knopf">
        {offen ? 'Vergleich ausblenden' : 'Änderungen im Detail ansehen'}
      </button>
      {offen && (
        <div className="mt-2 space-y-2">
          <p className="text-xs" data-testid="fa-fassungsvergleich-summe">
            {v.anzahl.geaendert} geändert · {v.anzahl.neu} neu · {v.anzahl.entfaellt} entfallen · Netto {eur(v.nettoAltCent)} → {eur(v.nettoNeuCent)}
            {' '}(<strong>{v.differenzCent > 0 ? '+' : ''}{eur(v.differenzCent)}</strong>)
          </p>
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={nurAenderungen} onChange={(e) => setNurAenderungen(e.target.checked)} /> nur Änderungen zeigen</label>
          {zeilen.length === 0 ? <p className="text-xs">Keine Unterschiede bei den Positionen.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs" data-testid="fa-fassungsvergleich-tabelle">
                <thead><tr className="border-b border-amber-300 text-left"><th className="py-1 pr-2 font-medium">Position</th><th className="px-2 font-medium">Stand</th><th className="px-2 font-medium">Bei Annahme</th><th className="px-2 font-medium">Jetzt</th><th className="pl-2 text-right font-medium">Netto Δ</th></tr></thead>
                <tbody>
                  {zeilen.map((z, i) => (
                    <tr key={i} className="border-b border-amber-200 align-top">
                      <td className="py-1 pr-2">{z.text}{z.aenderungen.length > 0 && <span className="block text-slate-500">{z.aenderungen.join(', ')}</span>}</td>
                      <td className={`px-2 font-medium ${FARBE[z.art]}`}>{LABEL[z.art]}</td>
                      <td className="px-2 tabular-nums">{z.alt ? `${zahl(z.alt.menge)} ${z.alt.einheit} × ${zahl(z.alt.ep)} €${z.alt.eventual ? ' (Eventual)' : ''}` : '–'}</td>
                      <td className="px-2 tabular-nums">{z.neu ? `${zahl(z.neu.menge)} ${z.neu.einheit} × ${zahl(z.neu.ep)} €${z.neu.eventual ? ' (Eventual)' : ''}` : '–'}</td>
                      <td className="pl-2 text-right tabular-nums">{z.differenzCent === 0 ? '–' : `${z.differenzCent > 0 ? '+' : ''}${eur(z.differenzCent)}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-slate-600">Die Zuordnung läuft über den Positionstext. Wird ein Text umbenannt, steht die alte Position als „entfällt“ und die neue als „neu“.</p>
        </div>
      )}
    </div>
  )
}
