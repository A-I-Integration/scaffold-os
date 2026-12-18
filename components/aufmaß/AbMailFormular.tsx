'use client'

import { useEffect, useState } from 'react'
import AbsenderWahl from '@/components/AbsenderWahl'
import { absenderFeld } from '@/lib/mail-absender-wahl'
import { briefanrede } from '@/lib/briefanrede'
import { abMailEntwurf, abPdfName, MAIL_PRUEFUNG } from '@/lib/freies-angebot'
import type { AbDaten } from '@/lib/ab-pdf'
import MailDateienWahl, { dateienFuerVersand } from '@/components/MailDateienWahl'

// Auftragsbestätigung zum Aufmaß-Angebot per Mail an den Kunden: lädt die AB-Daten, schlägt Betreff und Text vor
// und schickt das PDF auf ausdrücklichen Klick über /api/auftragsbestaetigung/[projectId]/senden.
// Direkt nach der Annahme vergibt der Server die AB-Nummer im Hintergrund: das Laden versucht es deshalb mehrmals.

const VERSUCHE = 5
const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))

export default function AbMailFormular({ projektId, kundeEmail, onFertig, onAbbrechen }: {
  projektId: string
  /** E-Mail des Kunden (Schritt 1 oder Kundenstamm), Vorbelegung */
  kundeEmail?: string | null
  /** nach erfolgreichem Versand: Zeitpunkt und neuer Rücklauf-Stand (zum Aktualisieren der Anzeige) */
  onFertig?: (e: { abErstelltAm: string; abRuecklauf: Record<string, string> | null; an: string }) => void
  onAbbrechen: () => void
}) {
  const [daten, setDaten] = useState<AbDaten | null>(null)
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState('')
  const [sendet, setSendet] = useState(false)
  const [an, setAn] = useState(kundeEmail || '')
  const [betreff, setBetreff] = useState('')
  const [nachricht, setNachricht] = useState('')
  const [dateien, setDateien] = useState<File[]>([])

  useEffect(() => {
    let aktiv = true
    ;(async () => {
      let letzter = ''
      for (let i = 0; i < VERSUCHE && aktiv; i++) {
        try {
          const r = await fetch(`/api/auftragsbestaetigung/${projektId}`, { cache: 'no-store' })
          const j = await r.json().catch(() => ({}))
          if (r.ok && j.success) {
            if (!aktiv) return
            const d = j.daten as AbDaten
            setDaten(d)
            const m = abMailEntwurf({ abNummer: d.abNummer, objekt: d.objekt, ansprechpartner: null, briefanrede: briefanrede({ anrede: d.anrede, ansprechpartner: d.ansprechpartner, name: d.kundenname, kundentyp: d.kundentyp }), firmenname: String((d.firma as Record<string, unknown> | undefined)?.company_name || '') })
            setBetreff(m.betreff); setNachricht(m.nachricht); setLaedt(false)
            return
          }
          letzter = j.error || 'Die Auftragsbestätigung konnte nicht geladen werden.'
        } catch { letzter = 'Die Auftragsbestätigung konnte nicht geladen werden.' }
        if (i < VERSUCHE - 1) await warte(1500)
      }
      if (aktiv) { setFehler(letzter); setLaedt(false) }
    })()
    return () => { aktiv = false }
  }, [projektId])

  async function senden() {
    if (!daten) return
    if (!MAIL_PRUEFUNG.test(an.trim())) { setFehler('Bitte eine gültige E-Mail-Adresse eintragen.'); return }
    setSendet(true); setFehler('')
    try {
      const [{ generateAbPdf }, { stelleLayoutSicher }, { dataUriMitAgb }] = await Promise.all([import('@/lib/ab-pdf'), import('@/lib/dokument-layout-client'), import('@/lib/dokument-layout-pdf')])
      await stelleLayoutSicher()
      const pdfBase64 = await dataUriMitAgb(generateAbPdf(daten).output('datauristring'), 'auftragsbestaetigung')
      const r = await fetch(`/api/auftragsbestaetigung/${projektId}/senden`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: an.trim(), betreff, nachricht, pdfBase64, freieAnhaenge: await dateienFuerVersand(dateien), ...absenderFeld('angebot') }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Auftragsbestätigung konnte nicht versendet werden.')
      onFertig?.({ abErstelltAm: j.abErstelltAm, abRuecklauf: j.abRuecklauf ?? null, an: an.trim() })
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Die Auftragsbestätigung konnte nicht versendet werden.') }
    finally { setSendet(false) }
  }

  const feld = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm'
  return (
    <form className='mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3' onSubmit={(e) => { e.preventDefault(); void senden() }} data-testid='ab-mail-formular'>
      <h3 className='text-sm font-semibold text-slate-900'>Auftragsbestätigung{daten ? ` ${daten.abNummer}` : ''} an den Kunden senden</h3>
      {laedt && <p className='text-xs text-slate-600'>Auftragsbestätigung wird vorbereitet …</p>}
      {fehler && <p className='rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-sm text-red-700' data-testid='ab-mail-fehler'>{fehler}</p>}
      {daten && (
        <>
          <AbsenderWahl zweck='angebot' />
          <label className='block text-xs text-slate-600'>An<input type='email' className={feld} value={an} onChange={(e) => setAn(e.target.value)} placeholder='kunde@beispiel.de' data-testid='ab-mail-an' /></label>
          <label className='block text-xs text-slate-600'>Betreff<input className={feld} maxLength={200} value={betreff} onChange={(e) => setBetreff(e.target.value)} /></label>
          <label className='block text-xs text-slate-600'>Nachricht<textarea rows={8} className={feld} maxLength={6000} value={nachricht} onChange={(e) => setNachricht(e.target.value)} /></label>
          <MailDateienWahl dateien={dateien} onChange={setDateien} onFehler={setFehler} disabled={sendet} />
          <p className='text-[11px] text-slate-500'>Anhang: {abPdfName(daten.abNummer)}. Gesendet wird erst mit „Jetzt senden“. Danach steht die Auftragsbestätigung beim Kunden, der Rücklauf bleibt offen.</p>
        </>
      )}
      <div className='flex gap-2'>
        {daten && <button type='submit' disabled={sendet} className='inline-flex h-9 items-center rounded-lg bg-[#e8590c] px-3 text-sm font-semibold text-white disabled:opacity-50' data-testid='ab-mail-senden'>{sendet ? 'Sende …' : 'Jetzt senden'}</button>}
        <button type='button' onClick={onAbbrechen} disabled={sendet} className='inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50'>{daten ? 'Später' : 'Schließen'}</button>
      </div>
    </form>
  )
}
