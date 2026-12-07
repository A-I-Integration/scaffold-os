'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { artLabel, restText, VORLAUF_TAGE } from '@/lib/genehmigungen'

// ============================================================
// SCAFFOLD OS – Genehmigungen: alle Genehmigungen laufender Baustellen, die bald ablaufen oder abgelaufen sind.
// Reine Übersicht über die vorhandene Schnittstelle (dieselbe wie die Karte auf der Übersicht).
// Angelegt, verlängert und erledigt wird weiterhin im Kundenordner der Baustelle, Reiter „Genehmigungen“.
// ============================================================

interface Eintrag { id: string; project_id: string; art: string; behoerde: string | null; gueltig_bis: string; status: 'bald' | 'abgelaufen'; tage: number; baustelle: string; adresse: string | null; customer_id: string | null }
const de = (d: string) => d.split('-').reverse().join('.')

export default function GenehmigungenSeite() {
  const router = useRouter()
  const [liste, setListe] = useState<Eintrag[] | null>(null)
  const [fehler, setFehler] = useState('')
  useEffect(() => {
    fetch('/api/genehmigungen?faellig=1', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (j.success) setListe(j.genehmigungen || []); else setFehler(j.error || 'Die Genehmigungen konnten nicht geladen werden.') })
      .catch(() => setFehler('Die Genehmigungen konnten nicht geladen werden.'))
  }, [])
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
      <p className="mb-4 text-sm text-slate-600">Genehmigungen laufender Baustellen, die abgelaufen sind oder in den nächsten {VORLAUF_TAGE} Tagen ablaufen. Ein Klick öffnet die Baustelle im Kundenordner, Reiter „Genehmigungen“ – dort wird verlängert oder erledigt.</p>
      {fehler && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{fehler}</div>}
      {!fehler && liste === null && <p className="text-sm text-slate-500">Lade…</p>}
      {liste && liste.length === 0 && <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900" data-testid="genehmigungen-leer">Zurzeit läuft keine Genehmigung ab.</div>}
      {abgelaufen.length > 0 && <section className="mb-5"><h2 className="mb-2 font-semibold">Abgelaufen ({abgelaufen.length})</h2><ul className="space-y-1.5">{abgelaufen.map(zeile)}</ul></section>}
      {bald.length > 0 && <section><h2 className="mb-2 font-semibold">Läuft bald ab ({bald.length})</h2><ul className="space-y-1.5">{bald.map(zeile)}</ul></section>}
    </main>
  )
}
