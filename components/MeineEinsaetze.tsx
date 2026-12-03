'use client'

import { useEffect, useState } from 'react'

// ============================================================
// SCAFFOLD OS – Einsätze aus der Disposition (Plan) im Bereich „Deine Tour“ bei Meine Touren
// Heute und die nächsten Tage: Baustelle, Adresse, Zeit, Fahrzeug, Kollegen, Hinweis,
// „Das musst du mitnehmen“ (Material des Einsatzes, abhakbar) und der Knopf „Route in Google Maps“.
// Einsätze, aus denen schon eine Tour entstanden ist (tour_id), zeigt die Tour selbst: sie erscheinen hier nicht doppelt.
// ============================================================

interface Einsatz {
  id: string; art: string; datum: string; tour_id: string | null; start_zeit: string | null; ende_zeit: string | null; status: string
  baustelle: string | null; adresse: string | null; hinweis: string | null; meine_rolle: string | null
  fahrzeuge: string[]; geraete: string[]; kollegen: string[]; material: { name: string; menge: number }[]; aufbauplan: { name: string; url: string } | null
}

const ART: Record<string, string> = { aufbau: 'Aufbau', abbau: 'Abbau', umbau: 'Umbau', lieferung: 'Lieferung', abholung: 'Abholung', service: 'Service', aufmass: 'Aufmaß', sonstiges: 'Sonstiges' }
const ROLLE: Record<string, string> = { fahrer: 'Fahrer', vorarbeiter: 'Vorarbeiter', monteur: 'Monteur' }
const tag = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit' })
const iso = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(d)

function Packliste({ einsatz }: { einsatz: Einsatz }) {
  if (einsatz.art === 'abbau' || einsatz.art === 'abholung') return null
  return (
    <div className="mt-3" data-testid="meine-einsatz-packliste">
      <div className="text-sm font-semibold mb-1.5">📦 Das musst du mitnehmen</div>
      {einsatz.material.length === 0
        ? <p className="text-sm text-[#86868b]">Für diesen Einsatz ist noch kein Material geplant. Frage bei der Disposition nach.</p>
        : (
          <ul className="rounded-xl border border-black/10 bg-white divide-y divide-black/5">
            {einsatz.material.map((m, i) => (
              <li key={`${m.name}-${i}`} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>{m.name}</span><span className="font-semibold tabular-nums">× {m.menge}</span>
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}

function Unterlagen({ einsatz }: { einsatz: Einsatz }) {
  const [busy, setBusy] = useState(false)
  async function materialPdf() {
    setBusy(true)
    try {
      const { erzeugeMaterialliste } = await import('@/lib/export/einsatz-materialliste-pdf')
      const daten = erzeugeMaterialliste(einsatz.material, { baustelle: einsatz.baustelle ?? 'Baustelle', adresse: einsatz.adresse, datum: tag(einsatz.datum), art: ART[einsatz.art] ?? einsatz.art })
      const blob = new Blob([daten as BlobPart], { type: 'application/pdf' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Materialliste-${einsatz.datum}.pdf`; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    } finally { setBusy(false) }
  }
  const knopf = 'flex-1 text-center rounded-xl border border-black/15 bg-white px-3 py-3 text-sm font-semibold'
  return (
    <div className="mt-3" data-testid="meine-einsatz-unterlagen">
      <div className="text-sm font-semibold mb-1.5">📄 Unterlagen (PDF)</div>
      <div className="flex gap-2">
        {einsatz.material.length > 0
          ? <button onClick={materialPdf} disabled={busy} className={knopf} data-testid="meine-einsatz-materialliste-pdf">Materialliste</button>
          : <span className={`${knopf} text-[#86868b] font-normal`}>Materialliste: noch keine</span>}
        {einsatz.aufbauplan
          ? <a href={einsatz.aufbauplan.url} target="_blank" rel="noreferrer" className={knopf} data-testid="meine-einsatz-aufbauplan-pdf">Aufbauplan</a>
          : <span className={`${knopf} text-[#86868b] font-normal`}>Aufbauplan: noch keiner</span>}
      </div>
    </div>
  )
}

export default function MeineEinsaetze({ employeeId, onAnzahl }: { employeeId: string; onAnzahl?: (n: number) => void }) {
  const [liste, setListe] = useState<Einsatz[] | null>(null)
  const [fehler, setFehler] = useState('')

  useEffect(() => {
    let aktiv = true
    const von = iso(new Date()), bis = iso(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
    fetch(`/api/meine-einsaetze?employee_id=${employeeId}&von=${von}&bis=${bis}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (!aktiv) return
        if (j.success) { const l = (j.einsaetze as Einsatz[]).filter((e) => !e.tour_id); setListe(l); setFehler(''); onAnzahl?.(l.length) }
        else setFehler(j.error || 'Einsätze konnten nicht geladen werden.')
      })
      .catch(() => aktiv && setFehler('Einsätze konnten nicht geladen werden.'))
    return () => { aktiv = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeeId])

  if (fehler) return <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-900">{fehler}</div>
  if (!liste || liste.length === 0) return null

  const heute = iso(new Date())
  return (
    <div className="space-y-3" data-testid="meine-einsaetze">
      {liste.map((e) => (
        <article key={e.id} className={`rounded-xl border p-4 ${e.datum === heute ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-black/10'}`} data-testid="meine-einsatz">
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#6e6e73]">{e.datum === heute ? 'Heute' : tag(e.datum)}</span>
            <span className="text-sm font-semibold">{ART[e.art] ?? e.art}{e.start_zeit ? ` · ${e.start_zeit}${e.ende_zeit ? `–${e.ende_zeit}` : ''} Uhr` : ''}</span>
          </div>
          <p className="text-lg font-bold mt-1">📁 {e.baustelle ?? 'Baustelle'}</p>
          <p className="text-sm text-[#424245]">{e.adresse ?? 'Keine Adresse hinterlegt'}</p>
          <div className="text-sm mt-2 space-y-0.5">
            {e.meine_rolle && ROLLE[e.meine_rolle] && <div><span className="text-[#6e6e73]">Deine Rolle: </span><b>{ROLLE[e.meine_rolle]}</b></div>}
            {e.fahrzeuge.length > 0 && <div><span className="text-[#6e6e73]">🚛 Fahrzeug: </span><b>{e.fahrzeuge.join(', ')}</b></div>}
            {e.geraete.length > 0 && <div><span className="text-[#6e6e73]">Gerät: </span>{e.geraete.join(', ')}</div>}
            {e.kollegen.length > 0 && <div><span className="text-[#6e6e73]">Mit dir: </span>{e.kollegen.join(', ')}</div>}
          </div>
          {e.hinweis && <p className="mt-2 text-sm rounded-lg bg-red-50 text-red-800 px-3 py-1">{e.hinweis}</p>}
          <Packliste einsatz={e} />
          {e.adresse && (
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(e.adresse)}&travelmode=driving`} target="_blank" rel="noreferrer"
              className="mt-3 block text-center bg-blue-600 hover:bg-blue-500 text-white rounded-xl px-4 py-3 font-semibold transition" data-testid="meine-einsatz-route">
              🧭 Route in Google Maps öffnen
            </a>
          )}
          <Unterlagen einsatz={e} />
        </article>
      ))}
    </div>
  )
}
