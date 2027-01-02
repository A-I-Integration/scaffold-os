'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { interessenLabels } from '@/lib/lead-interessen'
import { leadStatus, leadZuKunde, type LeadTermin } from '@/lib/lead-uebernahme'

// ============================================================
// SCAFFOLD OS – Terminanfragen: gebuchte Beratungstermine der Startseite als Kunden übernehmen.
// Nur Administrator und Disposition; nur auf der Hauptinstanz. Ein Klick legt den Kunden über die
// Kunden-Schnittstelle an (mit Dublettenprüfung). Newsletter-Einwilligung wird dabei NIE gesetzt.
// ============================================================

type Lead = LeadTermin & { kunde_name?: string | null }
interface Dublette { kunde: { id: string; name: string | null; email?: string | null }; gruende: string[] }

const knopf = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50'
const primaer = 'rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-semibold text-slate-900 disabled:opacity-50'
const de = (d: string) => d.split('-').reverse().join('.')

export default function TerminanfragenSeite() {
  const [leads, setLeads] = useState<Lead[]>([])
  const [laedt, setLaedt] = useState(true)
  const [nichtVerfuegbar, setNichtVerfuegbar] = useState(false)
  const [migrationFehlt, setMigrationFehlt] = useState(false)
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState('')
  const [arbeitet, setArbeitet] = useState<string | null>(null)
  const [nurNeue, setNurNeue] = useState(true)
  const [dubletten, setDubletten] = useState<{ leadId: string; liste: Dublette[] } | null>(null)

  const laden = useCallback(async () => {
    setFehler('')
    try {
      const res = await fetch('/api/lead-termine', { cache: 'no-store' })
      if (res.status === 404) { setNichtVerfuegbar(true); return }
      const d = await res.json()
      if (!res.ok) { setFehler(d.error || 'Termine konnten nicht geladen werden.'); return }
      setLeads(d.termine || [])
      setMigrationFehlt(!!d.migrationFehlt)
    } catch {
      setFehler('Termine konnten nicht geladen werden.')
    } finally {
      setLaedt(false)
    }
  }, [])
  useEffect(() => { laden() }, [laden])

  async function merken(leadId: string, kundeId: string): Promise<boolean> {
    const res = await fetch('/api/lead-termine', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: leadId, kunde_id: kundeId }),
    })
    if (!res.ok) { setFehler((await res.json().catch(() => ({}))).error || 'Speichern fehlgeschlagen.'); return false }
    return true
  }

  async function alsKunde(l: Lead, trotzdem = false) {
    setArbeitet(l.id); setFehler(''); setMeldung('')
    try {
      const res = await fetch('/api/kunden', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...leadZuKunde(l), dublettenPruefung: true, trotzdem }),
      })
      const d = await res.json().catch(() => ({}))
      if (res.status === 409 && Array.isArray(d.dubletten)) { setDubletten({ leadId: l.id, liste: d.dubletten }); return }
      if (!res.ok || !d.kunde?.id) { setFehler(d.error || 'Kunde konnte nicht angelegt werden.'); return }
      setDubletten(null)
      if (await merken(l.id, d.kunde.id)) {
        setMeldung(d.bereitsVorhanden ? `„${d.kunde.name}" gab es schon und wurde verknüpft.` : `Kunde „${d.kunde.name}" angelegt.`)
        await laden()
      }
    } finally {
      setArbeitet(null)
    }
  }

  async function verknuepfen(l: Lead, kundeId: string, name: string | null) {
    setArbeitet(l.id); setFehler(''); setMeldung('')
    try {
      if (await merken(l.id, kundeId)) { setDubletten(null); setMeldung(`Mit „${name || 'Kunde'}" verknüpft.`); await laden() }
    } finally {
      setArbeitet(null)
    }
  }

  if (nichtVerfuegbar) {
    return <div className="p-4 text-sm text-slate-700" data-testid="termine-nicht-verfuegbar">Terminanfragen gibt es nur auf der Hauptinstanz mit Terminbuchung.</div>
  }

  const sichtbar = leads.filter((l) => !nurNeue || leadStatus(l) === 'neu')
  const anzahlNeu = leads.filter((l) => leadStatus(l) === 'neu').length

  return (
    <div className="mx-auto max-w-4xl p-4" data-testid="terminanfragen-seite">
      <h1 className="text-lg font-bold">Terminanfragen</h1>
      <p className="mt-1 text-sm text-slate-600">Beratungstermine, die über die Startseite gebucht wurden. Mit einem Klick wird daraus ein Kunde mit Ansprechpartner und Notiz. Eine Newsletter-Einwilligung wird dabei nicht gesetzt.</p>

      {migrationFehlt && (
        <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" data-testid="termine-migration">
          Bitte einmal <code>supabase/lead-termine-uebernahme.sql</code> (und ggf. <code>lead-termine-interessen.sql</code>) im SQL-Editor ausführen, damit Übernahmen gemerkt werden.
        </div>
      )}
      {fehler && <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800" data-testid="termine-fehler">{fehler}</div>}
      {meldung && <div className="mt-3 rounded-lg bg-green-50 p-3 text-sm text-green-800" data-testid="termine-meldung">{meldung}</div>}

      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={nurNeue} onChange={(e) => setNurNeue(e.target.checked)} data-testid="termine-nur-neue" />
        Nur neue zeigen ({anzahlNeu})
      </label>

      {laedt ? <p className="mt-4 text-sm text-slate-500">Lädt …</p> : sichtbar.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500" data-testid="termine-leer">{nurNeue ? 'Keine neuen Terminanfragen.' : 'Noch keine Terminbuchungen.'}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {sichtbar.map((l) => {
            const neu = leadStatus(l) === 'neu'
            const interessen = interessenLabels(l.interessen ?? [])
            return (
              <li key={l.id} className="rounded-lg border border-slate-200 bg-white p-3" data-testid={`termin-${l.id}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="font-semibold">{l.firma}</span> <span className="text-sm text-slate-600">· {l.name}</span>
                  </div>
                  <span className={`rounded px-2 py-0.5 text-xs ${neu ? 'bg-amber-100 text-amber-900' : 'bg-green-100 text-green-800'}`}>{neu ? 'Neu' : 'Übernommen'}</span>
                </div>
                <div className="mt-1 text-sm text-slate-700">
                  {l.art === 'telefon' ? 'Telefonat' : 'Videocall'} am {de(l.datum)}, {l.uhrzeit} Uhr · {l.email}{l.telefon ? ` · ${l.telefon}` : ''}
                </div>
                {interessen.length > 0 && <div className="mt-1 text-sm text-slate-600">Interessen: {interessen.join(', ')}</div>}
                {l.nachricht && <div className="mt-1 text-sm text-slate-600">Nachricht: {l.nachricht}</div>}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {neu ? (
                    <button type="button" className={primaer} disabled={arbeitet === l.id} onClick={() => alsKunde(l)} data-testid={`termin-uebernehmen-${l.id}`}>
                      {arbeitet === l.id ? 'Bitte warten …' : 'Als Kunde anlegen'}
                    </button>
                  ) : l.kunde_id ? (
                    <Link href={`/kunden/${l.kunde_id}`} className={knopf} data-testid={`termin-kunde-${l.id}`}>Kunde öffnen{l.kunde_name ? `: ${l.kunde_name}` : ''}</Link>
                  ) : null}
                </div>
                {dubletten?.leadId === l.id && (
                  <div className="mt-2 rounded-lg bg-slate-50 p-3 text-sm" data-testid="termine-dubletten">
                    <p className="font-semibold">Ähnliche Kunden gefunden. Was soll passieren?</p>
                    <ul className="mt-1 space-y-1">
                      {dubletten.liste.map((d) => (
                        <li key={d.kunde.id} className="flex flex-wrap items-center gap-2">
                          <span>{d.kunde.name} <span className="text-slate-500">({d.gruende.join(', ')})</span></span>
                          <button type="button" className={knopf} disabled={arbeitet === l.id} onClick={() => verknuepfen(l, d.kunde.id, d.kunde.name)} data-testid={`termin-verknuepfen-${d.kunde.id}`}>Mit diesem verknüpfen</button>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2 flex gap-2">
                      <button type="button" className={knopf} disabled={arbeitet === l.id} onClick={() => alsKunde(l, true)} data-testid="termin-trotzdem">Trotzdem neu anlegen</button>
                      <button type="button" className={knopf} onClick={() => setDubletten(null)}>Abbrechen</button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
