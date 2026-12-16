'use client'

import { useRef, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import AufgabeErledigtDialog, { type TerminAngabe } from '@/components/AufgabeErledigtDialog'
import { istTerminAufgabe } from '@/lib/fahrzeug-termine'
import { useSearchParams } from 'next/navigation'
import { AUFGABEN_MENUE_ALLE, AUFGABEN_MENUE_EVENT, alleAufgabenImMenue } from '@/components/shell/menue-zaehler'
import { abrechnungLink, abrechnungsAufgaben, type AbrechnungsAufgabe, leseErwaehnung, BEZUG_ARTEN, BEZUG_LABEL, type AufgabeStatus } from '@/lib/aufgaben'

// ============================================================
// SCAFFOLD OS – Aufgabenlisten: Aufgaben an Personen zuweisen, mit Fälligkeit und Bezug, abhaken.
// Alle Rollen sehen ihre eigenen Aufgaben; Admin, Disposition und Bauleitung können zuweisen und alle sehen.
// Vorbelegung über ?titel=&bezug_art=&bezug_id=&bezug_label= (für Verknüpfungen von anderen Seiten).
// ============================================================

interface Aufgabe { id: string; titel: string; beschreibung: string | null; zugewiesen_an: string | null; zugewiesen_name: string | null; faellig: string | null; bezug_art: string; bezug_id: string | null; bezug_label: string | null; bezug_link?: string | null; erledigt: boolean; erledigt_notiz?: string | null; status: AufgabeStatus }
interface Person { id: string; name: string }

const knopf = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50'
const primaer = 'rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900 disabled:opacity-50'
const feld = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'
const de = (d: string) => d.split('-').reverse().join('.')
const marke: Record<AufgabeStatus, string> = { erledigt: 'text-slate-400', ueberfaellig: 'font-semibold text-red-700', heute: 'font-semibold text-amber-700', offen: 'text-slate-600' }

function AufgabenInhalt() {
  const sp = useSearchParams()
  const [liste, setListe] = useState<Aufgabe[]>([])
  const [personen, setPersonen] = useState<Person[]>([])
  const [verantwortlich, setVerantwortlich] = useState(false)
  const [ich, setIch] = useState('')
  const [scope, setScope] = useState<'meine' | 'alle'>('meine')
  const [nurOffen, setNurOffen] = useState(true)
  const [menueAlle, setMenueAlle] = useState(false)
  useEffect(() => { setMenueAlle(alleAufgabenImMenue()) }, [])
  const [fehler, setFehler] = useState('')
  const [warnung, setWarnung] = useState('')
  const [laedt, setLaedt] = useState(true)
  const [titel, setTitel] = useState(sp.get('titel') || '')
  const [beschreibung, setBeschreibung] = useState('')
  const [zu, setZu] = useState('')
  const [faellig, setFaellig] = useState('')
  const [art, setArt] = useState(BEZUG_ARTEN.includes(sp.get('bezug_art') as any) ? (sp.get('bezug_art') as string) : 'allgemein')
  const [bezugLabel, setBezugLabel] = useState(sp.get('bezug_label') || '')
  const [bezugId, setBezugId] = useState(sp.get('bezug_id') || '')
  const [optionen, setOptionen] = useState<{ id: string; label: string; art?: string }[]>([])
  const [suche, setSuche] = useState('')
  const [sendet, setSendet] = useState(false)
  const [hinweis, setHinweis] = useState('')
  // Noch abzurechnen: Punkte aus der Monatsabrechnung (nur Admin/Disposition) – als Aufgaben zum Verteilen
  const [abrechnung, setAbrechnung] = useState<{ punkte: AbrechnungsAufgabe[]; miete: number } | null>(null)
  const ladeAbrechnung = useCallback(() => {
    Promise.all([
      fetch('/api/monatsabrechnung', { cache: 'no-store' }).then((r) => r.json()),
      fetch('/api/aufgaben?scope=alle&offen=1', { cache: 'no-store' }).then((r) => r.json()),
    ]).then(([m, a]) => {
      if (!m?.success) { setAbrechnung(null); return }   // kein Recht (Bauleitung, Mitarbeiter, Lager) oder Fehler: Abschnitt bleibt weg
      setAbrechnung({ punkte: abrechnungsAufgaben(m.ohneRechnung || [], a?.success ? a.aufgaben || [] : []), miete: Array.isArray(m.miete) ? m.miete.length : 0 })
    }).catch(() => setAbrechnung(null))
  }, [])
  useEffect(() => { ladeAbrechnung() }, [ladeAbrechnung])
  // Punkt direkt an eine Person geben: die Aufgabe wird sofort angelegt (Titel und Bezug stehen fest), die Person bekommt die Mail
  const [zuweist, setZuweist] = useState<string | null>(null)
  const [zuweisFehler, setZuweisFehler] = useState('')
  async function weiseZu(p: AbrechnungsAufgabe, personId: string) {
    setZuweist(p.projectId); setZuweisFehler(''); setHinweis('')
    try {
      const j = await (await fetch('/api/aufgaben', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ titel: p.titel, zugewiesen_an: personId, bezug_art: 'projekt', bezug_id: p.projectId, bezug_label: p.bezugLabel }) })).json()
      if (!j.success) { setZuweisFehler(j.error || 'Zuweisen fehlgeschlagen.'); return }
      if (j.mail && !j.mail.gesendet) setZuweisFehler(`Zugewiesen, aber die Benachrichtigung per Mail ging nicht raus: ${j.mail.grund || 'unbekannter Grund'}`)
      await laden(); ladeAbrechnung()
    } catch { setZuweisFehler('Zuweisen fehlgeschlagen.') } finally { setZuweist(null) }
  }
  // Aufgabe aus dem Link der Benachrichtigungs-Mail: hervorheben und hinrollen
  const markiert = sp.get('aufgabe') || ''
  const gerollt = useRef(false)

  const laden = useCallback(async () => {
    setLaedt(true)
    try {
      const j = await (await fetch(`/api/aufgaben?scope=${scope}${nurOffen ? '&offen=1' : ''}`, { cache: 'no-store' })).json()
      if (!j.success) { setFehler(j.error || 'Aufgaben konnten nicht geladen werden.'); return }
      setListe(j.aufgaben || []); setPersonen(j.personen || []); setVerantwortlich(!!j.verantwortlich); setIch(j.ich || '')
      setWarnung(j.tabelleFehlt ? j.warnung : ''); setFehler('')
    } catch { setFehler('Aufgaben konnten nicht geladen werden.') } finally { setLaedt(false) }
  }, [scope, nurOffen])
  useEffect(() => { laden() }, [laden])

  useEffect(() => {
    if (!verantwortlich || art === 'allgemein') { setOptionen([]); return }
    const t = setTimeout(() => {
      fetch(`/api/aufgaben/bezug?art=${art}&q=${encodeURIComponent(suche)}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j.success) setOptionen(j.eintraege || []) }).catch(() => {})
    }, 250)
    return () => clearTimeout(t)
  }, [art, suche, verantwortlich])

  // „Angebot schreiben @Name“: die Person hinter dem @ wird zuständig, solange keine andere gewählt ist
  const erw = verantwortlich && !zu ? leseErwaehnung(titel, personen) : { titel, personId: null, name: null }
  async function anlegen() {
    setSendet(true); setFehler(''); setHinweis('')
    try {
      const j = await (await fetch('/api/aufgaben', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ titel: erw.personId ? erw.titel : titel, beschreibung, zugewiesen_an: zu || erw.personId || undefined, faellig: faellig || undefined, bezug_art: art === 'anfrage' ? (optionen.find((o) => o.id === bezugId)?.art || 'anfrage') : art, bezug_id: art !== 'allgemein' ? bezugId || undefined : undefined, bezug_label: bezugLabel }) })).json()
      if (!j.success) { setFehler(j.error || 'Speichern fehlgeschlagen.'); return }
      setHinweis(j.mail ? (j.mail.gesendet ? `Aufgabe angelegt. ${j.mail.an} wurde per Mail benachrichtigt.` : `Aufgabe angelegt, aber die Benachrichtigung per Mail ging nicht raus: ${j.mail.grund || 'unbekannter Grund'}`) : '')
      setTitel(''); setBeschreibung(''); setFaellig(''); setBezugLabel(''); setBezugId(''); setSuche(''); await laden(); ladeAbrechnung()
    } finally { setSendet(false) }
  }
  const [frage, setFrage] = useState<Aufgabe | null>(null)
  async function haken(a: Aufgabe) {
    if (!a.erledigt) { setFrage(a); return }
    const j = await (await fetch('/api/aufgaben', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a.id, aktion: 'wieder_offen' }) })).json()
    if (!j.success) setFehler(j.error || 'Änderung fehlgeschlagen.'); else laden()
  }
  async function erledigen(notiz: string, termin?: TerminAngabe): Promise<string | null> {
    if (!frage) return null
    const j = await fetch('/api/aufgaben', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: frage.id, aktion: 'erledigt', notiz, ...(termin ? { termin } : {}) }) }).then((r) => r.json()).catch(() => null)
    if (!j?.success) return j?.error || 'Änderung fehlgeschlagen.'
    setFrage(null); laden()
    return null
  }
  async function loeschen(a: Aufgabe) {
    if (!window.confirm('Aufgabe wirklich löschen?')) return
    const j = await (await fetch(`/api/aufgaben?id=${a.id}`, { method: 'DELETE' })).json()
    if (!j.success) setFehler(j.error || 'Löschen fehlgeschlagen.'); else laden()
  }
  const offen = useMemo(() => liste.filter((a) => !a.erledigt).length, [liste])

  return (
    <main className="mx-auto max-w-4xl p-4">
      <h1 className="mb-1 text-2xl font-semibold">Aufgaben</h1>
      <p className="mb-4 text-sm text-slate-600">{offen} offen{scope === 'meine' ? ' (meine)' : ' (alle)'}</p>
      {warnung && <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">{warnung}</div>}
      {fehler && <div role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{fehler}</div>}

      <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4" aria-label="Neue Aufgabe">
        <h2 className="mb-3 font-semibold">Neue Aufgabe</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2 text-sm">Titel<input className={feld} value={titel} onChange={(e) => setTitel(e.target.value)} maxLength={200} placeholder={verantwortlich ? 'z. B. Angebot schreiben @Name' : 'z. B. Angebot nachfassen'} data-testid="aufgabe-titel" />
            {verantwortlich && (erw.personId
              ? <span className="mt-1 block text-xs text-emerald-700" data-testid="aufgabe-erwaehnung">Wird {erw.name} zugewiesen. Titel: „{erw.titel || '…'}“</span>
              : <span className="mt-1 block text-xs text-slate-500">Tipp: mit @ und dem Namen direkt im Titel zuweisen.</span>)}
          </label>
          {verantwortlich && (
            <label className="text-sm">Zuständig<select className={feld} value={zu} onChange={(e) => setZu(e.target.value)}><option value="">Ich selbst</option>{personen.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          )}
          <label className="text-sm">Fällig am<input type="date" className={feld} value={faellig} onChange={(e) => setFaellig(e.target.value)} /></label>
          <label className="text-sm">Bezug<select className={feld} value={art} onChange={(e) => { setArt(e.target.value); setBezugId(''); setBezugLabel(''); setSuche('') }}>{BEZUG_ARTEN.map((b) => <option key={b} value={b}>{BEZUG_LABEL[b]}</option>)}</select></label>
          {art !== 'allgemein' && verantwortlich && (
            <div className="text-sm">
              <label>Auswählen (suchen)<input className={feld} value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Name oder Nummer tippen" /></label>
              <select className={`${feld} mt-1`} size={4} value={bezugId} onChange={(e) => { setBezugId(e.target.value); setBezugLabel(optionen.find((o) => o.id === e.target.value)?.label.slice(0, 120) || '') }} aria-label="Bezug auswählen">
                {optionen.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              {bezugLabel && <div className="mt-1 text-xs text-slate-600">Gewählt: {bezugLabel}</div>}
            </div>
          )}
          {art !== 'allgemein' && !verantwortlich && <label className="text-sm">Bezeichnung (Nummer/Name)<input className={feld} value={bezugLabel} onChange={(e) => setBezugLabel(e.target.value)} maxLength={120} /></label>}
          <label className="sm:col-span-2 text-sm">Beschreibung (optional)<textarea className={feld} rows={2} value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} maxLength={2000} /></label>
        </div>
        <button type="button" className={`${primaer} mt-3`} disabled={sendet || !(erw.personId ? erw.titel : titel).trim()} onClick={anlegen}>Aufgabe anlegen</button>
        {hinweis && <p role="status" className="mt-2 text-sm text-slate-700" data-testid="aufgabe-hinweis">{hinweis}</p>}
      </section>

      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        {verantwortlich && (
          <div className="flex gap-1" role="group" aria-label="Ansicht">
            <button type="button" className={`${knopf} ${scope === 'meine' ? 'border-amber-500 bg-amber-50' : ''}`} onClick={() => setScope('meine')}>Meine Aufgaben</button>
            <button type="button" className={`${knopf} ${scope === 'alle' ? 'border-amber-500 bg-amber-50' : ''}`} onClick={() => setScope('alle')}>Alle Aufgaben</button>
            <label className="flex items-center gap-1.5 text-xs text-slate-600" title="Standard: Die Zahlen im Menü zählen nur Ihre eigenen Aufgaben">
              <input type="checkbox" checked={menueAlle} onChange={(e) => { setMenueAlle(e.target.checked); try { window.localStorage.setItem(AUFGABEN_MENUE_ALLE, e.target.checked ? '1' : '0') } catch {} window.dispatchEvent(new Event(AUFGABEN_MENUE_EVENT)) }} data-testid="aufgaben-menue-alle" />
              Menü-Zahlen: alle Aufgaben zählen
            </label>
          </div>
        )}
        <label className="flex items-center gap-2"><input type="checkbox" checked={nurOffen} onChange={(e) => setNurOffen(e.target.checked)} />Nur offene</label>
      </div>

      {laedt ? <p className="text-sm text-slate-500">Lädt …</p> : liste.length === 0 ? <p className="text-sm text-slate-500">Keine Aufgaben.</p> : (
        <ul className="space-y-2">
          {markiert && !laedt && !liste.some((a) => a.id === markiert) && <li className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="aufgabe-markiert-fehlt">Die Aufgabe aus dem Link steht nicht in dieser Ansicht. Sie ist vielleicht schon erledigt – dann oben „Nur offene“ abwählen.</li>}
          {liste.map((a) => {
            const link = a.bezug_link || null
            return (
              <li key={a.id} data-testid={a.id === markiert ? 'aufgabe-markiert' : undefined}
                ref={a.id === markiert ? (el) => { if (el && !gerollt.current) { gerollt.current = true; el.scrollIntoView({ block: 'center' }) } } : undefined}
                className={`flex items-start gap-3 rounded-lg border bg-white p-3 ${a.id === markiert ? 'border-amber-500 ring-2 ring-amber-300' : 'border-slate-200'}`}>
                <input type="checkbox" className="mt-1 h-5 w-5" checked={a.erledigt} onChange={() => haken(a)} aria-label={`${a.titel} erledigt`} />
                <div className="min-w-0 flex-1">
                  <div className={a.erledigt ? 'text-slate-400 line-through' : 'font-medium'}>{a.titel}</div>
                  {a.beschreibung && <div className="text-sm text-slate-600">{a.beschreibung}</div>}
                  {a.erledigt && a.erledigt_notiz && <div className="mt-1 whitespace-pre-line rounded-md bg-slate-50 px-2 py-1 text-sm text-slate-700" data-testid="aufgabe-erledigt-notiz-anzeige">Notiz: {a.erledigt_notiz}</div>}
                  <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-600">
                    {a.faellig && <span className={marke[a.status]}>{a.status === 'ueberfaellig' ? 'Überfällig seit ' : 'Fällig '}{de(a.faellig)}</span>}
                    {scope === 'alle' && <span>Zuständig: {a.zugewiesen_an === ich ? 'ich' : a.zugewiesen_name || 'niemand'}</span>}
                    {a.bezug_art !== 'allgemein' && (a.bezug_label || link) && <span>{BEZUG_LABEL[a.bezug_art as keyof typeof BEZUG_LABEL] || a.bezug_art}: {link ? <Link className="underline" href={link}>{a.bezug_label || 'öffnen'}</Link> : a.bezug_label}</span>}
                  </div>
                </div>
                {verantwortlich && <button type="button" className={knopf} onClick={() => loeschen(a)}>Löschen</button>}
              </li>
            )
          })}
        </ul>
      )}
      {abrechnung && (abrechnung.punkte.length > 0 || abrechnung.miete > 0) && (
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4" aria-label="Noch abzurechnen" data-testid="aufgaben-abrechnung">
          <h2 className="mb-1 font-semibold">Noch abzurechnen ({abrechnung.punkte.length + (abrechnung.miete > 0 ? 1 : 0)})</h2>
          <p className="mb-3 text-xs text-slate-500">Aktive Aufträge mit gestelltem Gerüst, zu denen es noch keine Rechnung gibt. Ein Punkt verschwindet von selbst, sobald die Rechnung geschrieben ist. Wähle rechts die Person, die sich darum kümmert – sie bekommt die Aufgabe und eine Mail.</p>
          {zuweisFehler && <div role="alert" className="mb-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{zuweisFehler}</div>}
          <ul className="space-y-2">
            {abrechnung.miete > 0 && (
              <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
                <div className="min-w-0"><div className="font-medium">{abrechnung.miete} {abrechnung.miete === 1 ? 'Mietrechnung' : 'Mietrechnungen'} für diesen Monat fällig</div><div className="text-sm text-slate-600">Mit einem Klick je Baustelle anlegen.</div></div>
                <a className={knopf} href="/monatsabrechnung">Mietrechnungen anlegen</a>
              </li>
            )}
            {abrechnung.punkte.map((p) => (
              <li key={p.projectId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3" data-testid="aufgaben-abrechnung-punkt">
                <div className="min-w-0">
                  <a className="font-medium underline decoration-slate-300 underline-offset-2 hover:decoration-slate-600" href={abrechnungLink(p)} data-testid="aufgaben-abrechnung-link">{p.bezugLabel || 'Baustelle'}</a>
                  {p.beginn && <div className="text-sm text-slate-600">Beginn {de(p.beginn)}</div>}
                  <div className={`text-sm ${p.fehlt.length ? 'text-amber-800' : 'text-emerald-800'}`}>
                    {p.fehlt.length ? <>Es fehlt: {p.fehlt.join(', ')} · <a className="underline" href={`/aufmass/cockpit/${p.projectId}`}>Aufmaß öffnen</a></> : 'Alle Angaben vorhanden, Rechnung kann geschrieben werden.'}
                  </div>
                </div>
                {p.aufgabe
                  ? <span className="text-sm text-slate-600" data-testid="aufgaben-abrechnung-verteilt">Verteilt{p.aufgabe.zugewiesenName ? ` an ${p.aufgabe.zugewiesenName}` : ''}</span>
                  : (
                    <select className={`${feld} w-auto min-w-[12rem]`} value="" disabled={zuweist !== null} aria-label={`${p.bezugLabel}: zuweisen an`} data-testid="aufgaben-abrechnung-zuweisen"
                      onChange={(e) => { if (e.target.value) void weiseZu(p, e.target.value) }}>
                      <option value="">{zuweist === p.projectId ? 'Wird zugewiesen …' : 'Zuweisen an …'}</option>
                      {personen.map((x) => <option key={x.id} value={x.id}>{x.name}{x.id === ich ? ' (ich)' : ''}</option>)}
                    </select>
                  )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {frage && <AufgabeErledigtDialog titel={frage.titel} mitTermin={istTerminAufgabe(frage.titel, frage.bezug_id)} onBestaetigen={erledigen} onAbbrechen={() => setFrage(null)} />}
    </main>
  )
}

export default function AufgabenSeite() {
  return <Suspense fallback={null}><AufgabenInhalt /></Suspense>
}
