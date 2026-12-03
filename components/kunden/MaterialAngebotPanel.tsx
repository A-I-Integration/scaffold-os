'use client'

import { useEffect, useState } from 'react'
import { erzeugeMaterialAngebotPdf, standardGueltigBis } from '@/lib/materialangebot-pdf'
import type { VerkaufPosition } from '@/lib/materialverkauf'

export interface AngebotVerkauf {
  nummer: string
  status: 'entwurf' | 'abrechnung' | 'abgerechnet'
  customer_name: string
  customer_address: string | null
  ansprechpartner: string | null
  verkaufsdatum: string
  tax_rate: number | string
  bemerkung: string | null
  positions: VerkaufPosition[] | null
}

/** Reiter „Angebote“ im Materialverkauf: Angebot als PDF aus den Positionen und Preisen des Verkaufs. */
export default function MaterialAngebotPanel({ verkauf }: { verkauf: AngebotVerkauf }) {
  const heute = new Date().toISOString().slice(0, 10)
  const [gueltigBis, setGueltigBis] = useState(standardGueltigBis(heute))
  const [firma, setFirma] = useState<Record<string, string | null> | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const positionen = verkauf.positions ?? []

  useEffect(() => {
    fetch('/api/company').then((r) => r.json()).then((j) => setFirma(j.company ?? null)).catch(() => setFirma(null))
  }, [])

  const laden = () => {
    setFehler(null)
    try {
      const doc = erzeugeMaterialAngebotPdf({
        nummer: verkauf.nummer, datum: heute, gueltigBis, kundeName: verkauf.customer_name, kundeAdresse: verkauf.customer_address,
        ansprechpartner: verkauf.ansprechpartner, taxRate: Number(verkauf.tax_rate), positions: positionen, bemerkung: verkauf.bemerkung, firma,
      })
      doc.save(`Angebot-${verkauf.nummer}.pdf`)
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Das Angebot konnte nicht erstellt werden.')
    }
  }

  return (
    <div className="bg-white border border-[#b8b8b8] p-4 space-y-3 max-w-xl" data-testid="mv-angebot">
      <h3 className="text-sm font-semibold text-[#1d1d1f]">Angebot zu {verkauf.nummer}</h3>
      <p className="text-xs text-[#86868b]">
        Das Angebot nutzt die Positionen und Preise dieses Materialverkaufs. Es bucht nichts aus dem Lager und erzeugt keine Rechnung.
        {verkauf.status === 'abgerechnet' ? ' Dieser Verkauf ist schon abgerechnet.' : ''}
      </p>
      {positionen.length === 0 && <p className="text-sm text-amber-800">Im Reiter „Materialverkauf“ zuerst Material und Preise eintragen und speichern.</p>}
      <label className="block text-xs text-[#86868b]">Gültig bis
        <input type="date" value={gueltigBis} onChange={(e) => setGueltigBis(e.target.value)} className="block mt-1 border border-[#b8b8b8] px-2 py-1 text-sm" />
      </label>
      {fehler && <p className="text-sm text-red-700">{fehler}</p>}
      <button type="button" onClick={laden} disabled={positionen.length === 0 || !gueltigBis} className="px-3 py-1.5 text-sm text-white bg-[#e8590c] disabled:opacity-50" data-testid="mv-angebot-pdf">Angebot als PDF herunterladen</button>
    </div>
  )
}
