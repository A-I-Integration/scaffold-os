'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { artLabel, restText, VORLAUF_TAGE, STATUS_TEXT, abrechStand, abrechText, passtFilter, zaehleFilter, summeZuTun, LISTEN_FILTER, type ListenFilter, type GStatus, type GebuehrKurz } from '@/lib/genehmigungen'

// ============================================================
// SCAFFOLD OS – Genehmigungen: alle Genehmigungen laufender Baustellen, die bald ablaufen oder abgelaufen sind.
// Reine Übersicht über die vorhandene Schnittstelle (dieselbe wie die Karte auf der Übersicht).
// Zweite Ansicht „Alle mit Abrechnung“: jede Genehmigung laufender Baustellen mit dem Stand ihrer Gebühr (vorgemerkt, in Rechnung, bezahlt).
// Angelegt, verlängert und erledigt wird weiterhin im Kundenordner der Baustelle, Reiter „Genehmigungen“.
// ============================================================

interface Eintrag { id: string; project_id: string; art: string; behoerde: string | null; gueltig_bis: string; status: 'bald' | 'abgelaufen'; tage: number; baustelle: string; adresse: string | null; customer_id: string | null }
interface Voll extends Omit<Eintrag, 'status'> { status: GStatus; aktenzeichen: string | null; gebuehr: GebuehrKurz | null }
const de = (d: string) => d.split('-').reverse().join('.')
const eur = (n: number) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
const STAND_FARBE: Record<string, string> = { keine: 'text-slate-500', verworfen: 'text-slate-500', offen: 'text-[#8a5a12]', storniert: 'text-[#a02626]', in_rechnung: 'text-[#8a5a12]', bezahlt: 'text-[#2c6e45]' }

