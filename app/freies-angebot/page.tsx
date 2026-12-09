'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { STATUS_TEXT, type AngebotStatus } from '@/lib/freies-angebot'

// ============================================================
// SCAFFOLD OS – Freie Angebote: Übersicht. Ein freies Angebot braucht kein Aufmaß: Positionen werden frei geschrieben
// (z. B. Pauschale für Auf- und Abbau, Miete nach der Grundstandzeit als Eventualposition).
// ============================================================

interface Zeile { id: string; nummer: string; objekt: string | null; datum: string; netto: number | string; status: AngebotStatus; versendet_am: string | null; customers: { name: string } | null; projects: { name: string } | null }
const FARBE: Record<AngebotStatus, string> = { entwurf: 'bg-slate-100 text-slate-700', versendet: 'bg-blue-100 text-blue-800', angenommen: 'bg-green-100 text-green-800', abgelehnt: 'bg-red-100 text-red-700' }
const tag = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`

export default function FreieAngeboteSeite() {
  const router = useRouter()
  const [liste, setListe] = useState<Zeile[] | null>(null)
  const [fehler, setFehler] = useState('')
  const [suche, setSuche] = useState('')
  useEffect(() => {
    fetch('/api/freie-angebote', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (j.success) setListe(j.angebote); else setFehler(j.error || 'Die Angebote konnten nicht geladen werden.') })
      .catch(() => setFehler('Die Angebote konnten nicht geladen werden.'))
  }, [])
  const gefiltert = useMemo(() => {
    const s = suche.trim().toLowerCase()
    return (liste || []).filter((a) => !s || [a.nummer, a.objekt, a.customers?.name, a.projects?.name].some((t) => (t || '').toLowerCase().includes(s)))
  }, [liste, suche])

  return (
    <main className="mx-auto max-w-6xl p-4 text-slate-900">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold">Freies Angebot</h1>
          <p className="text-sm text-slate-600">Angebot ohne Aufmaß: Positionen frei schreiben, zum Beispiel eine Pauschale für Auf- und Abbau und die Miete nach der Grundstandzeit.</p>
        </div>
        <Link href="/freies-angebot/neu" className="rounded-md bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d9480f]" data-testid="fa-neu">Neues Angebot</Link>
      </div>
      {fehler && <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{fehler}</div>}
      <input className="mb-3 w-full max-w-sm rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" placeholder="Suchen: Nummer, Kunde, Objekt" value={suche} onChange={(e) => setSuche(e.target.value)} aria-label="Angebote durchsuchen" />
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm" data-testid="fa-liste">
          <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="px-4 py-2">Nummer</th><th className="px-2 py-2">Datum</th><th className="px-2 py-2">Kunde</th><th className="px-2 py-2">Objekt / Baustelle</th><th className="px-2 py-2 text-right">Netto</th><th className="px-4 py-2">Stand</th><th className="px-2 py-2"></th></tr></thead>
          <tbody>
            {liste === null && !fehler && <tr><td colSpan={7} className="px-4 py-3 text-slate-500">Lade Angebote …</td></tr>}
            {liste !== null && gefiltert.length === 0 && <tr><td colSpan={7} className="px-4 py-3 text-slate-500">{liste.length ? 'Kein Angebot passt zur Suche.' : 'Noch kein freies Angebot angelegt.'}</td></tr>}
            {gefiltert.map((a) => (
              <tr key={a.id} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => router.push(`/freies-angebot/${a.id}`)} data-testid="fa-zeile-liste">
                <td className="px-4 py-2"><Link href={`/freies-angebot/${a.id}`} className="font-medium text-blue-700 underline" style={{ color: '#1d4ed8' }} onClick={(e) => e.stopPropagation()}>{a.nummer}</Link></td>
                <td className="px-2 py-2 whitespace-nowrap">{tag(a.datum)}</td>
                <td className="px-2 py-2">{a.customers?.name || <span className="text-slate-400">ohne Kunde</span>}</td>
                <td className="px-2 py-2">{a.objekt || a.projects?.name || ''}{a.projects?.name && a.objekt ? <span className="block text-xs text-slate-500">Baustelle: {a.projects.name}</span> : null}</td>
                <td className="px-2 py-2 text-right whitespace-nowrap">{Number(a.netto).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</td>
                <td className="px-4 py-2"><span className={`rounded px-2 py-0.5 text-xs ${FARBE[a.status]}`}>{STATUS_TEXT[a.status]}</span>{a.versendet_am && <span className="ml-2 text-xs text-slate-500">{tag(a.versendet_am.slice(0, 10))}</span>}</td>
                <td className="px-2 py-2 text-right"><Link href={`/freies-angebot/${a.id}`} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 hover:bg-slate-50" onClick={(e) => e.stopPropagation()} data-testid="fa-oeffnen">Öffnen</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}
