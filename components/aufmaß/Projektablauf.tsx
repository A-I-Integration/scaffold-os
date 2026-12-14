'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Check } from 'lucide-react'
import { useFreieAngebote } from '@/components/FreieAngeboteBlock'
import { freiesAngebotJeProjekt } from '@/lib/auftragsliste'
import { projektAblauf, type AblaufAktion } from '@/lib/projektablauf'

// Projektablauf oben im Projekt: Anfrage → Aufmaß → Angebot → Auftrag → Aufbau → Abrechnung.
// Zeigt, wo das Projekt steht, und führt mit einem Knopf zum nächsten Schritt – ohne Suche im Menü.
const AKZENT = '#e8590c'

export default function Projektablauf({ projekt, darfBuero, onPhase, onData, rechnungenStand = 0 }: {
  projekt: { id: string; name?: unknown; adresse?: unknown; data?: unknown; dispo_phase?: string | null; customer_id?: string | null }
  /** Büro (Chef, Disposition): darf den Auftrag erteilen und Rechnungen sehen */
  darfBuero: boolean
  /** nach „Auftrag erteilen“: neue Phase an die Seite melden */
  onPhase: (phase: string) => void
  /** nach AB erstellt / Rücklauf eingetragen: geänderte Felder von projekt.data an die Seite melden */
  onData?: (teil: Record<string, unknown>) => void
  /** zählt hoch, wenn im Projekt eine Rechnung angelegt wurde: die Anzahl wird dann neu geladen */
  rechnungenStand?: number
}) {
  const freie = useFreieAngebote(undefined, projekt.id)
  const [rechnungen, setRechnungen] = useState(0)
  // Angebote aus Nachunternehmer-Angeboten dieser Baustelle (nur Büro)
  const [fremd, setFremd] = useState<{ status: string; angebotsnummer: string | null; created_at: string }[]>([])
  useEffect(() => {
    if (!darfBuero) return
    let aktuell = true
    fetch(`/api/fremdangebote?project_id=${projekt.id}`, { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (aktuell && j?.success && Array.isArray(j.angebote)) setFremd(j.angebote) })
      .catch(() => { /* ohne Nachunternehmer-Angebote weiter */ })
    return () => { aktuell = false }
  }, [projekt.id, darfBuero])
  // eben hier angenommenes Angebot (die Liste wird nicht neu geladen)
  const [angenommen, setAngenommen] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')
  useEffect(() => {
    if (!darfBuero) return
    let aktuell = true
    fetch(`/api/invoices?project_id=${projekt.id}`, { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (aktuell && j?.success && Array.isArray(j.invoices)) setRechnungen(j.invoices.filter((r: { status?: string }) => r.status !== 'storniert').length) })
      .catch(() => { /* ohne Rechnungen weiter */ })
    return () => { aktuell = false }
  }, [projekt.id, darfBuero, rechnungenStand])

  const ablauf = useMemo(() => {
    const fa = freiesAngebotJeProjekt(freie.map((a) => ({ id: a.id, nummer: a.nummer, project_id: projekt.id, netto: a.netto, status: a.status, datum: a.datum }))).get(projekt.id)
    return projektAblauf({
      projektId: projekt.id, name: projekt.name, adresse: projekt.adresse, data: projekt.data, dispoPhase: projekt.dispo_phase, customerId: projekt.customer_id,
      fremdAngebot: fremd.length ? (() => { const n = [...fremd].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]; const st = fremd.some((x) => x.status === 'beauftragt') ? 'beauftragt' : fremd.some((x) => x.status === 'freigemeldet') ? 'freigemeldet' : n.status; return { status: st, nummer: n.angebotsnummer || '' } })() : null,
      freiesAngebot: fa ? { id: fa.id, nummer: fa.nummer || '', status: angenommen === fa.id ? 'angenommen' : fa.status || '', abErstellt: !!freie.find((a) => a.id === fa.id)?.ab_erstellt_am } : null, rechnungen,
    })
  }, [freie, projekt, rechnungen, angenommen, fremd])
  const offenesAngebot = useMemo(() => { const fa = freiesAngebotJeProjekt(freie.map((a) => ({ id: a.id, project_id: projekt.id, status: a.status, datum: a.datum }))).get(projekt.id); return fa && fa.status === 'versendet' ? fa.id : null }, [freie, projekt.id])

  const beauftragen = async () => {
    setLaeuft(true); setFehler('')
    try {
      // Erst das Angebot annehmen (vergibt die Nummer der Auftragsbestätigung), dann die Phase setzen
      if (offenesAngebot) {
        const ra = await fetch('/api/freie-angebote', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: offenesAngebot, status: 'angenommen' }) })
        const ja = await ra.json().catch(() => ({}))
        if (!ra.ok || !ja.success) throw new Error(ja.error || 'Das Angebot konnte nicht auf „angenommen“ gesetzt werden.')
        setAngenommen(offenesAngebot)
      }
      const r = await fetch('/api/disposition/baustellen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projekt.id, dispo_phase: 'beauftragt' }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Der Auftrag konnte nicht erteilt werden.')
      onPhase('beauftragt')
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Der Auftrag konnte nicht erteilt werden.') }
    finally { setLaeuft(false) }
  }

  const phaseSetzen = async (phase: string) => {
    setLaeuft(true); setFehler('')
    try {
      const r = await fetch('/api/disposition/baustellen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projekt.id, dispo_phase: phase }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Der Stand konnte nicht gespeichert werden.')
      onPhase(phase)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Der Stand konnte nicht gespeichert werden.') }
    finally { setLaeuft(false) }
  }

  // Auftragsbestätigung zum angenommenen Angebot aus dem Aufmaß: dieselben Wege wie auf der Kundenseite (components/KundeAuftrag.tsx)
  const [abErstellt, setAbErstellt] = useState(false)
  const auftragsbestaetigung = async () => {
    setLaeuft(true); setFehler('')
    try {
      const r = await fetch(`/api/auftragsbestaetigung/${projekt.id}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Auftragsbestätigung konnte nicht erstellt werden.')
      const [{ generateAbPdf }, { stelleLayoutSicher }] = await Promise.all([import('@/lib/ab-pdf'), import('@/lib/dokument-layout-client')])
      await stelleLayoutSicher()
      generateAbPdf(j.daten).save(`Auftragsbestaetigung_${String(j.daten.abNummer).replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf`)
      await fetch(`/api/auftragsbestaetigung/${projekt.id}`, { method: 'POST' }).catch(() => undefined)
      setAbErstellt(true)
      onData?.({ abErstelltAm: new Date().toISOString() })
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Die Auftragsbestätigung konnte nicht erstellt werden.') }
    finally { setLaeuft(false) }
  }

  // Rücklauf der Auftragsbestätigung (beim Kunden / unterschrieben zurück): wird im Projekt gespeichert, der Ablauf liest ihn aus projekt.data
  const abRuecklauf = async (stand: 'versendet' | 'unterschrieben') => {
    setLaeuft(true); setFehler('')
    try {
      const r = await fetch(`/api/auftragsbestaetigung/${projekt.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ruecklauf: stand }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Der Stand konnte nicht gespeichert werden.')
      onData?.({ abRuecklauf: j.abRuecklauf ?? {} })
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Der Stand konnte nicht gespeichert werden.') }
    finally { setLaeuft(false) }
  }

  const knopf = (a: AblaufAktion, haupt: boolean) => {
    const klasse = haupt ? 'inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50' : 'inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50'
    const stil = haupt ? { background: AKZENT } : undefined
    if (a.art === 'phase') return darfBuero ? <button key={a.text} type="button" onClick={() => void phaseSetzen(a.phase)} disabled={laeuft} className={klasse} style={stil} data-testid="ablauf-phase">{a.text}</button> : null
    if (a.art === 'ab') return darfBuero && !abErstellt ? <button key={a.text} type="button" onClick={() => void auftragsbestaetigung()} disabled={laeuft} className={klasse} style={stil} data-testid="ablauf-ab">{laeuft ? 'Erstelle …' : a.text}</button> : null
    if (a.art === 'abRuecklauf') return darfBuero ? <button key={a.text} type="button" onClick={() => void abRuecklauf(a.stand)} disabled={laeuft} className={klasse} style={stil} data-testid={`ablauf-ab-${a.stand}`}>{a.text}</button> : null
    if (a.art === 'beauftragen') return darfBuero ? <button key={a.text} type="button" onClick={beauftragen} disabled={laeuft} className={klasse} style={stil} data-testid="ablauf-beauftragen">{a.text}</button> : null
    return a.href.startsWith('#')
      ? <a key={a.text} href={a.href} className={klasse} style={stil} data-testid="ablauf-aktion">{a.text}{haupt && <ArrowRight className="h-4 w-4" aria-hidden="true" />}</a>
      : <Link key={a.text} href={a.href} className={klasse} style={stil} data-testid="ablauf-aktion">{a.text}{haupt && <ArrowRight className="h-4 w-4" aria-hidden="true" />}</Link>
  }
  const hervor = ablauf.naechster?.nr ?? null

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]" data-testid="projektablauf">
      <h2 className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Projektablauf</h2>
      <div className="overflow-x-auto">
        <ol className="flex min-w-[720px] items-center">
          {ablauf.schritte.map((s, i) => {
            const inhalt = (
              <>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.fertig ? 'bg-emerald-500 text-white' : hervor === s.nr ? 'text-white' : 'bg-slate-200 text-slate-600'}`} style={!s.fertig && hervor === s.nr ? { background: AKZENT } : undefined}>{s.fertig ? <Check className="h-4 w-4" aria-label="erledigt" /> : s.nr}</span>
                <span className="min-w-0"><span className={`block whitespace-nowrap text-sm ${hervor === s.nr ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>{s.name}</span><span className="block max-w-[170px] truncate text-[11px] text-slate-500">{s.stand}</span></span>
              </>
            )
            const klasse = 'flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50'
            const ziel = ablauf.links[i]
            return (
              <li key={s.nr} className="flex flex-1 items-center" aria-current={hervor === s.nr ? 'step' : undefined} title={s.stand} data-testid="ablauf-schritt">
                {ziel.startsWith('#') ? <a href={ziel} className={klasse}>{inhalt}</a> : <Link href={ziel} className={klasse}>{inhalt}</Link>}
                {i < ablauf.schritte.length - 1 && <span className={`mx-1 h-px flex-1 ${s.fertig ? 'bg-emerald-400' : 'bg-slate-200'}`} aria-hidden="true" />}
              </li>
            )
          })}
        </ol>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 px-2 pt-2" data-testid="ablauf-naechster">
        <span className="text-sm text-slate-700">{ablauf.naechster ? <>Nächster Schritt: <b>{ablauf.naechster.name}</b></> : 'Alle Schritte sind erledigt.'}</span>
        <span className="flex flex-wrap gap-2">{ablauf.aktionen.map((a, i) => knopf(a, i === 0))}</span>
      </div>
      {fehler && <p role="alert" className="mt-2 px-2 text-sm text-red-700">{fehler}</p>}
    </section>
  )
}
