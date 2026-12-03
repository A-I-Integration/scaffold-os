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
          <table className="w-full border-collapse bg-white text-2xl">
            <thead>
              <tr className="bg-yellow-300 text-left">
                <th colSpan={6} className={`${i === 0 ? 'text-3xl' : 'text-2xl'} font-bold px-4 py-3 border border-black/30`}>
                  {i === 0 ? 'Heute' : 'Morgen'} · {tagText(t.datum)}
                </th>
              </tr>
              <tr className="bg-[#cfe8a9] text-left text-xl">
                <th className="px-3 py-2 border border-black/30 w-14">Nr.</th>
                <th className="px-3 py-2 border border-black/30">Fahrzeug</th>
                <th className="px-3 py-2 border border-black/30">Mitarbeiter</th>
                <th className="px-3 py-2 border border-black/30">Baustelle</th>
                <th className="px-3 py-2 border border-black/30">Arbeit</th>
                <th className="px-3 py-2 border border-black/30">Hinweis</th>
              </tr>
            </thead>
            <tbody>
              {t.einsaetze.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-4 text-[#6e6e73] border border-black/30">Keine Einsätze geplant.</td></tr>
              )}
              {t.einsaetze.map((e, n) => (
                <tr key={e.id} className="align-top" data-testid="tagesplan-einsatz">
                  <td className="px-3 py-3 border border-black/30 font-bold text-[#6e6e73]">{n + 1}</td>
                  <td className="px-3 py-3 border border-black/30 font-bold">
                    {e.fahrzeuge.length > 0 ? e.fahrzeuge.map((f, k) => <div key={k}>{f}</div>) : <span className="text-[#86868b] font-normal">–</span>}
                    {e.geraete.map((g, k) => <div key={'g' + k} className="font-normal text-xl text-[#6e6e73]">{g}</div>)}
                  </td>
                  <td className="px-3 py-3 border border-black/30">
                    {e.mitarbeiter.length > 0
                      ? e.mitarbeiter.map((m, k) => <div key={k}><b>{m.name}</b>{m.rolle && ROLLE[m.rolle] ? <span className="text-xl text-[#6e6e73]"> ({ROLLE[m.rolle]})</span> : null}</div>)
                      : <span className="text-[#86868b]">–</span>}
                  </td>
                  <td className="px-3 py-3 border border-black/30">
                    <div className="font-bold">{e.baustelle ?? 'Baustelle'}</div>
                    <div className="text-xl text-[#6e6e73]">{e.adresse ?? 'Keine Adresse'}</div>
                  </td>
                  <td className="px-3 py-3 border border-black/30">
                    <div className="font-semibold">{ART[e.art] ?? e.art}</div>
                    {e.start_zeit && <div className="text-xl tabular-nums text-[#6e6e73]">{e.start_zeit}{e.ende_zeit ? `–${e.ende_zeit}` : ''} Uhr</div>}
                  </td>
                  <td className="px-3 py-3 border border-black/30 text-xl text-red-800">{e.hinweis ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <footer className="mt-10 text-right"><button onClick={abmelden} className="text-sm text-[#86868b] underline">Abmelden</button></footer>
      <span className="hidden">{heute}</span>
    </main>
  )
}
