'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, Download, Eye, FileText, Mail, X } from 'lucide-react'
import AbsenderWahl from '@/components/AbsenderWahl'
import LagerAutomatikHinweis from '@/components/LagerAutomatikHinweis'
import { absenderFeld } from '@/lib/mail-absender-wahl'
import { angebotStandAusProjekt, angebotDateiname, ANGEBOT_STATUS_TEXT, PREISBASIS_TEXT, type AngebotStatus } from '@/lib/angebot-aus-projekt'
import { istGueltigeEmail } from '@/lib/email-verlauf'

// Angebot im Projekt: Wert, Stand, Vorschau, PDF und Versand direkt im Cockpit, ohne Wechsel auf die Seite „Schritt 6“.
// Das PDF entsteht aus dem gespeicherten Stand mit denselben Bausteinen wie in Schritt 6 (lib/angebot-pdf, lib/dokument-layout-pdf).
// Preise, Mietregel und Zusatzpositionen werden weiter in Schritt 6 bearbeitet; dorthin führt ein Link.
const AKZENT = '#e8590c'
const eur = (n: number) => (Number(n) || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

export default function AngebotBlock({ projektId, projekt, darfBuero, kundeEmail, onStatus, onNeuLaden }: {
  projektId: string
  projekt: { name?: unknown; data?: Record<string, unknown> | null; customer_id?: string | null }
  /** Büro (Chef, Disposition): darf das Angebot versenden */
  darfBuero: boolean
  /** E-Mail des Kunden aus dem Kundenstamm (Vorbelegung, falls Schritt 1 keine hat) */
  kundeEmail?: string | null
  /** nach dem Versand oder der Annahme: neuer Angebotsstatus (im Projekt gespeichert) */
  onStatus?: (status: AngebotStatus) => void
  /** nach der Annahme: das Projekt neu laden (Lager-Ergebnis, Phase und AB-Nummer entstehen auf dem Server) */
  onNeuLaden?: () => void
}) {
  const [firma, setFirma] = useState<Record<string, unknown> | null>(null)
  useEffect(() => {
    let aktiv = true
    fetch('/api/company').then((r) => r.json()).then((j) => { if (aktiv && j?.success) setFirma(j.company || null) }).catch(() => { /* Angebot ohne Firmenprofil */ })
    return () => { aktiv = false }
  }, [])
  const stand = useMemo(() => angebotStandAusProjekt(projekt.data, Number(firma?.calc_crane_day) || 850), [projekt.data, firma])

  const [vorschau, setVorschau] = useState<string | null>(null)
  const [mailOffen, setMailOffen] = useState(false)
  // Empfänger: eigene Eingabe, sonst Vorbelegung aus Schritt 1 bzw. Kundenstamm
  const [empfaengerEingabe, setEmpfaenger] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState<'' | 'pdf' | 'vorschau' | 'mail' | 'annahme'>('')
  const [annahmeOffen, setAnnahmeOffen] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)
  const empfaenger = empfaengerEingabe ?? (stand.kundenEmail || (kundeEmail || '').trim())

  // Kunde wie in Schritt 6: aus Schritt 1 (customerId), sonst aus dem Projekt
  const kundeId = (typeof stand.pdf.s1.customerId === 'string' && stand.pdf.s1.customerId) || projekt.customer_id || null
  // PDF aus dem gespeicherten Stand: Projektnummer, Kundennummer und CAD-Ansicht wie in Schritt 6 dazuladen
  const erzeugePdf = async (): Promise<string> => {
    const [{ erzeugeAngebotPdf }, { dataUriMitAgb }, { stelleLayoutSicher }] = await Promise.all([import('@/lib/angebot-pdf'), import('@/lib/dokument-layout-pdf'), import('@/lib/dokument-layout-client')])
    await stelleLayoutSicher()
    const [projektnummer, kundennummer, cadAnsicht] = await Promise.all([
      fetch(`/api/cad/projektnummer?project_id=${projektId}`).then((r) => r.json()).then((j) => (j?.success && typeof j.projektnummer === 'string' ? j.projektnummer : null)).catch(() => null),
      kundeId ? fetch(`/api/kunden?id=${encodeURIComponent(kundeId)}`).then((r) => r.json()).then((j) => (j?.success ? (j.kunden?.[0]?.kundennummer ?? null) : null)).catch(() => null) : Promise.resolve(null),
      (async () => {
        try {
          const [{ getProjectMediaClient }, { waehleCadAnsicht, ladeBild }] = await Promise.all([import('@/lib/media-client'), import('@/lib/angebot-3d-ansicht')])
          const m = waehleCadAnsicht(await getProjectMediaClient('', projektId))
          return m ? await ladeBild(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/project-media/${m.storage_path}`) : null
        } catch { return null }
      })(),
    ])
    const roh = erzeugeAngebotPdf({ ...stand.pdf, kiResult: stand.pdf.kiResult as never, projektnummer, kundennummer, companyProfile: firma, cadAnsicht })
    if (!roh) throw new Error('Das Angebot hat noch keine Berechnung.')
    return dataUriMitAgb(roh, 'angebot')
  }
  const lauf = async (was: 'pdf' | 'vorschau' | 'mail' | 'annahme', f: () => Promise<void>) => {
    setLaeuft(was); setMeldung(null)
    try { await f() } catch (e) { setMeldung({ art: 'fehler', text: e instanceof Error ? e.message : 'Das hat nicht geklappt.' }) } finally { setLaeuft('') }
  }
  const herunterladen = () => lauf('pdf', async () => {
    const uri = await erzeugePdf()
    const a = document.createElement('a'); a.href = uri; a.download = angebotDateiname(projekt.name); a.click()
  })
  const ansehen = () => lauf('vorschau', async () => {
    const blob = await (await fetch(await erzeugePdf())).blob()
    setVorschau((alt) => { if (alt) URL.revokeObjectURL(alt); return URL.createObjectURL(blob) })
  })
  const senden = () => lauf('mail', async () => {
    const to = empfaenger.trim()
    if (!istGueltigeEmail(to)) throw new Error('Bitte eine gültige E-Mail-Adresse des Kunden eintragen.')
    const pdfBase64 = await erzeugePdf()
    const name = typeof stand.pdf.s1.name === 'string' && stand.pdf.s1.name ? stand.pdf.s1.name : String(projekt.name || 'Projekt')
    const r = await fetch('/api/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, projectName: name, projectId: projektId, ...absenderFeld('angebot'), customerName: name, pdfBase64 }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) throw new Error(j.error || 'Der Versand ist fehlgeschlagen.')
    // Stand im Projekt festhalten, wie Schritt 6 es tut
    await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, data: { angebotsStatus: 'versendet' } }) }).catch(() => undefined)
    onStatus?.('versendet')
    setMailOffen(false)
    setMeldung({ art: 'ok', text: `Angebot an ${to} versendet.` })
  })

  // Kunde hat angenommen: derselbe Weg wie in Schritt 6 (angebotsStatus = angenommen). Der Server reserviert dann Material,
  // legt die Fahrt an, setzt die Phase auf „Beauftragt“ und vergibt die AB-Nummer (app/api/projects, lib/angebot-annahme).
  const annehmen = () => lauf('annahme', async () => {
    const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, data: { angebotsStatus: 'angenommen' } }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) throw new Error(j.error || 'Die Annahme konnte nicht gespeichert werden.')
    setAnnahmeOffen(false)
    onStatus?.('angenommen')
    setMeldung({ art: 'ok', text: 'Auftrag erteilt. Material und Fahrt werden jetzt im Hintergrund reserviert und angelegt.' })
    // das Ergebnis der Lager-Automatik schreibt der Server nach dem Speichern; kurz warten, dann neu laden
    window.setTimeout(() => onNeuLaden?.(), 4000)
  })
  const lagerErgebnis = projekt.data?.lagerAutomatikErgebnis

  const knopf = 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50'
  const status = stand.status
  const statusFarbe = status === 'angenommen' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : status === 'abgelehnt' ? 'bg-red-50 text-red-800 border-red-200' : status === 'korrektur' ? 'bg-amber-50 text-amber-900 border-amber-200' : 'bg-slate-50 text-slate-700 border-slate-200'
  return (
    <section id='cockpit-angebot' className='scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]' data-testid='cockpit-angebot'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div className='min-w-0'>
          <h2 className='text-[15px] font-semibold text-slate-900'>Angebot</h2>
          {stand.berechnet ? (
            <p className='text-[12.5px] text-slate-600' data-testid='angebot-stand'>
              <b className='text-slate-900'>{eur(stand.netto)} netto</b> · {PREISBASIS_TEXT[stand.preisModus]}{stand.flaecheM2 > 0 ? ` · ${stand.flaecheM2.toLocaleString('de-DE', { maximumFractionDigits: 2 })} m²` : ''}{stand.mitMiete ? ' · mit Mietregel' : ''}
            </p>
          ) : (
            <p className='text-[12.5px] text-slate-600' data-testid='angebot-ohne'>Noch keine Berechnung. Das Angebot wird in „Planung und Angebot“ berechnet; danach lässt es sich hier ansehen und versenden.</p>
          )}
        </div>
        <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[12px] font-medium ${statusFarbe}`} data-testid='angebot-status'>{ANGEBOT_STATUS_TEXT[status]}</span>
      </div>

      <div className='mt-3 flex flex-wrap gap-2'>
        {stand.berechnet && <button type='button' onClick={ansehen} disabled={laeuft !== ''} className={knopf} data-testid='angebot-ansehen'><Eye className='h-4 w-4' aria-hidden='true' />{laeuft === 'vorschau' ? 'Erstelle …' : 'Ansehen'}</button>}
        {stand.berechnet && <button type='button' onClick={herunterladen} disabled={laeuft !== ''} className={knopf} data-testid='angebot-pdf'><Download className='h-4 w-4' aria-hidden='true' />{laeuft === 'pdf' ? 'Erstelle …' : 'PDF herunterladen'}</button>}
        {stand.berechnet && darfBuero && !mailOffen && <button type='button' onClick={() => setMailOffen(true)} disabled={laeuft !== ''} className='inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='angebot-mail'><Mail className='h-4 w-4' aria-hidden='true' />Per E-Mail senden</button>}
        {stand.berechnet && darfBuero && status !== 'angenommen' && !annahmeOffen && <button type='button' onClick={() => { setAnnahmeOffen(true); setMailOffen(false) }} disabled={laeuft !== ''} className={knopf} data-testid='angebot-annehmen'><Check className='h-4 w-4' aria-hidden='true' />Kunde hat angenommen</button>}
        <Link href={`/aufmass/schritt6?id=${projektId}`} className={knopf} data-testid='angebot-bearbeiten'><FileText className='h-4 w-4' aria-hidden='true' />{stand.berechnet ? 'Preise und Angebot anpassen' : 'Angebot berechnen'}</Link>
      </div>

      {mailOffen && (
        <form className='mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3' onSubmit={(e) => { e.preventDefault(); void senden() }} data-testid='angebot-mail-formular'>
          <AbsenderWahl zweck='angebot' />
          <label className='block text-xs text-slate-600' htmlFor='angebot-empfaenger'>E-Mail des Kunden</label>
          <input id='angebot-empfaenger' type='email' value={empfaenger} onChange={(e) => setEmpfaenger(e.target.value)} placeholder='kunde@beispiel.de' className='h-9 w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 text-sm' />
          <p className='text-[11px] text-slate-500'>Das PDF wird aus dem gespeicherten Stand erzeugt und mit der Mail verschickt. Danach steht das Angebot auf „versendet“.</p>
          <div className='flex gap-2'>
            <button type='submit' disabled={laeuft !== ''} className='inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='angebot-mail-senden'>{laeuft === 'mail' ? 'Sendet …' : 'Jetzt senden'}</button>
            <button type='button' onClick={() => setMailOffen(false)} className={knopf}>Abbrechen</button>
          </div>
        </form>
      )}
      {annahmeOffen && (
        <div className='mt-3 space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3' data-testid='angebot-annahme-frage'>
          <p className='text-sm text-slate-800'>Auftrag erteilen? Das Angebot wird auf „angenommen“ gesetzt, das Projekt auf „Beauftragt“. Material aus der Berechnung wird im Lager reserviert und die Fahrt angelegt, sobald der Projektbeginn eingetragen ist. Das lässt sich nicht automatisch zurücknehmen.</p>
          <div className='flex gap-2'>
            <button type='button' onClick={annehmen} disabled={laeuft !== ''} className='inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='angebot-annehmen-ja'>{laeuft === 'annahme' ? 'Speichert …' : 'Ja, Auftrag erteilen'}</button>
            <button type='button' onClick={() => setAnnahmeOffen(false)} className={knopf}>Abbrechen</button>
          </div>
        </div>
      )}
      {meldung && <p role={meldung.art === 'fehler' ? 'alert' : 'status'} className={`mt-2 text-sm ${meldung.art === 'fehler' ? 'text-red-700' : 'text-emerald-700'}`} data-testid='angebot-meldung'>{meldung.text}</p>}

      {status === 'angenommen' && lagerErgebnis !== undefined && <div className='-mx-5 mt-1' data-testid='angebot-lager'><LagerAutomatikHinweis ergebnis={lagerErgebnis} /></div>}

      {vorschau && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4' role='dialog' aria-label='Angebot ansehen'>
          {/* Höhe am Overlay statt an vh: die Oberfläche läuft mit zoom 1.15, 90vh wären dann höher als das Fenster; max-w-4xl ist in .os-ui aufgehoben */}
          <div className='flex h-full max-h-full w-full max-w-[1000px] flex-col overflow-hidden rounded-xl bg-white'>
            <div className='flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-2'>
              <span className='text-sm font-semibold text-slate-900'>Angebot – Vorschau</span>
              <button type='button' onClick={() => { URL.revokeObjectURL(vorschau); setVorschau(null) }} className='rounded p-1 hover:bg-slate-100' aria-label='Schließen'><X className='h-5 w-5' /></button>
            </div>
            <iframe src={vorschau} title='Angebot' className='min-h-0 w-full flex-1' />
          </div>
        </div>
      )}
    </section>
  )
}
