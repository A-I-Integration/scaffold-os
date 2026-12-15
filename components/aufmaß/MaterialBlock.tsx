'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Download, FileSpreadsheet, Package } from 'lucide-react'
import { materialStandAusProjekt, verladelisteDateiname } from '@/lib/material-aus-projekt'
import { geplanteFreigabe, lagerHinweis, leseLagerFreigabe, type LagerFreigabe } from '@/lib/ladeliste-lager'
import { lokalesDatumIso } from '@/lib/datum'
import type { Bauabschnitt } from '@/lib/materialmanager'

// Material für das Lager im Projekt: berechnete Stückliste ansehen, Verladeliste als PDF/Excel laden und mit dem
// Aufbautag ans Lager geben, ohne Wechsel in den Materialmanager. Verladeliste und Bauabschnitte kommen aus denselben
// Bausteinen wie dort (lib/export/verladeliste, /api/materialmanager); Bauabschnitte teilt man weiter im Materialmanager.
const AKZENT = '#e8590c'
const BILD_KEY = 'scaffold_bauteilbilder'
const knopf = 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50'
const laden = (name: string, bytes: Uint8Array, mime: string) => {
  const a = document.createElement('a')
  const u = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }))
  a.href = u; a.download = name; a.click(); URL.revokeObjectURL(u)
}

