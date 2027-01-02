'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  TICKET_ARTEN, TICKET_PRIOS, TICKET_STATI, artLabel, prioLabel, statusLabel, ticketNummer, ticketFrist,
} from '@/lib/tickets'

// ============================================================
// SCAFFOLD OS – Tickets & Störungen: Reklamation, Schaden, Störung oder Anfrage zu Kunde/Baustelle.
// Nur Administrator und Disposition. Liste links, Details mit Verlauf rechts; "Neues Ticket" öffnet das Formular.
// ============================================================

interface Ticket {
  id: string; ticket_nr: number; titel: string; beschreibung: string | null; art: string; prioritaet: string; status: string
  kunde_id: string | null; kunde_name: string | null; bezug_label: string | null
  zugewiesen_an: string | null; zugewiesen_name: string | null; faellig: string | null; created_at: string; erledigt_am: string | null
}
interface Eintrag { id: string; art: string; text: string; autor_name: string | null; created_at: string }
interface Option { id: string; name: string }

const knopf = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50'
const primaer = 'rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900 disabled:opacity-50'
const feld = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'
const de = (d: string) => d.split('-').reverse().join('.')
const zeit = (iso: string) => new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Berlin' }).format(new Date(iso))
const heuteBerlin = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const prioFarbe: Record<string, string> = {
  dringend: 'bg-red-100 text-red-800', hoch: 'bg-orange-100 text-orange-800', normal: 'bg-slate-100 text-slate-700', niedrig: 'bg-slate-50 text-slate-500',
}

