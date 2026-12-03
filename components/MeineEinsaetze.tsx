'use client'

import { useEffect, useState } from 'react'

// ============================================================
// SCAFFOLD OS – „Meine Einsätze": die Disposition (Plan) für den eingeloggten Mitarbeiter
// Heute und die nächsten Tage: Baustelle mit Adresse (Navigation per Tipp), Zeit, Fahrzeug, Kollegen, Hinweis.
// ============================================================

interface Einsatz {
  id: string; art: string; datum: string; start_zeit: string | null; ende_zeit: string | null; status: string
  baustelle: string | null; adresse: string | null; hinweis: string | null; meine_rolle: string | null
  fahrzeuge: string[]; geraete: string[]; kollegen: string[]
}

const ART: Record<string, string> = { aufbau: 'Aufbau', abbau: 'Abbau', umbau: 'Umbau', lieferung: 'Lieferung', abholung: 'Abholung', service: 'Service', aufmass: 'Aufmaß', sonstiges: 'Sonstiges' }
const ROLLE: Record<string, string> = { fahrer: 'Fahrer', vorarbeiter: 'Vorarbeiter', monteur: 'Monteur' }
const tag = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit' })
const iso = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(d)

export default function MeineEinsaetze({ employeeId }: { employeeId: string }) {
  const [liste, setListe] = useState<Einsatz[] | null>(null)
  const [fehler, setFehler] = useState('')

  useEffect(() => {
    let aktiv = true
    const von = iso(new Date()), bis = iso(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
    fetch(`/api/meine-einsaetze?employee_id=${employeeId}&von=${von}&bis=${bis}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => { if (!aktiv) return; if (j.success) { setListe(j.einsaetze); setFehler('') } else setFehler(j.error || 'Einsätze konnten nicht geladen werden.') })
      .catch(() => aktiv && setFehler('Einsätze konnten nicht geladen werden.'))
    return () => { aktiv = false }
  }, [employeeId])

  if (fehler) return <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-900">{fehler}</div>
  if (!liste) return <div className="text-sm text-[#86868b]" data-testid="meine-einsaetze-laedt">Deine Einsätze werden geladen …</div>
  if (liste.length === 0) return <div className="bg-[#f5f5f7] border border-black/10 rounded-xl p-4 text-sm text-[#6e6e73]" data-testid="meine-einsaetze-leer">In den nächsten 7 Tagen bist du in keinem Einsatz eingeplant.</div>

  const heute = iso(new Date())
  return (
    <section className="space-y-3" data-testid="meine-einsaetze">
      <h2 className="font-semibold">📅 Meine Einsätze (Disposition)</h2>
      {liste.map((e) => (
        <article key={e.id} className={`rounded-xl border p-4 ${e.datum === heute ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-black/10'}`} data-testid="meine-einsatz">
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#6e6e73]">{e.datum === heute ? 'Heute' : tag(e.datum)}</span>
            <span className="text-sm font-semibold">{ART[e.art] ?? e.art}{e.start_zeit ? ` · ${e.start_zeit}${e.ende_zeit ? `–${e.ende_zeit}` : ''} Uhr` : ''}</span>
          </div>
          <p className="text-lg font-bold mt-1">📁 {e.baustelle ?? 'Baustelle'}</p>
          {e.adresse
            ? <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(e.adresse)}`} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-700 underline" data-testid="meine-einsatz-adresse">📍 {e.adresse}</a>
            : <p className="text-sm text-[#86868b]">Keine Adresse hinterlegt</p>}
          <div className="text-sm mt-2 space-y-0.5">
            {e.meine_rolle && ROLLE[e.meine_rolle] && <div><span className="text-[#6e6e73]">Deine Rolle: </span><b>{ROLLE[e.meine_rolle]}</b></div>}
            {e.fahrzeuge.length > 0 && <div><span className="text-[#6e6e73]">Fahrzeug: </span><b>{e.fahrzeuge.join(', ')}</b></div>}
            {e.geraete.length > 0 && <div><span className="text-[#6e6e73]">Gerät: </span>{e.geraete.join(', ')}</div>}
            {e.kollegen.length > 0 && <div><span className="text-[#6e6e73]">Mit dir: </span>{e.kollegen.join(', ')}</div>}
          </div>
          {e.hinweis && <p className="mt-2 text-sm rounded-lg bg-red-50 text-red-800 px-3 py-1">{e.hinweis}</p>}
        </article>
      ))}
    </section>
  )
}