export default function MaterialBlock({ projektId, projekt, darfLager, onLager }: {
  projektId: string
  projekt: { name?: unknown; adresse?: unknown; data?: Record<string, unknown> | null }
  /** Büro (Chef, Disposition): darf die Liste ans Lager geben */
  darfLager: boolean
  /** nach „ans Lager geben“ / „zurücknehmen“: neuer Wert in projects.data.ladelisteLager (null = zurückgenommen) */
  onLager?: (wert: LagerFreigabe | null) => void
}) {
  const stand = useMemo(() => materialStandAusProjekt(projekt.data), [projekt.data])
  const lager = useMemo(() => leseLagerFreigabe(projekt.data?.ladelisteLager), [projekt.data])
  const [offen, setOffen] = useState(false)
  const [aufbauAm, setAufbauAm] = useState('')
  const [laeuft, setLaeuft] = useState<'' | 'pdf' | 'xlsx' | 'lager'>('')
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [abschnitte, setAbschnitte] = useState<Bauabschnitt[]>([])
  useEffect(() => {
    if (stand.quelle !== 'berechnet') return
    let aktiv = true
    fetch(`/api/materialmanager?project_id=${projektId}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktiv && j?.success && Array.isArray(j.abschnitte)) setAbschnitte(j.abschnitte) }).catch(() => { /* ohne Abschnitte: nur Gesamtliste */ })
    return () => { aktiv = false }
  }, [projektId, stand.quelle])

  // Der Block zeigt nur die berechnete Stückliste; die Ladeliste von Hand hat ihren eigenen Block darunter
  if (stand.quelle !== 'berechnet') return null
  const aufbau = lager?.aufbauAm ?? aufbauAm

  const blaetter = async () => {
    const [{ listenBlaetter }, { teileStueckliste }] = await Promise.all([import('@/lib/export/verladeliste'), import('@/lib/materialmanager')])
    return listenBlaetter(teileStueckliste(stand.positionen, abschnitte))
  }
  const kopf = { projekt: typeof projekt.name === 'string' && projekt.name ? projekt.name : 'Projekt', adresse: typeof projekt.adresse === 'string' ? projekt.adresse : '' }
  const lauf = async (was: 'pdf' | 'xlsx' | 'lager', f: () => Promise<void>) => {
    setLaeuft(was); setMeldung(null)
    try { await f() } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Das hat nicht geklappt.' }) } finally { setLaeuft('') }
  }
  const pdf = () => lauf('pdf', async () => {
    const { erzeugeVerladelistePdf } = await import('@/lib/export/verladeliste')
    let bilder: Record<string, string> = {}
    try { bilder = JSON.parse(localStorage.getItem(BILD_KEY) || '{}') } catch { /* keine Bauteilbilder in diesem Browser */ }
    laden(verladelisteDateiname(projekt.name, 'pdf'), erzeugeVerladelistePdf(await blaetter(), kopf, bilder), 'application/pdf')
  })
  const excel = () => lauf('xlsx', async () => {
    const { erzeugeVerladelisteExcel } = await import('@/lib/export/verladeliste')
    laden(verladelisteDateiname(projekt.name, 'xlsx'), erzeugeVerladelisteExcel(await blaetter(), kopf), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  })
  // Ans Lager geben: derselbe Eintrag wie bei der Ladeliste von Hand (projects.data.ladelisteLager); das Lager sieht ihn im Materialmanager
  const lagerSpeichern = (wert: LagerFreigabe | null) => lauf('lager', async () => {
    const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, autosave: true, data: { ladelisteLager: wert } }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) throw new Error(j.error || 'Die Übergabe ans Lager konnte nicht gespeichert werden.')
    onLager?.(wert)
    setMeldung({ ok: true, text: wert ? 'Die Materialliste liegt jetzt beim Lager (Materialmanager).' : 'Die Übergabe ans Lager wurde zurückgenommen.' })
  })
  const anLagerGeben = () => { const f = geplanteFreigabe(aufbauAm, new Date().toISOString()); if ('fehler' in f) { setMeldung({ ok: false, text: f.fehler }); return } void lagerSpeichern(f) }

  return (
    <section id='cockpit-material' className='scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]' data-testid='cockpit-material'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div className='min-w-0'>
          <h2 className='text-[15px] font-semibold text-slate-900'>Material für das Lager</h2>
          <p className='text-[12.5px] text-slate-600' data-testid='material-stand'>
            <b className='text-slate-900'>{stand.zeilen.length} Artikel · {stand.stueck.toLocaleString('de-DE')} Stück</b>{stand.gewichtKg > 0 ? ` · ${stand.gewichtKg.toLocaleString('de-DE')} kg` : ''} aus der Berechnung{abschnitte.length > 0 ? ` · ${abschnitte.length} Bauabschnitte` : ''}
          </p>
        </div>
        <div className='flex flex-wrap gap-2'>
          <button type='button' onClick={() => setOffen(!offen)} className={knopf} aria-expanded={offen} data-testid='material-liste'><Package className='h-4 w-4' aria-hidden='true' />{offen ? 'Liste zuklappen' : 'Liste ansehen'}</button>
          <button type='button' onClick={pdf} disabled={laeuft !== ''} className={knopf} data-testid='material-pdf'><Download className='h-4 w-4' aria-hidden='true' />{laeuft === 'pdf' ? 'Erstelle …' : 'Verladeliste als PDF'}</button>
          <button type='button' onClick={excel} disabled={laeuft !== ''} className={knopf} data-testid='material-excel'><FileSpreadsheet className='h-4 w-4' aria-hidden='true' />{laeuft === 'xlsx' ? 'Erstelle …' : 'als Excel'}</button>
          <Link href={`/materialmanager?projekt=${projektId}`} className={knopf} data-testid='material-abschnitte'>Bauabschnitte teilen (Materialmanager)</Link>
        </div>
      </div>

      {offen && (
        <table className='mt-3 w-full text-sm' data-testid='material-tabelle'>
          <thead><tr className='text-left text-[11px] uppercase tracking-wide text-slate-500'><th className='py-1 pr-2 font-medium'>Artikel</th><th className='py-1 pr-2 font-medium'>Art.-Nr.</th><th className='py-1 pr-2 text-right font-medium'>Menge</th><th className='py-1 font-medium'>Einheit</th></tr></thead>
          <tbody>
            {stand.zeilen.map((z) => (
              <tr key={z.schluessel} className='border-t border-slate-100'>
                <td className='py-1 pr-2 text-slate-800'>{z.name}</td>
                <td className='py-1 pr-2 text-slate-500'>{z.articleNumber || '–'}</td>
                <td className='py-1 pr-2 text-right text-slate-800'>{z.menge.toLocaleString('de-DE')}</td>
                <td className='py-1 text-slate-600'>{z.einheit || 'Stk'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {darfLager && (
        <div className='mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2' data-testid='material-lager'>
          <label className='flex items-center gap-2 text-sm text-slate-700'>Aufbau am
            <input type='date' value={aufbau} onChange={(e) => setAufbauAm(e.target.value)} disabled={!!lager} className='h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900' data-testid='material-aufbau' />
          </label>
          {!lager && <button type='button' onClick={anLagerGeben} disabled={laeuft !== ''} className='h-9 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='material-an-lager'>Materialliste ans Lager geben</button>}
          {lager && <><span className='text-sm text-emerald-700' data-testid='material-lager-stand'>Beim Lager: {lagerHinweis(lager, lokalesDatumIso())}</span><button type='button' onClick={() => void lagerSpeichern(null)} disabled={laeuft !== ''} className={knopf} data-testid='material-lager-zurueck'>Zurücknehmen (Termin ändern)</button></>}
          <span className='w-full text-[11px] text-slate-500'>Das Lager sieht die Liste im Materialmanager ab zwei Tagen vor dem Aufbau als fällig und kann vorkommissionieren.</span>
        </div>
      )}
      {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`} data-testid='material-meldung'>{meldung.text}</p>}
    </section>
  )
}
