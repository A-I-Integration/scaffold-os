'use client'

import { useEffect, useMemo, useState } from 'react'
import AbsenderWahl from '@/components/AbsenderWahl';
import { absenderFeld } from '@/lib/mail-absender-wahl';
import type { BuildingParams } from '@/lib/calculations/cad-engine'
import { baueMakerKalkulation, baueMakerProjektDaten } from '@/lib/geruest/maker-angebot'
import { baueDirektAngebot } from '@/lib/ki-angebot-direkt'
import { erzeugeAngebotPdf } from '@/lib/angebot-pdf'
import { holeKundennummer } from '@/lib/kundennummer-client'
import { dataUriMitAgb } from '@/lib/dokument-layout-pdf'
import type { GeladenesBild } from '@/lib/angebot-3d-ansicht'
import { unterdeckung } from '@/lib/preis-pruefung'
import type { KundenPreis } from '@/lib/kunden-preis'
import type { MaterialItem } from '@/types/scaffold'

// Gerüst-Maker: Kunde wählen oder neu anlegen → Angebot (Baustelle + PDF) → Versand per E-Mail nach Bestätigung.
// Nutzt dieselben Wege wie das KI-Angebot: /api/kunden, /api/projects, erzeugeAngebotPdf, /api/email.

interface Kunde extends KundenPreis { id: string; name: string; email?: string | null }
const feld = 'w-full border rounded-lg px-3 py-2 bg-white text-sm'
const euro = (n: number) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
const emailOk = (t: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t.trim())

