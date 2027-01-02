'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ANHANG_BUCKET, groesseText, pruefeAnhang } from '@/lib/rechnung-anhang'
import {
  VERTRAG_ARTEN, VERTRAG_STATI, STAND_TEXT, artLabel, statusLabel, vertragNummer, type FristStand,
} from '@/lib/vertraege'

// ============================================================
// SCAFFOLD OS – Verträge: Kunden, Lieferanten/Dienstleister, Nachunternehmer, Mitarbeiter (Mitarbeiter nur Administrator).
// Liste mit Fristen oben (dringendes zuerst), Details mit Dokumenten rechts; Seltenes unter „Weitere Angaben“.
// ============================================================

interface Vertrag {
  id: string; vertrag_nr: number; art: string; titel: string; partner: string | null; partner_text: string | null
  kunde_id: string | null; nachunternehmer_id: string | null; mitarbeiter_id: string | null
  beginn: string | null; ende: string | null; kuendigungsfrist_tage: number | null; verlaengerung_monate: number | null
  wert_eur: number | null; notiz: string | null; status: string; gekuendigt_am: string | null
  stand: FristStand; kuendigung_bis: string | null; aktuelles_ende: string | null
}
interface Option { id: string; name: string }
interface Dok { id: string; file_name: string; size_bytes: number; created_at: string }

const knopf = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50'
const primaer = 'rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900 disabled:opacity-50'
const feld = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'
const de = (d: string | null) => (d ? d.split('-').reverse().join('.') : '–')
const euro = (n: number | null) => (n == null ? '–' : n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }))
const farbe: Record<FristStand, string> = {
  dringend: 'bg-red-100 text-red-800', abgelaufen: 'bg-red-100 text-red-800', frist_vorbei: 'bg-orange-100 text-orange-800',
  bald: 'bg-amber-100 text-amber-900', ok: 'bg-green-100 text-green-800', unbefristet: 'bg-slate-100 text-slate-700', inaktiv: 'bg-slate-100 text-slate-500',
}
const kurzText = (v: Vertrag) => (v.stand === 'inaktiv' ? statusLabel(v.status) : v.stand === 'ok' ? 'Läuft' : v.stand === 'bald' ? 'Bald kündigen' : v.stand === 'dringend' ? 'Jetzt kündigen?' : v.stand === 'frist_vorbei' ? 'Verlängert' : v.stand === 'abgelaufen' ? 'Abgelaufen' : 'Unbefristet')

const LEER = { art: 'kunde', titel: '', partner_text: '', kunde_id: '', nachunternehmer_id: '', mitarbeiter_id: '', beginn: '', ende: '', kuendigungsfrist_tage: '', verlaengerung_monate: '', wert_eur: '', notiz: '' }

