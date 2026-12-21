'use client'

import { useEffect, useMemo, useState } from 'react'
import { ART_LABEL, STATUS_LABEL } from '@/lib/disposition/konstanten'

// Disposition für Mitarbeiter: nur der Wochenplan, nur lesen.
type Einsatz = {
  id: string; datum: string; art: string; start_zeit: string | null; ende_zeit: string | null; status: string
  projects?: { name?: string; adresse?: string } | null
  team: { name: string; fahrer: boolean }[]
}

const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function montag(d: Date) { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() || 7) - 1)); x.setHours(12, 0, 0, 0); return x }
const uhr = (e: Einsatz) => (e.start_zeit ? e.start_zeit.slice(0, 5) : '') + (e.ende_zeit ? '–' + e.ende_zeit.slice(0, 5) : '')

export default function DispositionPlanLesen() {
  const [wocheStart, setWocheStart] = useState(() => montag(new Date()))
  const [einsaetze, setEinsaetze] = useState<Einsatz[]>([])
  const [fehler, setFehler] = useState('')
  const [laden, setLaden] = useState(true)
  const tage = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(wocheStart); d.setDate(d.getDate() + i); return d }), [wocheStart])
  const start = iso(tage[0]), ende = iso(tage[6])

  useEffect(() => {
    let aktiv = true
    ;(async () => {
      try {
        const r = await fetch(`/api/disposition/plan-lesen?start=${start}&end=${ende}`, { cache: 'no-store' }).then((x) => x.json())
        if (!aktiv) return
        if (!r.success) throw new Error(r.error)
        setEinsaetze(r.einsaetze); setFehler('')
      } catch (e) { if (aktiv) setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen') }
      if (aktiv) setLaden(false)
    })()
    return () => { aktiv = false }
  }, [start, ende])

  const wechsle = (tageDiff: number | null) => { setLaden(true); setWocheStart((d) => { if (tageDiff === null) return montag(new Date()); const n = new Date(d); n.setDate(n.getDate() + tageDiff); return n }) }

  return (
    <div className="min-h-screen bg-[#f5f5f7] p-4 md:p-6">
      <div className="max-w-[1500px] mx-auto">
        <h1 className="text-xl font-bold text-[#1d1d1f] mb-3">Disposition</h1>
        <div className="flex gap-1 border-b border-black/10 mb-4" role="tablist">
          <button role="tab" aria-selected="true" className="px-4 py-2 text-sm font-medium border-b-2 -mb-px border-blue-600 text-blue-700">Plan</button>
        </div>
        {fehler && <div className="mb-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm px-3 py-2" role="alert">{fehler}</div>}
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <button onClick={() => wechsle(-7)} className="px-3 py-1.5 rounded-lg bg-white border text-sm">← Vorherige Woche</button>
          <span className="text-sm font-medium text-[#424245]">{start} – {ende}</span>
          <button onClick={() => wechsle(7)} className="px-3 py-1.5 rounded-lg bg-white border text-sm">Nächste Woche →</button>
          <button onClick={() => wechsle(null)} className="px-3 py-1.5 rounded-lg bg-white border text-sm">Diese Woche</button>
          {laden && <span className="text-xs text-[#86868b]">lädt…</span>}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-7 gap-2" data-testid="dispo-plan-lesen">
          {tage.map((d, i) => {
            const tag = iso(d)
            const liste = einsaetze.filter((e) => e.datum === tag)
            return (
              <div key={tag} className="bg-white rounded-xl border border-black/5 p-2 min-h-[140px]">
                <div className="mb-2 text-sm font-semibold">{WOCHENTAGE[i]} {d.getDate()}.{d.getMonth() + 1}.</div>
                <div className="space-y-2">
                  {liste.map((e) => (
                    <div key={e.id} className="rounded-lg border border-black/10 bg-[#fafafa] p-2 text-xs">
                      <div className="flex justify-between gap-1"><b>{ART_LABEL[e.art] ?? e.art}</b><span className="text-[#6e6e73]">{uhr(e)}</span></div>
                      <div className="text-[#1d1d1f]">{e.projects?.name || 'Baustelle'}</div>
                      {e.projects?.adresse && <div className="text-[#6e6e73]">{e.projects.adresse}</div>}
                      {e.team.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {e.team.map((t, k) => <span key={k} className="px-1.5 py-0.5 rounded bg-white border text-[11px]">{t.name}{t.fahrer ? ' (Fahrer)' : ''}</span>)}
                        </div>
                      )}
                      <div className="mt-1 text-[11px] text-[#6e6e73]">{STATUS_LABEL[e.status] ?? e.status}</div>
                    </div>
                  ))}
                  {liste.length === 0 && !laden && <p className="text-xs text-[#86868b]">Kein Einsatz</p>}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
