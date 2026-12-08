'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { STATUS_KURZ, STATUS_REIHE, preisText, zaehleStatus, type Bestellung, type BestellStatus, type LinkZustand } from '@/lib/lieferanten-bestellung'

// ============================================================
// SCAFFOLD OS – Übersicht aller Bestellungen beim Lieferanten über alle laufenden Baustellen
// (Reiter „Lieferantenbestellungen“ auf der Seite Nachunternehmer). Nur lesend:
// angelegt, kopiert und storniert wird an der Baustelle, Reiter „Belege“.
// ============================================================

type Zeile = Bestellung & { zustand: LinkZustand; baustelle: string; adresse: string | null; customer_id: string | null }
const datum = (d?: string | null) => (d ? new Date(d.length <= 10 ? d + 'T00:00:00' : d).toLocaleDateString('de-DE') : '–')
const FARBE: Record<BestellStatus, string> = { angefragt: 'bg-amber-100 text-amber-800', bestaetigt: 'bg-green-100 text-green-800', abgelehnt: 'bg-red-100 text-red-800', storniert: 'bg-slate-100 text-slate-600' }

export default function BestellungenUebersicht() {
  const router = useRouter()
  const [liste, setListe] = useState<Zeile[] | null>(null)
  const [hinweis, setHinweis] = useState('')
  const [fehler, setFehler] = useState('')
  const [filter, setFilter] = useState<BestellStatus | 'alle'>('alle')
  useEffect(() => {
    let aktiv = true
    fetch('/api/lieferanten-bestellungen?alle=1', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (!aktiv) return; if (j.success) { setListe(j.bestellungen || []); setHinweis(j.tabelleFehlt ? j.hinweis : '') } else setFehler(j.error || 'Die Bestellungen konnten nicht geladen werden.') })
      .catch(() => { if (aktiv) setFehler('Die Bestellungen konnten nicht geladen werden.') })
    return () => { aktiv = false }
  }, [])
  const zahl = zaehleStatus(liste || [])
  const sicht = (liste || []).filter((b) => filter === 'alle' || b.status === filter)
  const reiter = (an: boolean) => `rounded-lg px-3 py-1.5 text-sm font-semibold ${an ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`

  return (
    <section data-testid="bestellungen-uebersicht">
      <p className="mb-3 text-sm text-[#86868b]">Alle Bestellungen von Fremdgeräten auf laufenden Baustellen. Ein Klick öffnet die Baustelle im Reiter „Belege“ – dort wird bestellt, der Link kopiert und storniert.</p>
      {fehler && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{fehler}</p>}
      {hinweis && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{hinweis}</p>}
      {!fehler && liste === null && <p className="text-sm text-[#86868b]">Lade…</p>}
      {liste && !hinweis && (
        <div className="mb-3 flex flex-wrap gap-2">
          <button type="button" className={reiter(filter === 'alle')} onClick={() => setFilter('alle')} data-testid="bestellungen-filter-alle">Alle ({liste.length})</button>
          {STATUS_REIHE.map((s) => <button key={s} type="button" className={reiter(filter === s)} onClick={() => setFilter(s)} data-testid={`bestellungen-filter-${s}`}>{STATUS_KURZ[s]} ({zahl[s]})</button>)}
        </div>
      )}
      {liste && !hinweis && sicht.length === 0 && <p className="rounded-xl border border-black/10 bg-white p-4 text-sm text-[#86868b]" data-testid="bestellungen-leer">{liste.length === 0 ? 'Für laufende Baustellen gibt es noch keine Bestellung.' : 'Keine Bestellung mit diesem Stand.'}</p>}
      <ul className="space-y-1.5">
        {sicht.map((b) => (
          <li key={b.id}>
            <button type="button" disabled={!b.customer_id} data-testid="bestellungen-zeile"
              onClick={() => b.customer_id && router.push(`/kunden/${b.customer_id}?baustelle=${b.project_id}&tab=belege`)}
              className="flex w-full flex-wrap items-start justify-between gap-2 rounded-xl border border-black/10 bg-white px-4 py-3 text-left text-sm hover:bg-black/[0.02] disabled:cursor-default disabled:hover:bg-white">
              <span>
                <strong className="text-[#1d1d1f]">{b.menge} × {b.geraet}</strong> <span className="text-[#86868b]">· {b.lieferant}</span>
                <span className="block text-[#424245]">{b.baustelle}{b.adresse ? ` · ${b.adresse}` : ''}{!b.customer_id ? ' · Baustelle ist keinem Kunden zugeordnet' : ''}</span>
                <span className="block text-[12px] text-[#86868b]">
                  {b.status === 'bestaetigt' ? `Liefertermin ${datum(b.liefertermin)}${b.geraete_nr ? ` · Gerät ${b.geraete_nr}` : ''} · ${preisText(b)}` : `Wunsch: ab ${datum(b.wunsch_von)}${b.wunsch_bis ? ` bis ${datum(b.wunsch_bis)}` : ''}`}
                  {b.status === 'abgelehnt' && b.antwort_hinweis ? ` · ${b.antwort_hinweis}` : ''}
                  {b.status === 'angefragt' && b.zustand === 'abgelaufen' ? ' · Link abgelaufen' : ''}
                </span>
              </span>
              <span className={`rounded px-2 py-0.5 text-xs ${FARBE[b.status]}`}>{STATUS_KURZ[b.status]}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