export default function GenehmigungenSeite() {
  const router = useRouter()
  const [liste, setListe] = useState<Eintrag[] | null>(null)
  const [fehler, setFehler] = useState('')
  useEffect(() => {
    fetch('/api/genehmigungen?faellig=1', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (j.success) setListe(j.genehmigungen || []); else setFehler(j.error || 'Die Genehmigungen konnten nicht geladen werden.') })
      .catch(() => setFehler('Die Genehmigungen konnten nicht geladen werden.'))
  }, [])
  // Gesamtliste mit Abrechnung (wird erst beim Öffnen der Ansicht geladen)
  const [ansicht, setAnsicht] = useState<'faellig' | 'alle'>('faellig')
  const [alle, setAlle] = useState<{ liste: Voll[]; darfAbrechnen: boolean; gekuerzt: boolean } | null>(null)
  const [alleFehler, setAlleFehler] = useState('')
  const [filter, setFilter] = useState<ListenFilter>('alle')
  const zeigeAlle = () => {
    setAnsicht('alle')
    if (alle) return
    fetch('/api/genehmigungen?alle=1', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (j.success) setAlle({ liste: j.genehmigungen || [], darfAbrechnen: !!j.darfAbrechnen, gekuerzt: !!j.gekuerzt }); else setAlleFehler(j.error || 'Die Genehmigungen konnten nicht geladen werden.') })
      .catch(() => setAlleFehler('Die Genehmigungen konnten nicht geladen werden.'))
  }
  const zahl = alle ? zaehleFilter(alle.liste) : null
  const gefiltert = alle ? alle.liste.filter((g) => passtFilter(g, alle.darfAbrechnen ? filter : 'alle')) : []
  const reiter = (aktiv: boolean) => `rounded-lg px-3 py-1.5 text-sm font-semibold ${aktiv ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`
  const abgelaufen = (liste || []).filter((g) => g.status === 'abgelaufen')
  const bald = (liste || []).filter((g) => g.status === 'bald')

  const zeile = (g: Eintrag) => (
    <li key={g.id}>
      <button type="button" disabled={!g.customer_id} data-testid="genehmigung-zeile"
        onClick={() => g.customer_id && router.push(`/kunden/${g.customer_id}?baustelle=${g.project_id}&tab=genehmigungen`)}
        className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-left text-sm hover:bg-slate-50 disabled:cursor-default disabled:hover:bg-white">
        <span><strong>{g.baustelle}</strong>{g.adresse ? ` · ${g.adresse}` : ''}<span className="block text-slate-600">{artLabel(g.art)}{g.behoerde ? ` (${g.behoerde})` : ''}{!g.customer_id ? ' · Baustelle ist keinem Kunden zugeordnet' : ''}</span></span>
        <span className={g.status === 'abgelaufen' ? 'font-semibold text-[#a02626]' : 'font-semibold text-[#8a5a12]'}>bis {de(g.gueltig_bis)} · {restText(g.tage)}</span>
      </button>
    </li>
  )

  return (
    <main className="mx-auto max-w-4xl p-4">
      <h1 className="mb-1 text-2xl font-semibold">Genehmigungen</h1>
      <p className="mb-4 text-sm text-slate-600">{ansicht === 'faellig' ? `Genehmigungen laufender Baustellen, die abgelaufen sind oder in den nächsten ${VORLAUF_TAGE} Tagen ablaufen.` : 'Alle Genehmigungen laufender Baustellen mit dem Stand ihrer Gebühr: vorgemerkt, in Rechnung oder bezahlt.'} Ein Klick öffnet die Baustelle im Kundenordner, Reiter „Genehmigungen“ – dort wird verlängert, erledigt und die Gebühr zur Abrechnung vorgemerkt.</p>
      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        <button type="button" role="tab" aria-selected={ansicht === 'faellig'} className={reiter(ansicht === 'faellig')} onClick={() => setAnsicht('faellig')} data-testid="genehmigungen-ansicht-faellig">Läuft ab</button>
        <button type="button" role="tab" aria-selected={ansicht === 'alle'} className={reiter(ansicht === 'alle')} onClick={zeigeAlle} data-testid="genehmigungen-ansicht-alle">Alle mit Abrechnung</button>
      </div>
      {ansicht === 'alle' && (
        <section data-testid="genehmigungen-alle">
          {alleFehler && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{alleFehler}</div>}
          {!alleFehler && !alle && <p className="text-sm text-slate-500">Lade…</p>}
          {alle && !alle.darfAbrechnen && <p className="mb-3 text-sm text-slate-600">Der Stand der Abrechnung ist nur für Admin und Disposition sichtbar.</p>}
          {alle && alle.darfAbrechnen && zahl && (
            <>
              <div className="mb-3 flex flex-wrap gap-2">
                {LISTEN_FILTER.map((f) => <button key={f.id} type="button" className={reiter(filter === f.id)} onClick={() => setFilter(f.id)} data-testid={`genehmigungen-filter-${f.id}`}>{f.label} ({zahl[f.id]})</button>)}
              </div>
              {zahl.zu_tun > 0 && <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="genehmigungen-zu-tun">{zahl.zu_tun} {zahl.zu_tun === 1 ? 'Gebühr ist' : 'Gebühren sind'} noch nicht abgerechnet: zusammen {eur(summeZuTun(alle.liste))} netto.</p>}
            </>
          )}
          {alle && alle.gekuerzt && <p className="mb-3 text-sm text-slate-600">Es werden die 500 Genehmigungen mit dem spätesten Ablauf gezeigt.</p>}
          {alle && gefiltert.length === 0 && <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-600" data-testid="genehmigungen-alle-leer">{alle.liste.length === 0 ? 'Für laufende Baustellen ist noch keine Genehmigung erfasst.' : 'Keine Genehmigung mit diesem Stand.'}</div>}
          <ul className="space-y-1.5">
            {gefiltert.map((g) => (
              <li key={g.id}>
                <button type="button" disabled={!g.customer_id} data-testid="genehmigung-zeile-alle"
                  onClick={() => g.customer_id && router.push(`/kunden/${g.customer_id}?baustelle=${g.project_id}&tab=genehmigungen`)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-left text-sm hover:bg-slate-50 disabled:cursor-default disabled:hover:bg-white">
                  <span><strong>{g.baustelle}</strong>{g.adresse ? ` · ${g.adresse}` : ''}<span className="block text-slate-600">{artLabel(g.art)}{g.behoerde ? ` (${g.behoerde})` : ''}{g.aktenzeichen ? ` · Az. ${g.aktenzeichen}` : ''} · bis {de(g.gueltig_bis)} · {STATUS_TEXT[g.status]}</span></span>
                  {alle?.darfAbrechnen && <span className={`text-right font-semibold ${STAND_FARBE[abrechStand(g)]}`} data-testid="genehmigung-abrechnung">{g.gebuehr && abrechStand(g) !== 'keine' ? `${eur(g.gebuehr.netto)} netto · ` : ''}{abrechText(g)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {ansicht === 'faellig' && <>
      {fehler && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{fehler}</div>}
      {!fehler && liste === null && <p className="text-sm text-slate-500">Lade…</p>}
      {liste && liste.length === 0 && <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900" data-testid="genehmigungen-leer">Zurzeit läuft keine Genehmigung ab.</div>}
      {abgelaufen.length > 0 && <section className="mb-5"><h2 className="mb-2 font-semibold">Abgelaufen ({abgelaufen.length})</h2><ul className="space-y-1.5">{abgelaufen.map(zeile)}</ul></section>}
      {bald.length > 0 && <section><h2 className="mb-2 font-semibold">Läuft bald ab ({bald.length})</h2><ul className="space-y-1.5">{bald.map(zeile)}</ul></section>}
      </>}
    </main>
  )
}