export default function MakerAngebot(props: {
  materials: MaterialItem[]
  flaecheM2: number
  aufbauStunden: number
  building: BuildingParams
  systemId: string
  systemName: string
  firma: any
  /** liefert die aktuelle 3D-Ansicht für das Angebots-PDF (null, wenn nicht verfügbar) */
  holeAnsicht?: () => GeladenesBild | null
}) {
  const { materials, flaecheM2, aufbauStunden, building, systemId, systemName, firma, holeAnsicht } = props
  const [kunden, setKunden] = useState<Kunde[]>([])
  const [ladeFehler, setLadeFehler] = useState(false)
  const [neu, setNeu] = useState(false)
  const [kundeId, setKundeId] = useState('')
  const [suche, setSuche] = useState('')
  const [neuName, setNeuName] = useState('')
  const [neuAnsprech, setNeuAnsprech] = useState('')
  const [email, setEmail] = useState('')
  const [adresse, setAdresse] = useState('')
  const [preis, setPreis] = useState('')
  const [km, setKm] = useState('')
  const [aktion, setAktion] = useState<null | 'pdf' | 'senden'>(null)
  const [frage, setFrage] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [erfolg, setErfolg] = useState<{ text: string; link: string } | null>(null)
  const [angelegt, setAngelegt] = useState<{ kundeId: string; projectId: string } | null>(null)

  useEffect(() => {
    fetch('/api/kunden').then((r) => r.json()).then((j) => { if (j.success) setKunden(j.kunden || []); else setLadeFehler(true) }).catch(() => setLadeFehler(true))
  }, [])

  const gewaehlt = !neu ? kunden.find((k) => k.id === kundeId) ?? null : null
  // E-Mail beim Wechsel des Kunden aus dem Stamm übernehmen
  useEffect(() => { if (gewaehlt) setEmail(gewaehlt.email || '') }, [gewaehlt?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const kundenName = neu ? neuName.trim() : gewaehlt?.name ?? ''

  const kalk = useMemo(() => baueMakerKalkulation({ materials, flaecheM2, aufbauStunden, einstellungen: firma, building, systemId, systemName }), [materials, flaecheM2, aufbauStunden, firma, building, systemId, systemName])
  const preisZahl = Number(preis.replace(/\./g, '').replace(',', '.'))
  const eigenerPreis = preis.trim() !== '' && Number.isFinite(preisZahl) && preisZahl > 0
  const preisUngueltig = preis.trim() !== '' && !eigenerPreis
  const direkt = useMemo(() => baueDirektAngebot({
    daten: eigenerPreis ? { preisModus: 'pauschale', pauschale: String(preisZahl) } : {},
    ergebnis: kalk.ergebnis, kundenPreis: neu ? null : gewaehlt, firmaFahrtSatz: firma?.calc_km_satz, kmGesamt: km,
  }), [eigenerPreis, preisZahl, kalk, neu, gewaehlt, firma, km])
  const unter = unterdeckung(direkt.ang.endpreis, kalk.ergebnis.totalCost)

  const gefiltert = suche.trim().length >= 1 ? kunden.filter((k) => k.name.toLowerCase().includes(suche.trim().toLowerCase())) : kunden
  const bereit = kundenName.length > 0 && !preisUngueltig && direkt.blocker.length === 0

  /** Legt Kunde (falls neu) und Baustelle an; ein zweiter Aufruf aktualisiert dieselbe Baustelle (kein Doppelanlegen). */
  const legeAn = async () => {
    let kid = gewaehlt?.id ?? ''
    if (neu) {
      if (angelegt) kid = angelegt.kundeId
      else {
        const r = await fetch('/api/kunden', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: neuName.trim(), ...(neuAnsprech.trim() ? { contact_person: neuAnsprech.trim() } : {}), ...(emailOk(email) ? { email: email.trim() } : {}) }) })
        const j = await r.json()
        if (!j.success) throw new Error(j.error || 'Kunde konnte nicht angelegt werden.')
        kid = j.kunde.id
        setKunden((l) => [...l, { id: j.kunde.id, name: j.kunde.name, email: emailOk(email) ? email.trim() : null }])
      }
    }
    const daten = baueMakerProjektDaten({ kundenName, adresse: adresse.trim(), land: 'Deutschland', building, systemId, ergebnis: kalk.ergebnis, preisModus: eigenerPreis ? 'pauschale' : 'ki', pauschale: eigenerPreis ? String(preisZahl) : '' })
    if (angelegt && angelegt.kundeId === kid) {
      const p = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: angelegt.projectId, data: daten }) })
      if (!p.ok) throw new Error('Die bereits angelegte Baustelle konnte nicht aktualisiert werden.')
      return { kundeId: kid, projectId: angelegt.projectId, daten }
    }
    const pr = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: `Gerüst ${kundenName}`, adresse: adresse.trim() || undefined, customer_id: kid, data: daten }) })
    const pj = await pr.json()
    if (!pr.ok || !pj.id) throw new Error(pj.error || 'Baustelle konnte nicht angelegt werden.')
    setAngelegt({ kundeId: kid, projectId: pj.id })
    if (neu) { setNeu(false); setKundeId(kid) } // bei einem Fehler danach nicht noch einmal anlegen
    return { kundeId: kid, projectId: pj.id as string, daten }
  }

  const baueAngebotPdf = (daten: any, kundennummer: string | null = null): string => {
    const pdf = erzeugeAngebotPdf({ kiResult: kalk.ergebnis, s1: daten.step1, s2: daten.step2, s3: daten.step3, projektnummer: null, kundennummer, companyProfile: firma, preisModus: direkt.preisModus, anpassungen: direkt.anpassungen, ang: direkt.ang, cadAnsicht: holeAnsicht?.() ?? null })
    if (!pdf) throw new Error('Das PDF konnte nicht erstellt werden.')
    return pdf
  }
  const linkZu = (kid: string, pid: string) => `/kunden/${kid}?baustelle=${pid}&tab=angebote`

  const pdfErstellen = async () => {
    if (!bereit) return
    setAktion('pdf'); setFehler(null); setErfolg(null); setFrage(false)
    try {
      const a = await legeAn()
      const pdf = await dataUriMitAgb(baueAngebotPdf(a.daten, await holeKundennummer(a.kundeId)), 'angebot')
      const l = document.createElement('a')
      l.href = pdf; l.download = `Angebot_${kundenName.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`; l.click()
      setErfolg({ text: `Angebot erstellt und als PDF geladen (${euro(direkt.ang.endpreis)} netto). Die Baustelle ist beim Kunden angelegt, es wurde nichts versendet.`, link: linkZu(a.kundeId, a.projectId) })
    } catch (e: any) { setFehler(e.message) } finally { setAktion(null) }
  }

  const mailSenden = async () => {
    if (!bereit || !emailOk(email)) return
    setAktion('senden'); setFehler(null); setErfolg(null)
    try {
      const a = await legeAn()
      const pdf = await dataUriMitAgb(baueAngebotPdf(a.daten, await holeKundennummer(a.kundeId)), 'angebot')
      const res = await fetch('/api/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: email.trim(), projectName: kundenName, projectId: a.projectId, customerName: kundenName, pdfBase64: pdf, ...absenderFeld('angebot') }) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok || !j.success) throw new Error(`${j.error || 'E-Mail konnte nicht versendet werden.'} Die Baustelle ist angelegt, das Angebot wurde nicht versendet.`)
      await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a.projectId, data: { angebotsStatus: 'versendet' } }) }).catch(() => undefined)
      setFrage(false)
      setErfolg({ text: `Angebot per E-Mail an ${email.trim()} versendet (${euro(direkt.ang.endpreis)} netto).`, link: linkZu(a.kundeId, a.projectId) })
    } catch (e: any) { setFehler(e.message) } finally { setAktion(null) }
  }

  const zeilen: [string, number][] = [
    ['Material', kalk.ergebnis.totalMaterialCost], ['Aufbau (Lohn)', kalk.ergebnis.laborCost], ['Transport', kalk.ergebnis.transportCost],
    ...(kalk.ergebnis.tripCost ? [['Fahrt (Pauschale aus Einstellungen)', kalk.ergebnis.tripCost] as [string, number]] : []),
    ['Genehmigungen & Sonstiges (aus Einstellungen)', kalk.sonstiges], ['Selbstkosten', kalk.ergebnis.totalCost],
  ]

  return (
    <section className='bg-white border rounded-2xl p-4' aria-label='Angebot an Kunden' data-testid='maker-angebot'>
      <h2 className='text-base font-semibold text-[#1d1d1f]'>Angebot an Kunden</h2>
      <p className='text-xs text-[#6e6e73] mt-1'>Kunde wählen oder neu anlegen, Angebot erzeugen, per E-Mail senden. Die Baustelle wird beim Kunden angelegt.</p>

      <div className='mt-3 grid gap-4 md:grid-cols-2'>
        <div className='space-y-2'>
          <div role='group' aria-label='Kunde' className='flex gap-1'>
            <button type='button' aria-pressed={!neu} onClick={() => setNeu(false)} className={`px-3 py-1.5 rounded-lg text-sm ${!neu ? 'bg-slate-800 text-white' : 'border'}`}>Kunde wählen</button>
            <button type='button' aria-pressed={neu} onClick={() => setNeu(true)} className={`px-3 py-1.5 rounded-lg text-sm ${neu ? 'bg-slate-800 text-white' : 'border'}`}>Neuen Kunden anlegen</button>
          </div>
          {!neu && (
            <>
              <input aria-label='Kunden suchen' className={feld} placeholder='Kunden suchen …' value={suche} onChange={(e) => setSuche(e.target.value)} />
              {ladeFehler && <p className='text-xs text-red-700'>Die Kundenliste konnte nicht geladen werden.</p>}
              <select aria-label='Kunde' className={feld} value={kundeId} onChange={(e) => setKundeId(e.target.value)} size={Math.min(6, Math.max(2, gefiltert.length))}>
                {gefiltert.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
              </select>
            </>
          )}
          {neu && (
            <>
              <input aria-label='Name des neuen Kunden' className={feld} placeholder='Firma oder Name *' value={neuName} onChange={(e) => setNeuName(e.target.value)} />
              <input aria-label='Ansprechpartner' className={feld} placeholder='Ansprechpartner (optional)' value={neuAnsprech} onChange={(e) => setNeuAnsprech(e.target.value)} />
            </>
          )}
          <input aria-label='E-Mail des Kunden' type='email' className={feld} placeholder='E-Mail für den Versand' value={email} onChange={(e) => setEmail(e.target.value)} />
          <input aria-label='Adresse der Baustelle' className={feld} placeholder='Adresse der Baustelle (optional)' value={adresse} onChange={(e) => setAdresse(e.target.value)} />
        </div>

        <div className='space-y-2'>
          <table className='w-full text-sm'><tbody>
            {zeilen.map(([l, v]) => <tr key={l}><td className='py-0.5 text-[#6e6e73]'>{l}</td><td className='py-0.5 text-right tabular-nums'>{euro(v)}</td></tr>)}
            <tr className='border-t font-semibold'><td className='py-1'>Preis mit 25 % Marge (netto)</td><td className='py-1 text-right tabular-nums'>{euro(kalk.ergebnis.suggestedPrice)}</td></tr>
          </tbody></table>
          <label className='block text-xs text-[#6e6e73]'>Eigener Angebotspreis netto in € (optional, ersetzt den Preis oben)
            <input inputMode='decimal' aria-label='Eigener Angebotspreis netto' className={feld} value={preis} onChange={(e) => setPreis(e.target.value)} placeholder={String(kalk.ergebnis.suggestedPrice)} />
          </label>
          {direkt.brauchtKm && (
            <label className='block text-xs text-[#6e6e73]'>Kilometer gesamt (Hin- und Rückfahrt) für das Fahrtgeld
              <input inputMode='decimal' aria-label='Kilometer gesamt' className={feld} value={km} onChange={(e) => setKm(e.target.value)} />
            </label>
          )}
          <p className='text-sm font-semibold'>Angebotspreis: {euro(direkt.ang.endpreis)} netto</p>
          {unter !== null && <p role='alert' className='rounded-lg border border-red-300 bg-red-50 p-2 text-xs font-semibold text-red-800'>Achtung: Der Angebotspreis liegt {euro(unter)} unter den Selbstkosten ({euro(kalk.ergebnis.totalCost)}). Bei diesem Preis machst du Verlust.</p>}
          {direkt.hinweise.map((h) => <p key={h} className='text-xs text-[#6e6e73]'>{h}</p>)}
          {kalk.ergebnis.warnings.map((w) => <p key={w} className='text-xs text-amber-800'>{w}</p>)}
        </div>
      </div>

      {preisUngueltig && <p role='alert' className='mt-2 text-xs text-amber-800'>Der eigene Preis ist keine gültige Zahl.</p>}
      {direkt.blocker.length > 0 && <ul role='alert' className='mt-2 text-xs text-amber-800 list-disc pl-5'>{direkt.blocker.map((b) => <li key={b}>{b}</li>)}</ul>}
      {fehler && <p role='alert' className='mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800'>{fehler}</p>}
      {erfolg && <p role='status' className='mt-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900'>{erfolg.text} <a className='underline' href={erfolg.link}>Zur Kundenseite</a></p>}

      <AbsenderWahl zweck='angebot' className='mt-3 max-w-sm' />
      <div className='mt-3 flex flex-wrap items-center gap-2'>
        <button type='button' onClick={() => void pdfErstellen()} disabled={!bereit || aktion !== null} className='px-4 py-2 rounded-lg border text-sm disabled:opacity-40'>{aktion === 'pdf' ? 'Wird erstellt …' : 'Angebot erstellen (PDF)'}</button>
        <button type='button' onClick={() => setFrage(true)} disabled={!bereit || !emailOk(email) || aktion !== null} className='px-4 py-2 rounded-lg bg-slate-800 text-white text-sm disabled:opacity-40'>Per E-Mail senden …</button>
        {!emailOk(email) && kundenName && <span className='text-xs text-[#86868b]'>Für den Versand bitte eine gültige E-Mail-Adresse eintragen.</span>}
      </div>

      {frage && bereit && (
        <div role='alertdialog' aria-label='Versand bestätigen' className='mt-3 rounded-xl border border-slate-300 bg-slate-50 p-3'>
          <p className='text-sm'>Das Angebot <strong>{euro(direkt.ang.endpreis)} netto</strong> für <strong>{kundenName}</strong> geht mit PDF an <strong>{email.trim()}</strong>. Jetzt senden?</p>
          <div className='mt-2 flex gap-2'>
            <button type='button' onClick={() => void mailSenden()} disabled={aktion !== null} className='px-4 py-2 rounded-lg bg-slate-800 text-white text-sm disabled:opacity-40'>{aktion === 'senden' ? 'Wird gesendet …' : 'Ja, jetzt senden'}</button>
            <button type='button' onClick={() => setFrage(false)} disabled={aktion !== null} className='px-4 py-2 rounded-lg border text-sm'>Abbrechen</button>
          </div>
        </div>
      )}
    </section>
  )
}
