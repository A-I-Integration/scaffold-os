'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckSquare } from 'lucide-react'
import AufgabenEntwurf from '@/components/AufgabenEntwurf'
import AufgabeErledigtDialog from '@/components/AufgabeErledigtDialog'
import { entwurfZuAufgabe, gefuellteEntwuerfe, projektBezugLabel, type AufgabeEntwurf } from '@/lib/aufgaben-projekt'
import { aufgabeStatus } from '@/lib/aufgaben'

// Aufgaben zum Projekt: offene und erledigte sehen, neue an Personen verteilen, abhaken. Die Aufgaben selbst liegen
// wie bisher in „Meine Aufgaben“ (/api/aufgaben, mit Erinnerungs-Mail an die zuständige Person); hier hängen sie am Projekt.
interface Zeile { id: string; titel: string; faellig: string | null; erledigt: boolean; erledigt_notiz?: string | null; zugewiesen_an: string | null; zugewiesen_name: string | null }
const de = (d: string) => d.split('-').reverse().join('.')
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const knopf = 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50'
const farbe = { erledigt: 'text-slate-400 line-through', ueberfaellig: 'font-semibold text-red-700', heute: 'font-semibold text-amber-700', offen: 'text-slate-700' } as const

export default function ProjektAufgaben({ projektId, projekt }: { projektId: string; projekt: { name?: unknown; adresse?: unknown } }) {
  const [zeilen, setZeilen] = useState<Zeile[]>([])
  const [personen, setPersonen] = useState<{ id: string; name: string }[]>([])
  const [entwurf, setEntwurf] = useState<AufgabeEntwurf[]>([])
  const [busy, setBusy] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)
  const [geladen, setGeladen] = useState(false)

  const [stand, setStand] = useState(0)
  const laden = useCallback(() => setStand((n) => n + 1), [])
  useEffect(() => {
    let aktiv = true
    fetch(`/api/aufgaben?scope=alle&bezug_art=projekt&bezug_id=${encodeURIComponent(projektId)}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null).then((j) => {
      if (!aktiv) return
      if (j?.success) { setZeilen(j.aufgaben || []); setPersonen(j.personen || []) } else setMeldung({ art: 'fehler', text: j?.error || 'Die Aufgaben konnten nicht geladen werden.' })
      setGeladen(true)
    })
    return () => { aktiv = false }
  }, [projektId, stand])

  async function speichern() {
    const liste = gefuellteEntwuerfe(entwurf)
    if (!liste.length || busy) return
    const bezug = projektBezugLabel({ name: String(projekt.name ?? ''), adresse: String(projekt.adresse ?? '') })
    setBusy(true); setMeldung(null)
    let fehler = ''
    const mails: string[] = []
    for (const e of liste) {
      const a = entwurfZuAufgabe(e, projektId, bezug)
      if ('fehler' in a) { fehler = a.fehler; break }
      const j = await fetch('/api/aufgaben', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a.wert) }).then((r) => r.json()).catch(() => null)
      if (!j?.success) { fehler = j?.error || 'Die Aufgabe konnte nicht gespeichert werden.'; break }
      if (j.mail && j.mail.gesendet === false && j.mail.grund) mails.push(j.mail.grund)
    }
    setBusy(false)
    if (fehler) setMeldung({ art: 'fehler', text: fehler })
    else { setEntwurf([]); setMeldung({ art: 'ok', text: liste.length === 1 ? 'Aufgabe angelegt.' : `${liste.length} Aufgaben angelegt.` + (mails.length ? ` Hinweis: ${mails[0]}` : '') }) }
    laden()
  }
  const [frage, setFrage] = useState<Zeile | null>(null)
  async function abhaken(z: Zeile) {
    if (busy) return
    if (!z.erledigt) { setFrage(z); return }
    setBusy(true)
    const j = await fetch('/api/aufgaben', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: z.id, aktion: 'wieder_offen' }) }).then((r) => r.json()).catch(() => null)
    setBusy(false)
    if (!j?.success) setMeldung({ art: 'fehler', text: j?.error || 'Das hat nicht geklappt.' })
    laden()
  }
  async function erledigen(notiz: string): Promise<string | null> {
    if (!frage) return null
    const j = await fetch('/api/aufgaben', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: frage.id, aktion: 'erledigt', notiz }) }).then((r) => r.json()).catch(() => null)
    if (!j?.success) return j?.error || 'Das hat nicht geklappt.'
    setFrage(null); laden()
    return null
  }

  const heute = heuteIso()
  const offen = zeilen.filter((z) => !z.erledigt).length
  return (
    <section id="cockpit-aufgaben" className="scroll-mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="projekt-aufgaben">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900"><CheckSquare className="h-4 w-4" aria-hidden="true" />Aufgaben zum Projekt</h2>
        <span className="text-sm text-slate-600" data-testid="aufgaben-stand">{!geladen ? 'Wird geladen …' : zeilen.length === 0 ? 'Noch keine Aufgaben' : `${offen} offen, ${zeilen.length - offen} erledigt`}</span>
      </div>
      {zeilen.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200" data-testid="aufgaben-liste">
          {zeilen.map((z) => {
            const st = aufgabeStatus(z, heute)
            return (
              <li key={z.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <input type="checkbox" checked={z.erledigt} onChange={() => abhaken(z)} disabled={busy} aria-label={z.erledigt ? 'Wieder öffnen' : 'Als erledigt abhaken'} className="h-4 w-4" />
                <span className={'min-w-[10rem] flex-1 ' + farbe[st]}>{z.titel}</span>
                <span className="text-slate-600">{z.zugewiesen_name || '–'}</span>
                <span className={z.erledigt ? 'text-slate-400' : st === 'ueberfaellig' ? 'font-semibold text-red-700' : 'text-slate-600'}>{z.faellig ? `fällig ${de(z.faellig)}` : 'ohne Datum'}</span>
                {z.erledigt && z.erledigt_notiz && <span className="basis-full whitespace-pre-line pl-7 text-slate-600" data-testid="aufgabe-erledigt-notiz-anzeige">Notiz: {z.erledigt_notiz}</span>}
              </li>
            )
          })}
        </ul>
      )}
      <AufgabenEntwurf liste={entwurf} onChange={setEntwurf} personen={personen} deaktiviert={busy} />
      {gefuellteEntwuerfe(entwurf).length > 0 && <button type="button" onClick={speichern} disabled={busy} className={knopf} data-testid="aufgaben-speichern">{busy ? 'Speichert …' : 'Aufgaben anlegen'}</button>}
      {personen.length > 0 && <p className="text-xs text-slate-500">Die zuständige Person bekommt eine E-Mail. Jede Person sieht ihre Aufgaben auch unter „Meine Aufgaben“.</p>}
      {meldung && <p role="alert" className={'rounded-lg border p-2 text-sm ' + (meldung.art === 'ok' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-800')}>{meldung.text}</p>}
      {frage && <AufgabeErledigtDialog titel={frage.titel} onBestaetigen={erledigen} onAbbrechen={() => setFrage(null)} />}
    </section>
  )
}