async function api(pfad: string, methode: string, body?: unknown) {
  const res = await fetch(pfad, { method: methode, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
  const j = await res.json().catch(() => ({}))
  if (!res.ok || j.success === false) throw new Error(j.error || 'Fehler')
  return j
}

export default function VertraegeSeite() {
  const [liste, setListe] = useState<Vertrag[]>([])
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState('')
  const [tabelleFehlt, setTabelleFehlt] = useState(false)
  const [rolle, setRolle] = useState('')
  const [kunden, setKunden] = useState<Option[]>([])
  const [nus, setNus] = useState<Option[]>([])
  const [personen, setPersonen] = useState<Option[]>([])
  const [reiter, setReiter] = useState<'alle' | string>('alle')
  const [nurAktive, setNurAktive] = useState(true)
  const [auswahl, setAuswahl] = useState<string | null>(null)
  const [neu, setNeu] = useState(false)
  const [form, setForm] = useState({ ...LEER })
  const [arbeitet, setArbeitet] = useState(false)

  const laden = useCallback(async () => {
    try {
      const [l, o] = await Promise.all([api('/api/vertraege', 'GET'), api('/api/vertraege?optionen=1', 'GET')])
      setListe(l.vertraege || []); setTabelleFehlt(!!l.tabelleFehlt)
      setRolle(o.rolle || ''); setKunden(o.kunden || []); setNus(o.nachunternehmer || []); setPersonen(o.personen || [])
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen') } finally { setLaedt(false) }
  }, [])
  useEffect(() => { laden() }, [laden])

  const arten = VERTRAG_ARTEN.filter((a) => a.id !== 'mitarbeiter' || rolle === 'admin')
  const sichtbar = liste.filter((v) => (reiter === 'alle' || v.art === reiter) && (!nurAktive || v.status === 'aktiv'))
  const dringend = liste.filter((v) => v.stand === 'dringend' || v.stand === 'abgelaufen')
  const gewaehlt = liste.find((v) => v.id === auswahl) || null

  async function anlegen() {
    setArbeitet(true); setFehler(''); setMeldung('')
    try {
      const j = await api('/api/vertraege', 'POST', { ...form, kuendigungsfrist_tage: form.kuendigungsfrist_tage || null, verlaengerung_monate: form.verlaengerung_monate || null, wert_eur: form.wert_eur || null, beginn: form.beginn || null, ende: form.ende || null, kunde_id: form.kunde_id || null, nachunternehmer_id: form.nachunternehmer_id || null, mitarbeiter_id: form.mitarbeiter_id || null })
      setMeldung(`Vertrag ${vertragNummer(j.vertrag_nr)} angelegt.`)
      setNeu(false); setForm({ ...LEER }); await laden(); setAuswahl(j.id)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') } finally { setArbeitet(false) }
  }

  const istNeuLeer = !form.titel.trim()

  return (
    <div className="mx-auto max-w-6xl p-4" data-testid="vertraege-seite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold">Verträge</h1>
        <button type="button" className={primaer} onClick={() => { setNeu(true); setAuswahl(null); setForm({ ...LEER }); setFehler(''); setMeldung('') }} data-testid="vertrag-neu">Neuer Vertrag</button>
      </div>

      {tabelleFehlt && <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" data-testid="vertraege-migration">Bitte einmal <code>supabase/phase-249-vertraege.sql</code> im SQL-Editor ausführen.</div>}
      {fehler && <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800" data-testid="vertraege-fehler">{fehler}</div>}
      {meldung && <div className="mt-3 rounded-lg bg-green-50 p-3 text-sm text-green-800" data-testid="vertraege-meldung">{meldung}</div>}

      {dringend.length > 0 && (
        <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900" data-testid="vertraege-dringend">
          <strong>{dringend.length} {dringend.length === 1 ? 'Vertrag braucht' : 'Verträge brauchen'} jetzt Aufmerksamkeit:</strong>{' '}
          {dringend.slice(0, 5).map((v) => `${v.titel} (${v.stand === 'abgelaufen' ? 'abgelaufen' : `Kündigung bis ${de(v.kuendigung_bis)}`})`).join(' · ')}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1" role="tablist" data-testid="vertraege-reiter">
        {[{ id: 'alle', label: 'Alle' }, ...arten].map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={reiter === a.id} data-testid={`vertraege-reiter-${a.id}`}
            onClick={() => setReiter(a.id)} className={`rounded-lg border px-3 py-1.5 text-sm ${reiter === a.id ? 'border-amber-500 bg-amber-50 font-semibold' : 'border-slate-300 bg-white'}`}>
            {a.label} ({liste.filter((v) => (a.id === 'alle' || v.art === a.id) && (!nurAktive || v.status === 'aktiv')).length})
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-sm"><input type="checkbox" checked={nurAktive} onChange={(e) => setNurAktive(e.target.checked)} data-testid="vertraege-nur-aktive" />Nur aktive</label>
      </div>

      <div className="mt-3 grid gap-4 md:grid-cols-[1fr_1fr]">
        <div>
          {laedt ? <p className="text-sm text-slate-500">Lädt …</p> : sichtbar.length === 0 ? (
            <p className="text-sm text-slate-500" data-testid="vertraege-leer">Keine Verträge in dieser Ansicht.</p>
          ) : (
            <ul className="space-y-2">
              {sichtbar.map((v) => (
                <li key={v.id}>
                  <button type="button" onClick={() => { setAuswahl(v.id); setNeu(false); setFehler(''); setMeldung('') }} data-testid={`vertrag-${v.id}`}
                    className={`w-full rounded-lg border bg-white p-3 text-left ${auswahl === v.id ? 'border-amber-500' : 'border-slate-200'}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold">{v.titel}</span>
                      <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${farbe[v.stand]}`}>{kurzText(v)}</span>
                    </div>
                    <div className="mt-0.5 text-sm text-slate-600">{vertragNummer(v.vertrag_nr)} · {artLabel(v.art)}{v.partner ? ` · ${v.partner}` : ''}</div>
                    <div className="text-sm text-slate-600">{v.ende ? `Ende ${de(v.aktuelles_ende)}${v.kuendigung_bis && v.status === 'aktiv' ? ` · Kündigung bis ${de(v.kuendigung_bis)}` : ''}` : 'Unbefristet'}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          {neu && (
            <div className="rounded-lg border border-slate-200 bg-white p-3" data-testid="vertrag-formular">
              <h2 className="font-semibold">Neuer Vertrag</h2>
              <Felder form={form} setForm={setForm} arten={arten} kunden={kunden} nus={nus} personen={personen} />
              <div className="mt-3 flex gap-2">
                <button type="button" className={primaer} disabled={arbeitet || istNeuLeer} onClick={anlegen} data-testid="vertrag-speichern">Vertrag anlegen</button>
                <button type="button" className={knopf} onClick={() => setNeu(false)}>Abbrechen</button>
              </div>
            </div>
          )}
          {!neu && gewaehlt && <Detail key={gewaehlt.id} v={gewaehlt} kunden={kunden} nus={nus} personen={personen} arten={arten} onGeaendert={async (m) => { setMeldung(m); setFehler(''); await laden() }} onFehler={setFehler} />}
          {!neu && !gewaehlt && !laedt && <p className="text-sm text-slate-500">Wähle links einen Vertrag oder lege einen neuen an.</p>}
        </div>
      </div>
    </div>
  )
}

type FormWerte = typeof LEER

function Felder({ form, setForm, arten, kunden, nus, personen }: { form: FormWerte; setForm: (f: FormWerte) => void; arten: readonly { id: string; label: string }[]; kunden: Option[]; nus: Option[]; personen: Option[] }) {
  const set = (k: keyof FormWerte, v: string) => setForm({ ...form, [k]: v })
  const auswahlListe = form.art === 'kunde' ? kunden : form.art === 'nachunternehmer' ? nus : form.art === 'mitarbeiter' ? personen : null
  const partnerFeld = form.art === 'kunde' ? 'kunde_id' : form.art === 'nachunternehmer' ? 'nachunternehmer_id' : 'mitarbeiter_id'
  return (
    <div className="mt-2 space-y-2">
      <label className="block text-sm">Art
        <select className={feld} value={form.art} onChange={(e) => setForm({ ...form, art: e.target.value, kunde_id: '', nachunternehmer_id: '', mitarbeiter_id: '', partner_text: '' })} data-testid="vertrag-art">
          {arten.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </label>
      <label className="block text-sm">Titel
        <input className={feld} value={form.titel} onChange={(e) => set('titel', e.target.value)} placeholder="z. B. Wartungsvertrag Hebebühne" data-testid="vertrag-titel" />
      </label>
      {auswahlListe ? (
        <label className="block text-sm">{form.art === 'kunde' ? 'Kunde' : form.art === 'nachunternehmer' ? 'Nachunternehmer' : 'Mitarbeiter'}
          <select className={feld} value={form[partnerFeld as keyof FormWerte]} onChange={(e) => set(partnerFeld as keyof FormWerte, e.target.value)} data-testid="vertrag-partner-auswahl">
            <option value="">Bitte wählen</option>
            {auswahlListe.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
      ) : (
        <label className="block text-sm">Vertragspartner
          <input className={feld} value={form.partner_text} onChange={(e) => set('partner_text', e.target.value)} placeholder="z. B. Autohaus Müller" data-testid="vertrag-partner-text" />
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm">Beginn<input type="date" className={feld} value={form.beginn} onChange={(e) => set('beginn', e.target.value)} data-testid="vertrag-beginn" /></label>
        <label className="block text-sm">Ende (leer = unbefristet)<input type="date" className={feld} value={form.ende} onChange={(e) => set('ende', e.target.value)} data-testid="vertrag-ende" /></label>
        <label className="block text-sm">Kündigungsfrist (Tage)<input inputMode="numeric" className={feld} value={form.kuendigungsfrist_tage} onChange={(e) => set('kuendigungsfrist_tage', e.target.value)} data-testid="vertrag-frist" /></label>
        <label className="block text-sm">Verlängert sich um (Monate)<input inputMode="numeric" className={feld} value={form.verlaengerung_monate} onChange={(e) => set('verlaengerung_monate', e.target.value)} placeholder="leer = keine" data-testid="vertrag-verlaengerung" /></label>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-slate-600" data-testid="vertrag-weitere">Weitere Angaben (Wert, Notiz)</summary>
        <div className="mt-2 space-y-2">
          <label className="block">Vertragswert (Euro)<input inputMode="decimal" className={feld} value={form.wert_eur} onChange={(e) => set('wert_eur', e.target.value)} data-testid="vertrag-wert" /></label>
          <label className="block">Notiz<textarea rows={3} className={feld} value={form.notiz} onChange={(e) => set('notiz', e.target.value)} data-testid="vertrag-notiz" /></label>
        </div>
      </details>
    </div>
  )
}

function Detail({ v, kunden, nus, personen, arten, onGeaendert, onFehler }: { v: Vertrag; kunden: Option[]; nus: Option[]; personen: Option[]; arten: readonly { id: string; label: string }[]; onGeaendert: (m: string) => Promise<void>; onFehler: (m: string) => void }) {
  const start = useMemo<FormWerte>(() => ({
    art: v.art, titel: v.titel, partner_text: v.partner_text || '', kunde_id: v.kunde_id || '', nachunternehmer_id: v.nachunternehmer_id || '', mitarbeiter_id: v.mitarbeiter_id || '',
    beginn: v.beginn || '', ende: v.ende || '', kuendigungsfrist_tage: v.kuendigungsfrist_tage?.toString() ?? '', verlaengerung_monate: v.verlaengerung_monate?.toString() ?? '',
    wert_eur: v.wert_eur?.toString() ?? '', notiz: v.notiz || '',
  }), [v])
  const [bearbeiten, setBearbeiten] = useState(false)
  const [form, setForm] = useState<FormWerte>(start)
  const [arbeitet, setArbeitet] = useState(false)

  async function aendern(updates: Record<string, unknown>, text: string) {
    setArbeitet(true)
    try { await api('/api/vertraege', 'PATCH', { id: v.id, ...updates }); setBearbeiten(false); await onGeaendert(text) } catch (e) { onFehler(e instanceof Error ? e.message : 'Fehler') } finally { setArbeitet(false) }
  }
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3" data-testid="vertrag-detail">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{v.titel}</h2>
        <span className={`rounded px-2 py-0.5 text-xs ${farbe[v.stand]}`} data-testid="vertrag-stand">{v.stand === 'inaktiv' ? statusLabel(v.status) : STAND_TEXT[v.stand]}</span>
      </div>
      <div className="text-sm text-slate-600">{vertragNummer(v.vertrag_nr)} · {artLabel(v.art)}{v.partner ? ` · ${v.partner}` : ''}</div>

      {!bearbeiten ? (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-sm" data-testid="vertrag-daten">
            <dt className="text-slate-500">Beginn</dt><dd>{de(v.beginn)}</dd>
            <dt className="text-slate-500">Ende</dt><dd>{v.ende ? de(v.aktuelles_ende) : 'Unbefristet'}{v.ende && v.aktuelles_ende !== v.ende ? ` (verlängert, ursprünglich ${de(v.ende)})` : ''}</dd>
            <dt className="text-slate-500">Kündigungsfrist</dt><dd>{v.kuendigungsfrist_tage == null ? '–' : `${v.kuendigungsfrist_tage} Tage`}</dd>
            <dt className="text-slate-500">Kündigung bis</dt><dd>{v.status === 'aktiv' ? de(v.kuendigung_bis) : '–'}</dd>
            <dt className="text-slate-500">Verlängerung</dt><dd>{v.verlaengerung_monate ? `automatisch um ${v.verlaengerung_monate} Monate` : 'keine'}</dd>
          </dl>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-slate-600">Weitere Angaben</summary>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
              <dt className="text-slate-500">Vertragswert</dt><dd>{euro(v.wert_eur)}</dd>
              {v.gekuendigt_am && (<><dt className="text-slate-500">Gekündigt am</dt><dd>{de(v.gekuendigt_am)}</dd></>)}
              <dt className="text-slate-500">Notiz</dt><dd className="whitespace-pre-wrap">{v.notiz || '–'}</dd>
            </dl>
          </details>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={knopf} onClick={() => { setForm(start); setBearbeiten(true) }} data-testid="vertrag-bearbeiten">Bearbeiten</button>
            {v.status === 'aktiv' && <button type="button" className={knopf} disabled={arbeitet} onClick={() => aendern({ status: 'gekuendigt', gekuendigt_am: heute }, 'Als gekündigt vermerkt.')} data-testid="vertrag-gekuendigt">Als gekündigt vermerken</button>}
            {v.status === 'aktiv' && <button type="button" className={knopf} disabled={arbeitet} onClick={() => aendern({ status: 'beendet' }, 'Als beendet vermerkt.')} data-testid="vertrag-beendet">Als beendet vermerken</button>}
            {v.status !== 'aktiv' && <button type="button" className={knopf} disabled={arbeitet} onClick={() => aendern({ status: 'aktiv', gekuendigt_am: null }, 'Wieder aktiv.')} data-testid="vertrag-aktiv">Wieder aktiv setzen</button>}
          </div>
        </>
      ) : (
        <>
          <Felder form={form} setForm={setForm} arten={arten.filter((a) => a.id === v.art)} kunden={kunden} nus={nus} personen={personen} />
          <div className="mt-3 flex gap-2">
            <button type="button" className={primaer} disabled={arbeitet || !form.titel.trim()} data-testid="vertrag-aenderung-speichern"
              onClick={() => aendern({ titel: form.titel, partner_text: form.partner_text, kunde_id: form.kunde_id || null, nachunternehmer_id: form.nachunternehmer_id || null, mitarbeiter_id: form.mitarbeiter_id || null, beginn: form.beginn || null, ende: form.ende || null, kuendigungsfrist_tage: form.kuendigungsfrist_tage || null, verlaengerung_monate: form.verlaengerung_monate || null, wert_eur: form.wert_eur || null, notiz: form.notiz }, 'Gespeichert.')}>Speichern</button>
            <button type="button" className={knopf} onClick={() => setBearbeiten(false)}>Abbrechen</button>
          </div>
        </>
      )}
      <Dokumente vertragId={v.id} onFehler={onFehler} />
    </div>
  )
}

function Dokumente({ vertragId, onFehler }: { vertragId: string; onFehler: (m: string) => void }) {
  const [dokumente, setDokumente] = useState<Dok[]>([])
  const [aktiv, setAktiv] = useState<string | null>(null)
  const eingabe = useRef<HTMLInputElement>(null)
  const neuLaden = useCallback(async () => {
    try { setDokumente((await api(`/api/vertraege/dokumente?vertrag_id=${vertragId}`, 'GET')).dokumente || []) } catch { /* Liste bleibt leer */ }
  }, [vertragId])
  useEffect(() => { neuLaden() }, [neuLaden])

  async function hochladen(dateien: FileList | null) {
    if (!dateien?.length) return
    for (const datei of Array.from(dateien)) {
      const p = pruefeAnhang({ name: datei.name, size: datei.size })
      if (!p.ok) { onFehler(`${datei.name}: ${p.fehler}`); continue }
      setAktiv(datei.name)
      let angelegt: string | null = null
      try {
        const j = await api('/api/vertraege/dokumente', 'POST', { vertrag_id: vertragId, file_name: datei.name, size: datei.size })
        angelegt = j.id
        const { error } = await createClient().storage.from(ANHANG_BUCKET).uploadToSignedUrl(j.path, j.token, datei, { contentType: j.mime })
        if (error) throw new Error(error.message)
        await api('/api/vertraege/dokumente', 'PATCH', { id: j.id })
        angelegt = null
      } catch (e) {
        if (angelegt) await fetch(`/api/vertraege/dokumente?id=${angelegt}`, { method: 'DELETE' }).catch(() => undefined)
        onFehler(`${datei.name}: ${e instanceof Error ? e.message : 'Fehler'}`)
      }
    }
    setAktiv(null)
    if (eingabe.current) eingabe.current.value = ''
    await neuLaden()
  }
  async function oeffnen(d: Dok) {
    try { const j = await api(`/api/vertraege/dokumente?id=${d.id}`, 'GET'); window.open(j.url, '_blank', 'noopener') } catch (e) { onFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  async function entfernen(d: Dok) {
    if (!window.confirm(`„${d.file_name}“ löschen?`)) return
    try { await api(`/api/vertraege/dokumente?id=${d.id}`, 'DELETE'); await neuLaden() } catch (e) { onFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  return (
    <div className="mt-4 border-t border-slate-200 pt-3 text-sm" data-testid="vertrag-dokumente">
      <div className="flex items-center gap-2">
        <span className="font-semibold">Dokumente</span>
        <button type="button" className={knopf} disabled={!!aktiv} onClick={() => eingabe.current?.click()} data-testid="vertrag-dokument-hinzufuegen">{aktiv ? `Lädt ${aktiv} …` : 'Dokument hinzufügen'}</button>
        <input ref={eingabe} type="file" multiple className="hidden" onChange={(e) => hochladen(e.target.files)} data-testid="vertrag-datei" />
      </div>
      {dokumente.length === 0 ? <p className="mt-1 text-slate-500">Noch keine Dokumente.</p> : (
        <ul className="mt-1 space-y-1">
          {dokumente.map((d) => (
            <li key={d.id} className="flex items-center gap-2">
              <button type="button" className="text-left hover:underline" onClick={() => oeffnen(d)} data-testid={`vertrag-dokument-${d.id}`}>{d.file_name}</button>
              <span className="text-slate-500">{groesseText(d.size_bytes)}</span>
              <button type="button" className="ml-auto text-slate-500 hover:text-red-600" onClick={() => entfernen(d)} aria-label={`${d.file_name} löschen`}>Löschen</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