export default function TicketsSeite() {
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [filter, setFilter] = useState<'aktiv' | 'alle' | 'erledigt'>('aktiv')
  const [personen, setPersonen] = useState<Option[]>([])
  const [kunden, setKunden] = useState<Option[]>([])
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState('')
  const [tabelleFehlt, setTabelleFehlt] = useState('')
  const [auswahl, setAuswahl] = useState<string | null>(null)
  const [neu, setNeu] = useState(false)

  const laden = useCallback(async () => {
    setFehler('')
    try {
      const q = filter === 'alle' ? '' : `?status=${filter === 'aktiv' ? 'aktiv' : 'erledigt'}`
      const j = await (await fetch(`/api/tickets${q}`, { cache: 'no-store' })).json()
      if (!j.success) { setFehler(j.error || 'Die Tickets konnten nicht geladen werden.'); return }
      setTickets(j.tickets || [])
      setTabelleFehlt(j.tabelle_fehlt ? j.hinweis || '' : '')
    } catch { setFehler('Verbindungsfehler. Bitte erneut versuchen.') } finally { setLaedt(false) }
  }, [filter])

  useEffect(() => { setLaedt(true); laden() }, [laden])
  useEffect(() => {
    fetch('/api/tickets?optionen=1', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (j?.success) { setPersonen(j.personen || []); setKunden(j.kunden || []) }
    }).catch(() => {})
  }, [])

  const heute = heuteBerlin()
  const offen = useMemo(() => tickets.filter((t) => t.status !== 'erledigt').length, [tickets])

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-6" data-testid="tickets-seite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Tickets &amp; Störungen</h1>
          <p className="text-sm text-slate-500">Reklamation, Schaden, Störung oder Anfrage zu einem Kunden oder einer Baustelle.</p>
        </div>
        <button className={primaer} data-testid="ticket-neu-knopf" onClick={() => { setNeu((v) => !v); setAuswahl(null) }}>
          {neu ? 'Abbrechen' : 'Neues Ticket'}
        </button>
      </div>

      {tabelleFehlt && <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="tickets-migration">{tabelleFehlt}</p>}
      {fehler && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{fehler}</p>}

      {neu && (
        <NeuesTicketFormular
          personen={personen} kunden={kunden}
          onFertig={(id) => { setNeu(false); laden(); if (id) setAuswahl(id) }}
        />
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {([['aktiv', 'Aktive'], ['erledigt', 'Erledigt'], ['alle', 'Alle']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} data-testid={`tickets-filter-${k}`}
            className={`${knopf} ${filter === k ? 'border-amber-500 bg-amber-50 font-semibold' : ''}`}>{l}</button>
        ))}
        <span className="text-sm text-slate-500">{laedt ? 'Lädt …' : `${tickets.length} Ticket${tickets.length === 1 ? '' : 's'}${filter !== 'erledigt' ? `, davon ${offen} offen` : ''}`}</span>
      </div>

      <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ul className="space-y-2" data-testid="tickets-liste">
          {!laedt && tickets.length === 0 && !tabelleFehlt && <li className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Keine Tickets in dieser Ansicht.</li>}
          {tickets.map((t) => {
            const frist = ticketFrist(t, heute)
            return (
              <li key={t.id}>
                <button onClick={() => { setAuswahl(t.id); setNeu(false) }} data-testid={`ticket-zeile-${t.ticket_nr}`}
                  className={`w-full rounded-lg border bg-white p-3 text-left hover:border-amber-400 ${auswahl === t.id ? 'border-amber-500 ring-1 ring-amber-300' : 'border-slate-200'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-slate-500">{ticketNummer(t.ticket_nr)}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${prioFarbe[t.prioritaet] || ''}`}>{prioLabel(t.prioritaet)}</span>
                  </div>
                  <p className={`mt-1 font-medium ${t.status === 'erledigt' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{t.titel}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {artLabel(t.art)} · {statusLabel(t.status)}
                    {t.kunde_name ? ` · ${t.kunde_name}` : ''}{t.zugewiesen_name ? ` · ${t.zugewiesen_name}` : ''}
                    {t.faellig && <span className={frist === 'ueberfaellig' ? 'font-semibold text-red-700' : frist === 'heute' ? 'font-semibold text-amber-700' : ''}> · fällig {de(t.faellig)}</span>}
                  </p>
                </button>
              </li>
            )
          })}
        </ul>

        <div>{auswahl ? <TicketDetail key={auswahl} id={auswahl} personen={personen} onGeaendert={laden} /> : (
          !neu && <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Wähle links ein Ticket, um Details und Verlauf zu sehen.</p>
        )}</div>
      </div>
    </div>
  )
}

function NeuesTicketFormular({ personen, kunden, onFertig }: { personen: Option[]; kunden: Option[]; onFertig: (id?: string) => void }) {
  const [titel, setTitel] = useState('')
  const [beschreibung, setBeschreibung] = useState('')
  const [art, setArt] = useState('stoerung')
  const [prio, setPrio] = useState('normal')
  const [kunde, setKunde] = useState('')
  const [bezug, setBezug] = useState('')
  const [zu, setZu] = useState('')
  const [faellig, setFaellig] = useState('')
  const [sendet, setSendet] = useState(false)
  const [fehler, setFehler] = useState('')

  async function speichern(e: React.FormEvent) {
    e.preventDefault()
    setSendet(true); setFehler('')
    try {
      const j = await (await fetch('/api/tickets', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ titel, beschreibung, art, prioritaet: prio, kunde_id: kunde, bezug_label: bezug, zugewiesen_an: zu, faellig }),
      })).json()
      if (!j.success) { setFehler(j.error || 'Speichern fehlgeschlagen.'); return }
      onFertig(j.ticket?.id)
    } catch { setFehler('Verbindungsfehler. Bitte erneut versuchen.') } finally { setSendet(false) }
  }

  return (
    <form onSubmit={speichern} className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="ticket-formular">
      <input className={feld} placeholder="Titel* (z. B. Gerüst wackelt an Ostseite)" value={titel} onChange={(e) => setTitel(e.target.value)} maxLength={200} required data-testid="ticket-titel" />
      <div className="grid gap-3 sm:grid-cols-3">
        <select className={feld} value={art} onChange={(e) => setArt(e.target.value)} aria-label="Art">
          {TICKET_ARTEN.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
        <select className={feld} value={prio} onChange={(e) => setPrio(e.target.value)} aria-label="Priorität">
          {TICKET_PRIOS.map((p) => <option key={p.id} value={p.id}>Priorität: {p.label}</option>)}
        </select>
        <input className={feld} type="date" value={faellig} onChange={(e) => setFaellig(e.target.value)} aria-label="Fällig am" />
      </div>
      <details>
        <summary className="cursor-pointer text-sm text-slate-600">Weitere Angaben (Kunde, Baustelle, zuständige Person, Beschreibung)</summary>
        <div className="mt-3 space-y-3">
          <select className={feld} value={kunde} onChange={(e) => setKunde(e.target.value)} aria-label="Kunde">
            <option value="">Kunde: keiner</option>
            {kunden.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select>
          <input className={feld} placeholder="Baustelle / Objekt (optional)" value={bezug} onChange={(e) => setBezug(e.target.value)} maxLength={200} />
          <select className={feld} value={zu} onChange={(e) => setZu(e.target.value)} aria-label="Zuständig">
            <option value="">Zuständig: niemand</option>
            {personen.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <textarea className={feld} rows={4} placeholder="Beschreibung (optional)" value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} maxLength={4000} />
        </div>
      </details>
      {fehler && <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-700">{fehler}</p>}
      <button className={primaer} disabled={sendet} data-testid="ticket-speichern">{sendet ? 'Speichert …' : 'Ticket anlegen'}</button>
    </form>
  )
}

function TicketDetail({ id, personen, onGeaendert }: { id: string; personen: Option[]; onGeaendert: () => void }) {
  const [t, setT] = useState<Ticket | null>(null)
  const [verlauf, setVerlauf] = useState<Eintrag[]>([])
  const [fehler, setFehler] = useState('')
  const [kommentar, setKommentar] = useState('')
  const [busy, setBusy] = useState(false)

  const laden = useCallback(async () => {
    try {
      const j = await (await fetch(`/api/tickets?id=${id}`, { cache: 'no-store' })).json()
      if (!j.success) { setFehler(j.error || 'Ticket konnte nicht geladen werden.'); return }
      setT(j.ticket); setVerlauf(j.verlauf || []); setFehler('')
    } catch { setFehler('Verbindungsfehler.') }
  }, [id])
  useEffect(() => { laden() }, [laden])

  async function aendern(patch: Record<string, unknown>) {
    setBusy(true); setFehler('')
    try {
      const j = await (await fetch('/api/tickets', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...patch }) })).json()
      if (!j.success) { setFehler(j.error || 'Änderung fehlgeschlagen.'); return }
      await laden(); onGeaendert()
    } catch { setFehler('Verbindungsfehler.') } finally { setBusy(false) }
  }

  async function kommentieren(e: React.FormEvent) {
    e.preventDefault()
    if (!kommentar.trim()) return
    setBusy(true); setFehler('')
    try {
      const j = await (await fetch('/api/tickets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, kommentar }) })).json()
      if (!j.success) { setFehler(j.error || 'Kommentar fehlgeschlagen.'); return }
      setKommentar(''); await laden()
    } catch { setFehler('Verbindungsfehler.') } finally { setBusy(false) }
  }

  if (!t) return <p className="rounded-lg border border-slate-200 p-4 text-sm text-slate-500">{fehler || 'Lädt …'}</p>

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="ticket-detail">
      <div>
        <p className="text-xs font-mono text-slate-500">{ticketNummer(t.ticket_nr)} · {artLabel(t.art)}</p>
        <h2 className="text-lg font-semibold text-slate-900">{t.titel}</h2>
        <p className="text-xs text-slate-500">
          Angelegt {zeit(t.created_at)}{t.kunde_name ? ` · ${t.kunde_name}` : ''}{t.bezug_label ? ` · ${t.bezug_label}` : ''}
        </p>
        {t.beschreibung && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{t.beschreibung}</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        {TICKET_STATI.map((s) => (
          <button key={s.id} disabled={busy || t.status === s.id} onClick={() => aendern({ status: s.id })} data-testid={`ticket-status-${s.id}`}
            className={`${knopf} ${t.status === s.id ? 'border-amber-500 bg-amber-50 font-semibold' : ''}`}>{s.label}</button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-slate-500">Priorität
          <select className={feld} value={t.prioritaet} disabled={busy} onChange={(e) => aendern({ prioritaet: e.target.value })}>
            {TICKET_PRIOS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-500">Zuständig
          <select className={feld} value={t.zugewiesen_an || ''} disabled={busy} onChange={(e) => aendern({ zugewiesen_an: e.target.value || null })}>
            <option value="">niemand</option>
            {personen.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-500">Fällig am
          <input className={feld} type="date" value={t.faellig || ''} disabled={busy} onChange={(e) => aendern({ faellig: e.target.value || null })} />
        </label>
      </div>

      {fehler && <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-700">{fehler}</p>}

      <div>
        <h3 className="text-sm font-semibold text-slate-800">Verlauf</h3>
        <ul className="mt-2 space-y-2" data-testid="ticket-verlauf">
          {verlauf.map((v) => (
            <li key={v.id} className={`rounded-lg px-3 py-2 text-sm ${v.art === 'kommentar' ? 'bg-slate-50 text-slate-800' : 'text-slate-500'}`}>
              <p className="whitespace-pre-wrap">{v.text}</p>
              <p className="text-xs text-slate-400">{zeit(v.created_at)}{v.autor_name ? ` · ${v.autor_name}` : ''}</p>
            </li>
          ))}
        </ul>
        <form onSubmit={kommentieren} className="mt-2 flex gap-2">
          <input className={feld} placeholder="Kommentar schreiben …" value={kommentar} onChange={(e) => setKommentar(e.target.value)} maxLength={2000} data-testid="ticket-kommentar" />
          <button className={primaer} disabled={busy || !kommentar.trim()} data-testid="ticket-kommentar-senden">Senden</button>
        </form>
      </div>
    </div>
  )
}
