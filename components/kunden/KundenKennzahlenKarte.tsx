'use client'

import { useEffect, useMemo, useState } from 'react'
import { berechneKundenKennzahlen, type Kennzahlen, type KennzahlRechnung, type Zahlung } from '@/lib/kunden-kennzahlen'

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const MAX_IDS = 200

/** Kennzahlen eines Kunden aus seinen Rechnungen: Umsatz, offene und überfällige Forderungen, Mahnungen, Ø Zahlungsdauer. */
export default function KundenKennzahlenKarte({ rechnungen, bereit, onKennzahlen }: { rechnungen: KennzahlRechnung[]; bereit: boolean; onKennzahlen?: (k: Kennzahlen) => void }) {
  const [zahlungen, setZahlungen] = useState<Zahlung[] | null>(null)
  const bezahlteIds = useMemo(() => rechnungen.filter((r) => r.status === 'bezahlt' && r.invoice_type !== 'gutschrift' && r.id).map((r) => String(r.id)).slice(0, MAX_IDS), [rechnungen])
  const idKey = bezahlteIds.join(',')

  useEffect(() => {
    if (!bereit || bezahlteIds.length === 0) { Promise.resolve().then(() => setZahlungen(bezahlteIds.length === 0 ? [] : null)); return }
    let aktiv = true
    fetch(`/api/invoice-payments?invoice_ids=${idKey}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((j) => { if (aktiv) setZahlungen(j?.success && Array.isArray(j.payments) ? j.payments : null) })
      .catch(() => { if (aktiv) setZahlungen(null) })
    return () => { aktiv = false }
  }, [bereit, idKey, bezahlteIds.length])

  const k = useMemo(() => berechneKundenKennzahlen(rechnungen, zahlungen), [rechnungen, zahlungen])
  useEffect(() => { if (bereit && onKennzahlen) onKennzahlen(k) }, [bereit, k, onKennzahlen])
  if (!bereit) return null
  const kachel = (titel: string, wert: string, testid: string, rot = false, unter?: string) => (
    <div className="border border-black/10 bg-white px-3 py-2" data-testid={testid}>
      <div className="text-[11px] text-[#86868b]">{titel}</div>
      <div className={`text-sm font-semibold tabular-nums ${rot ? 'text-red-600' : 'text-[#1d1d1f]'}`}>{wert}</div>
      {unter && <div className="text-[10px] text-[#86868b]">{unter}</div>}
    </div>
  )
  return (
    <div className="bg-white border border-[#b8b8b8] p-3 space-y-2" data-testid="kunden-kennzahlen">
      <h3 className="text-sm font-semibold text-[#1d1d1f]">Kennzahlen</h3>
      {k.rechnungen === 0 ? <p className="text-xs text-[#86868b]">Noch keine Rechnungen für diesen Kunden.</p> : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {kachel('Rechnungsumsatz netto', eur(k.umsatzNetto), 'kz-umsatz', false, `${k.rechnungen} Rechnung${k.rechnungen === 1 ? '' : 'en'}`)}
            {kachel('Offen (brutto)', eur(k.offen), 'kz-offen')}
            {kachel('Davon überfällig', eur(k.ueberfaellig), 'kz-ueberfaellig', k.ueberfaellig > 0)}
            {kachel('Ø Zahlungsdauer', k.zahlungsdauerTage === null ? '–' : `${k.zahlungsdauerTage} Tage`, 'kz-zahlungsdauer', false, k.zahlungsdauerTage === null ? 'keine Zahlungsdaten' : `aus ${k.zahlungsdauerBasis} bezahlten Rechnung${k.zahlungsdauerBasis === 1 ? '' : 'en'}`)}
            {kachel('Mahnungen', String(k.mahnungen), 'kz-mahnungen', k.mahnungen > 0, 'Rechnungen mit Mahnstufe')}
          </div>
          {k.jahre.length > 0 && (
            <p className="text-[11px] text-[#86868b]" data-testid="kz-jahre">Umsatz netto je Jahr: {k.jahre.map((j) => `${j.jahr}: ${eur(j.netto)}`).join(' · ')}</p>
          )}
          <p className="text-[10px] text-[#86868b]">Umsatz laut Rechnungen (ohne Stornos, Gutschriften abgezogen). Der Deckungsbeitrag steht weiter unten.</p>
        </>
      )}
    </div>
  )
}
