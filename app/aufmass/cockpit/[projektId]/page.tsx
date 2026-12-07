'use client'

// Aufmaß-Cockpit: Übersicht eines Aufmaßes (nur lesend). Fortschritt, Fassaden, Fläche und der nächste offene Schritt.
// Alle Zahlen kommen aus den gespeicherten Schritten (lib/aufmass-cockpit.ts); bearbeitet wird weiter in den Schritten.
import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Check, CircleDashed } from 'lucide-react'
import { cockpitAus, type Cockpit } from '@/lib/aufmass-cockpit'

const zahl = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const AKZENT = '#e8590c'

export default function AufmassCockpitSeite({ params }: { params: Promise<{ projektId: string }> }) {
  const { projektId } = use(params)
  const [cockpit, setCockpit] = useState<Cockpit | null>(null)
  const [fehler, setFehler] = useState('')

  useEffect(() => {
    fetch(`/api/projects?id=${encodeURIComponent(projektId)}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!j?.success) throw new Error(j?.error || 'Das Aufmaß konnte nicht geladen werden.')
      setCockpit(cockpitAus(j.project)); setFehler('')
    }).catch((e: unknown) => setFehler(e instanceof Error ? e.message : 'Das Aufmaß konnte nicht geladen werden.'))
  }, [projektId])

  if (fehler) return <main className='mx-auto max-w-5xl p-6'><p role='alert' className='rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800'>{fehler}</p></main>
  if (!cockpit) return <main className='mx-auto max-w-5xl p-6 text-sm text-[#86868b]'>Aufmaß wird geladen …</main>

  const c = cockpit
  const schrittLink = (nr: number) => `/aufmass/schritt${nr}?id=${projektId}`
  const kachel = 'rounded-2xl border border-black/10 bg-white p-5'
  const klein = 'text-[11px] font-semibold uppercase tracking-wider text-[#86868b]'
  const teile = c.art === 'bruecke' ? 'Felder' : 'Fassaden'

  return (
    <main className='mx-auto max-w-5xl space-y-5 p-4 sm:p-6' data-testid='aufmass-cockpit'>
      <header>
        <p className={klein}>Aufmaß</p>
        <h1 className='text-2xl font-semibold text-[#1d1d1f]' data-testid='cockpit-projekt'>{c.projekt || 'Aufmaß ohne Namen'}</h1>
        <p className='text-sm text-[#424245]'>{c.adresse || 'Adresse fehlt'}</p>
      </header>

      <section className='grid gap-3 sm:grid-cols-3' aria-label='Kennzahlen'>
        <div className={kachel}>
          <p className={klein}>Fortschritt</p>
          <p className='mt-1 text-3xl font-semibold text-[#1d1d1f]' data-testid='cockpit-fortschritt'>{c.fertig} von {c.schritte.length} <span className='text-base font-normal text-[#86868b]'>Schritten</span></p>
          <div className='mt-3 h-2 overflow-hidden rounded-full bg-black/10' role='progressbar' aria-valuemin={0} aria-valuemax={c.schritte.length} aria-valuenow={c.fertig}>
            <div className='h-full rounded-full' style={{ width: `${(c.fertig / c.schritte.length) * 100}%`, background: AKZENT }} />
          </div>
        </div>
        <div className={kachel}>
          <p className={klein}>{c.art === 'bruecke' ? 'Fläche der Felder' : 'Fassadenfläche'}</p>
          <p className='mt-1 text-3xl font-semibold text-[#1d1d1f]' data-testid='cockpit-flaeche'>{c.flaecheM2 !== null ? <>{zahl(c.flaecheM2)} <span className='text-base font-normal text-[#86868b]'>m²</span></> : <span className='text-xl text-[#86868b]'>noch offen</span>}</p>
          <p className='mt-1 text-xs text-[#86868b]'>Länge × Höhe der erfassten {teile}</p>
        </div>
        <div className={kachel}>
          <p className={klein}>Erfasste {teile}</p>
          <p className='mt-1 text-3xl font-semibold text-[#1d1d1f]' data-testid='cockpit-erfasst'>{c.erfasst} / {c.fassaden.length}</p>
          <p className='mt-1 text-xs text-[#86868b]'>{c.erfasst === c.fassaden.length ? 'Alle Maße eingetragen' : `${c.fassaden.length - c.erfasst} ohne Maß`}</p>
        </div>
      </section>

      {c.naechster ? (
        <Link href={schrittLink(c.naechster.nr)} className='flex items-center justify-between gap-4 rounded-2xl p-5 text-white' style={{ background: AKZENT }} data-testid='cockpit-naechster'>
          <span>
            <span className='block text-[11px] font-semibold uppercase tracking-wider opacity-90'>Nächster Schritt</span>
            <span className='block text-xl font-semibold'>{c.naechster.nr}. {c.naechster.name}</span>
            <span className='block text-sm opacity-95'>{c.naechster.stand}</span>
          </span>
          <ArrowRight className='h-7 w-7 shrink-0' aria-hidden='true' />
        </Link>
      ) : (
        <p className='rounded-2xl border border-green-200 bg-green-50 p-5 text-sm font-medium text-green-800' data-testid='cockpit-fertig'>Alle sechs Schritte sind erledigt.</p>
      )}

      <section aria-label={teile}>
        <div className='mb-2 flex items-center justify-between'>
          <h2 className='text-base font-semibold text-[#1d1d1f]'>{teile}</h2>
          <Link href={schrittLink(2)} className='text-sm font-semibold hover:underline' style={{ color: AKZENT }}>Maße bearbeiten</Link>
        </div>
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          {c.fassaden.map((f, i) => (
            <Link key={i} href={schrittLink(2)} className={`${kachel} block hover:border-black/25`} data-testid='cockpit-fassade'>
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${f.erfasst ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>
                {f.erfasst ? <Check className='h-3 w-3' aria-hidden='true' /> : <CircleDashed className='h-3 w-3' aria-hidden='true' />}{f.erfasst ? 'Erfasst' : 'Offen'}
              </span>
              <p className='mt-2 truncate font-semibold text-[#1d1d1f]'>{f.name}</p>
              {f.erfasst ? (
                <>
                  <p className='text-2xl font-semibold text-[#1d1d1f]'>{zahl(f.laengeM as number)} m</p>
                  <p className='text-xs text-[#86868b]'>{c.art === 'bruecke' ? 'Breite' : 'Höhe'} {zahl(f.hoeheM as number)} m · {zahl(f.flaecheM2 as number)} m²</p>
                </>
              ) : (
                <>
                  <p className='text-lg font-semibold text-[#86868b]'>Noch offen</p>
                  <p className='text-xs text-amber-800'>{f.fehlt}</p>
                </>
              )}
            </Link>
          ))}
        </div>
      </section>

      <section aria-label='Schritte'>
        <h2 className='mb-2 text-base font-semibold text-[#1d1d1f]'>Schritte</h2>
        <ol className='divide-y divide-black/5 overflow-hidden rounded-2xl border border-black/10 bg-white'>
          {c.schritte.map((s) => (
            <li key={s.nr}>
              <Link href={schrittLink(s.nr)} className='flex min-h-[56px] items-center gap-3 px-4 py-2 hover:bg-black/[0.03]' data-testid='cockpit-schritt'>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.fertig ? 'text-white' : 'border border-black/15 text-[#86868b]'}`} style={s.fertig ? { background: AKZENT } : undefined}>
                  {s.fertig ? <Check className='h-4 w-4' aria-label='erledigt' /> : s.nr}
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block font-medium text-[#1d1d1f]'>{s.name}</span>
                  <span className='block truncate text-xs text-[#86868b]'>{s.stand}</span>
                </span>
                <ArrowRight className='h-4 w-4 shrink-0 text-[#86868b]' aria-hidden='true' />
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </main>
  )
}
