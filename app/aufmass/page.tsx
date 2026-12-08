'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus, Ruler, Search } from 'lucide-react'
import { starteNeuesAufmass } from '@/lib/aufmass-projekt-session'
import { cockpitAus } from '@/lib/aufmass-cockpit'

// ============================================================
// SCAFFOLD OS – Aufmaß: Einstieg. Bestehende Aufmaße öffnen im Cockpit (Arbeitsplatz), ein neues beginnt mit „Projekt anlegen“.
// ============================================================

interface Projekt { id: string; name?: string | null; adresse?: string | null; data?: unknown; updated_at?: string | null; created_at?: string | null }
const AKZENT = '#e8590c'
const MAX = 30

export default function AufmassEinstieg() {
  const router = useRouter()
  const [projekte, setProjekte] = useState<Projekt[] | null>(null)
  const [fehler, setFehler] = useState('')
  const [suche, setSuche] = useState('')

  useEffect(() => {
    fetch('/api/projects', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!j?.success) throw new Error(j?.error || 'Die Aufmaße konnten nicht geladen werden.')
      setProjekte(j.projects || [])
    }).catch((e: unknown) => setFehler(e instanceof Error ? e.message : 'Die Aufmaße konnten nicht geladen werden.'))
  }, [])

  const zeilen = useMemo(() => {
    const q = suche.trim().toLowerCase()
    return (projekte ?? [])
      .map((p) => ({ p, c: cockpitAus(p) }))
      .filter(({ c }) => !q || `${c.projekt} ${c.adresse}`.toLowerCase().includes(q))
      .sort((a, b) => String(b.p.updated_at || b.p.created_at || '').localeCompare(String(a.p.updated_at || a.p.created_at || '')))
      .slice(0, MAX)
  }, [projekte, suche])

  function neu() { starteNeuesAufmass(); router.push('/aufmass/schritt1') }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-3 sm:p-4" data-testid="aufmass-einstieg">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-5 py-3 text-white">
        <h1 className="flex items-center gap-2 text-lg font-semibold" style={{ color: '#ffffff' }}><Ruler className="h-5 w-5" style={{ color: AKZENT }} aria-hidden="true" />Aufmaß</h1>
        <button type="button" onClick={neu} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold text-white" style={{ background: AKZENT }} data-testid="aufmass-neu"><Plus className="h-4 w-4" aria-hidden="true" />Neues Aufmaß</button>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]" aria-label="Bestehende Aufmaße">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
          <Search className="h-4 w-4 text-slate-400" aria-hidden="true" />
          <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Aufmaß suchen (Kunde oder Adresse)" className="h-9 flex-1 bg-transparent text-sm text-slate-900 outline-none" data-testid="aufmass-suche" />
        </div>
        {fehler && <p role="alert" className="m-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{fehler}</p>}
        {!fehler && projekte === null && <p className="p-4 text-sm text-slate-500">Aufmaße werden geladen …</p>}
        {projekte !== null && zeilen.length === 0 && <p className="p-4 text-sm text-slate-500" data-testid="aufmass-leer">{suche.trim() ? 'Kein Aufmaß gefunden.' : 'Noch kein Aufmaß vorhanden. Lege mit „Neues Aufmaß“ das erste an.'}</p>}
        <ul className="divide-y divide-slate-100">
          {zeilen.map(({ p, c }) => (
            <li key={p.id}>
              <Link href={`/aufmass/cockpit/${p.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50" data-testid="aufmass-zeile">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-slate-900">{c.projekt || 'Aufmaß ohne Namen'}</span>
                  <span className="block truncate text-xs text-slate-500">{c.adresse || 'Adresse fehlt'}</span>
                </span>
                <span className="shrink-0 text-xs text-slate-600">{c.fertig} von {c.schritte.length} Schritten</span>
              </Link>
            </li>
          ))}
        </ul>
        {projekte !== null && projekte.length > MAX && !suche.trim() && <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Zeigt die {MAX} zuletzt bearbeiteten. Mit der Suche findest du ältere.</p>}
      </section>
    </main>
  )
}
