'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

interface Verkauf {
  id: string
  nummer: string
  status: 'entwurf' | 'abrechnung' | 'abgerechnet'
  verkaufsdatum: string
  brutto: number | string
  invoice_number: string | null
  positions: { bezeichnung?: string; menge?: number }[] | null
}

const STATUS: Record<Verkauf['status'], string> = { entwurf: 'Entwurf', abrechnung: 'Wird abgerechnet', abgerechnet: 'Abgerechnet' }
const eur = (n: number | string) => Number(n || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
const datum = (d: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('de-DE') : '–')

/** Materialverkäufe eines Kunden (Materialkunden haben statt Projekten Verkäufe, Rechnungen und Zahlungen). */
export default function KundenMaterialverkaeufe({ customerId }: { customerId: string }) {
  const [liste, setListe] = useState<Verkauf[] | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)

  useEffect(() => {
    let aktiv = true
    fetch(`/api/materialverkauf?kunde=${customerId}`)
      .then((r) => r.json())
      .then((j) => {
        if (!aktiv) return
        if (j.success) setListe(j.verkaeufe)
        else setFehler(j.error || 'Die Materialverkäufe konnten nicht geladen werden.')
      })
      .catch(() => aktiv && setFehler('Die Materialverkäufe konnten nicht geladen werden.'))
    return () => { aktiv = false }
  }, [customerId])

  return (
    <div className="bg-white border border-black/10 p-4 space-y-3" data-testid="kunde-materialverkaeufe">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-[#1d1d1f]">Materialverkäufe</h2>
        <Link href="/lager" className="text-xs text-[#d9622b] underline">Neuer Verkauf im Lager</Link>
      </div>
      {fehler && <p className="text-sm text-red-700">{fehler}</p>}
      {!fehler && liste === null && <p className="text-sm text-[#86868b]">Lädt …</p>}
      {liste && liste.length === 0 && <p className="text-sm text-[#86868b]">Noch kein Materialverkauf an diesen Kunden.</p>}
      {liste && liste.length > 0 && (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-[#86868b]"><th className="py-1">Nr.</th><th>Datum</th><th>Material</th><th>Status</th><th>Rechnung</th><th className="text-right">Brutto</th></tr>
          </thead>
          <tbody>
            {liste.map((v) => (
              <tr key={v.id} className="border-t border-black/5">
                <td className="py-1.5">{v.nummer}</td>
                <td>{datum(v.verkaufsdatum)}</td>
                <td className="max-w-[260px] truncate">{(v.positions ?? []).map((p) => `${p.menge ?? ''}× ${p.bezeichnung ?? ''}`).join(', ') || '–'}</td>
                <td>{STATUS[v.status] ?? v.status}</td>
                <td>{v.invoice_number ?? '–'}</td>
                <td className="text-right">{eur(v.brutto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
