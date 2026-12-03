'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

// ============================================================
// SCAFFOLD OS – Tagesplan (Vollbild für den Monitor im Betrieb)
// Zeigt heute und morgen aus Disposition → Plan: Reihenfolge, Baustelle, Fahrzeuge, Mitarbeiter.
// Aktualisiert sich selbst; ohne Menü und ohne Eingaben.
// ============================================================

interface Eintrag {
  id: string; art: string; start_zeit: string | null; ende_zeit: string | null; status: string
  baustelle: string | null; adresse: string | null; hinweis: string | null
  fahrzeuge: string[]; geraete: string[]; mitarbeiter: { name: string; rolle: string | null }[]
}

const ART: Record<string, string> = { aufbau: 'Aufbau', abbau: 'Abbau', umbau: 'Umbau', lieferung: 'Lieferung', abholung: 'Abholung', service: 'Service', aufmass: 'Aufmaß', sonstiges: 'Sonstiges' }
const ROLLE: Record<string, string> = { fahrer: 'Fahrer', vorarbeiter: 'Vorarbeiter' }
const iso = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(d)
const tagText = (datum: string) => new Date(datum + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })

export default function TagesplanSeite() {
  const [heute, setHeute] = useState(() => iso(new Date()))
  const [tage, setTage] = useState<{ datum: string; einsaetze: Eintrag[] }[] | null>(null)
  const [fehler, setFehler] = useState('')
  const [uhr, setUhr] = useState(() => new Date())

  const laden = useCallback(async () => {
    const h = iso(new Date())
    setHeute(h)
    const morgen = iso(new Date(Date.now() + 24 * 60 * 60 * 1000))
    try {
      const [a, b] = await Promise.all([h, morgen].map((d) => fetch(`/api/tagesplan?datum=${d}`, { cache: 'no-store' }).then((r) => r.json())))
      if (!a.success) throw new Error(a.error || 'Fehler')
      setTage([{ datum: h, einsaetze: a.einsaetze }, { datum: morgen, einsaetze: b.success ? b.einsaetze : [] }])
      setFehler('')
    } catch {
      setFehler('Keine Verbindung – letzter Stand bleibt sichtbar. Es wird weiter versucht.')
    }
  }, [])

  useEffect(() => {
    laden()
    const a = setInterval(laden, 60_000)
    const u = setInterval(() => setUhr(new Date()), 15_000)
    return () => { clearInterval(a); clearInterval(u) }
  }, [laden])

  async function abmelden() {
    await createClient().auth.signOut()
    window.location.href = '/login'
  }

  return (
    <main className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] px-8 py-6" data-testid="tagesplan">
      <header className="flex items-baseline justify-between mb-6">
        <h1 className="text-4xl font-bold">Tagesplan</h1>
        <div className="text-3xl font-semibold tabular-nums">{uhr.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr</div>
      </header>
      {fehler && <div className="mb-4 rounded-xl bg-amber-100 text-amber-900 px-4 py-2 text-lg">{fehler}</div>}
      {!tage && !fehler && <p className="text-2xl text-[#6e6e73]" data-testid="tagesplan-laedt">Tagesplan wird geladen …</p>}
      {tage?.map((t, i) => (
        <section key={t.datum} className={i === 0 ? 'mb-10' : 'opacity-90'} data-testid={i === 0 ? 'tagesplan-heute' : 'tagesplan-morgen'}>
          <h2 className={`${i === 0 ? 'text-3xl' : 'text-2xl'} font-semibold mb-3 px-4 py-2 rounded-lg bg-yellow-300`}>
            {i === 0 ? 'Heute' : 'Morgen'} · {tagText(t.datum)}
          </h2>
          {t.einsaetze.length === 0 && <p className="text-2xl text-[#6e6e73] px-4 py-3">Keine Einsätze geplant.</p>}
          <div className="space-y-3">
            {t.einsaetze.map((e, n) => (
              <article key={e.id} className="bg-white rounded-2xl border border-black/10 p-5 grid grid-cols-[4rem_1fr_1fr] gap-x-6 gap-y-1" data-testid="tagesplan-einsatz">
                <div className="text-4xl font-bold text-[#6e6e73] row-span-2">{n + 1}</div>
                <div>
                  <div className={`${i === 0 ? 'text-3xl' : 'text-2xl'} font-bold`}>{e.baustelle ?? 'Baustelle'}</div>
                  <div className="text-xl text-[#6e6e73]">{e.adresse ?? 'Keine Adresse'}</div>
                </div>
                <div className="text-2xl">
                  <span className="font-semibold">{ART[e.art] ?? e.art}</span>
                  {e.start_zeit && <span className="ml-3 tabular-nums">{e.start_zeit}{e.ende_zeit ? `–${e.ende_zeit}` : ''} Uhr</span>}
                </div>
                <div className="text-2xl">
                  {e.fahrzeuge.length > 0 && <div><span className="text-[#6e6e73]">Fahrzeug: </span><b>{e.fahrzeuge.join(', ')}</b></div>}
                  {e.geraete.length > 0 && <div><span className="text-[#6e6e73]">Gerät: </span>{e.geraete.join(', ')}</div>}
                  {e.fahrzeuge.length === 0 && e.geraete.length === 0 && <div className="text-[#86868b]">Kein Fahrzeug zugeordnet</div>}
                </div>
                <div className="text-2xl">
                  {e.mitarbeiter.length > 0
                    ? e.mitarbeiter.map((m, k) => <span key={k}>{k > 0 ? ', ' : ''}<b>{m.name}</b>{m.rolle && ROLLE[m.rolle] ? ` (${ROLLE[m.rolle]})` : ''}</span>)
                    : <span className="text-[#86868b]">Kein Mitarbeiter zugeordnet</span>}
                </div>
                {e.hinweis && <div className="col-span-3 text-xl rounded-lg bg-red-50 text-red-800 px-3 py-1 mt-1">{e.hinweis}</div>}
              </article>
            ))}
          </div>
        </section>
      ))}
      <footer className="mt-10 text-right"><button onClick={abmelden} className="text-sm text-[#86868b] underline">Abmelden</button></footer>
      <span className="hidden">{heute}</span>
    </main>
  )
}
