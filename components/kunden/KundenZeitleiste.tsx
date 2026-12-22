'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  baueZeitleiste, filtereZeitleiste, zeitTag, ZEIT_ART_LABEL,
  type ZeitArt, type ZeitFilter, type ZeitMail, type ZeitProjekt, type ZeitRechnung, type ZeitZahlung,
} from '@/lib/kunden-zeitleiste'

const MAX_RECHNUNGEN_ZAHLUNGEN = 60

function datumDe(z: string): string {
  const t = zeitTag(z)
  return t ? t.split('-').reverse().join('.') : ''
}

/** Alle Vorgänge eines Kunden nach Datum: Anfrage, Angebot, Rechnung, Zahlung, Mails */
export default function KundenZeitleiste({ projekte, rechnungen, mails }: { projekte: ZeitProjekt[]; rechnungen: ZeitRechnung[]; mails: ZeitMail[] }) {
  const [filter, setFilter] = useState<ZeitFilter>('alle')
  const [baustelle, setBaustelle] = useState('')
  const [zahlungen, setZahlungen] = useState<ZeitZahlung[]>([])
  const [zahlungFehler, setZahlungFehler] = useState(false)

  const ids = useMemo(
    () => rechnungen.filter((r) => r.invoice_type !== 'gutschrift').slice(0, MAX_RECHNUNGEN_ZAHLUNGEN).map((r) => r.id).join(','),
    [rechnungen],
  )

  useEffect(() => {
    let abgebrochen = false
    Promise.resolve().then(async () => {
      if (!ids) { if (!abgebrochen) { setZahlungen([]); setZahlungFehler(false) } return }
      try {
        const antworten = await Promise.all(ids.split(',').map(async (id) => {
          const res = await fetch(`/api/invoice-payments?invoice_id=${encodeURIComponent(id)}`)
          const json = await res.json()
          if (!json.success) throw new Error('Zahlungen nicht ladbar')
          return (json.payments ?? []) as ZeitZahlung[]
        }))
        if (!abgebrochen) { setZahlungen(antworten.flat()); setZahlungFehler(false) }
      } catch {
        if (!abgebrochen) { setZahlungen([]); setZahlungFehler(true) }
      }
    })
    return () => { abgebrochen = true }
  }, [ids])

  const alle = useMemo(() => baueZeitleiste(projekte, rechnungen, mails, zahlungen), [projekte, rechnungen, mails, zahlungen])
  const baustellen = useMemo(() => Array.from(new Set(alle.map((e) => e.baustelle).filter(Boolean))), [alle])
  const sicht = filtereZeitleiste(alle, filter, baustelle)
  const arten: ZeitFilter[] = ['alle', 'anfrage', 'angebot', 'rechnung', 'zahlung', 'mail']

  return (
    <div className="max-w-3xl space-y-3" data-testid="kunden-zeitleiste">
      <div className="flex flex-wrap items-center gap-2">
        {arten.map((a) => (
          <button key={a} type="button" onClick={() => setFilter(a)} data-testid={`zeit-filter-${a}`}
            className={`px-3 py-1 text-xs border ${filter === a ? 'bg-[#1d1d1f] text-white border-[#1d1d1f]' : 'bg-white text-[#1d1d1f] border-black/10'}`}>
            {a === 'alle' ? 'Alle' : ZEIT_ART_LABEL[a as ZeitArt]}
          </button>
        ))}
        {baustellen.length > 1 && (
          <select value={baustelle} onChange={(e) => setBaustelle(e.target.value)} data-testid="zeit-baustelle" className="ml-auto border border-black/10 bg-white px-2 py-1 text-xs">
            <option value="">Alle Baustellen</option>
            {baustellen.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        )}
      </div>
      {zahlungFehler && <p className="text-xs text-red-600" data-testid="zeit-zahlung-fehler">Die Zahlungen konnten nicht geladen werden. Die übrigen Vorgänge sind vollständig.</p>}
      {sicht.length === 0 ? (
        <p className="text-xs text-[#86868b]" data-testid="zeit-leer">Keine Vorgänge für diese Auswahl.</p>
      ) : (
        <ul className="bg-white border border-black/10 divide-y divide-black/5">
          {sicht.map((e) => (
            <li key={e.id} data-testid="zeit-eintrag" className="px-4 py-2 text-xs flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span className="w-20 shrink-0 text-[#86868b] tabular-nums">{datumDe(e.zeit)}</span>
              <span className="px-1.5 py-0.5 bg-black/5 text-[10px] uppercase tracking-wide">{ZEIT_ART_LABEL[e.art]}</span>
              <span className="font-medium text-[#1d1d1f]">{e.titel}</span>
              {e.detail && <span className="text-[#6e6e73]">{e.detail}</span>}
              {e.baustelle && <span className="text-[#86868b]">· {e.baustelle}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
