'use client'

import { speicherKnopf } from '@/lib/speicher-knopf'
import { use, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import AbgabeBereich from '@/components/ausschreibung/Abgabe'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { mimeVon } from '@/lib/ausschreibung-import'
import {
  ABGABE_LABEL, ABGABEN, AUSGEFUELLT_ENDUNGEN, AUSSCHREIBUNG_STATUS, AUSSCHREIBUNG_STATUS_LABEL, BEHANDLUNG_LABEL, BEHANDLUNGEN, DATEI_STATUS, DATEI_STATUS_LABEL, KATEGORIE_LABEL,
  LIMITS, fristLage, fristText, groesseText, kennzahlen,
  type Abgabe, type AusschreibungStatus, type Behandlung, type DateiStatus, type Kategorie,
} from '@/lib/ausschreibung'

// ============================================================
// SCAFFOLD OS – Ausschreibung bearbeiten (Paket 1): Eckdaten, Fristen, Kennzahlen und die Dateien nach Arbeitsbereich.
// Je Datei: ansehen, herunterladen, Einordnung und Stand ändern; Word-Formblätter lassen sich am Bildschirm ausfüllen (Paket 2),
// das Leistungsverzeichnis kalkulieren (Paket 3); unten die Prüfung, die Freigabe, das Abgabepaket und der Abgabebeleg (Pakete 4 und 5).
// ============================================================

interface Ausschreibung { id: string; titel: string; vergabenummer: string | null; auftraggeber: string | null; massnahme: string | null; leistung: string | null; angebotsfrist: string | null; bindefrist: string | null; status: AusschreibungStatus; notiz: string | null; paket_name: string | null; created_at: string; plattform_url?: string | null; freigabe_von?: string | null; freigabe_am?: string | null; customer_id?: string | null; beleg_name?: string | null; abgegeben_am?: string | null }
interface Datei { id: string; name: string; ordner: string; groesse: number; hochgeladen: boolean; kategorie: Kategorie; behandlung: Behandlung; abgabe: Abgabe; separat: boolean; formblatt: string | null; felder: number; hinweis: string | null; status: DateiStatus; summe_netto?: number | null; werte: Record<string, string | boolean> | null; nicht_noetig_grund?: string | null; ausgefuellt_name?: string | null; ausgefuellt_am?: string | null }

const jetztLokal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }
const feld = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm'
const klein = 'rounded border border-slate-300 bg-white px-2 py-1 text-xs'
const STATUS_FARBE: Record<DateiStatus, string> = { offen: 'bg-slate-100 text-slate-700', in_arbeit: 'bg-amber-100 text-amber-800', fertig: 'bg-green-100 text-green-800', nicht_noetig: 'bg-slate-100 text-slate-500' }

export default function AusschreibungSeite({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const [a, setA] = useState<Ausschreibung | null>(null)
  const [dateien, setDateien] = useState<Datei[]>([])
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState('')
  const [bearbeiten, setBearbeiten] = useState(false)
  const [kopfGespeichert, setKopfGespeichert] = useState(false)
  const [kopfArbeit, setKopfArbeit] = useState('')
  const [rolle, setRolle] = useState('')
  const dateiEingabe = useRef<HTMLInputElement>(null)
  const [ziel, setZiel] = useState<string | null>(null)
  const [ladeId, setLadeId] = useState<string | null>(null)
  const [hochlade, setHochlade] = useState('')
  const [form, setForm] = useState({ titel: '', vergabenummer: '', auftraggeber: '', angebotsfrist: '', bindefrist: '', notiz: '' })
  // Kunde zur Ausschreibung verknüpfen (nur gesendet, wenn die Auswahl geändert wurde)
  const [kunden, setKunden] = useState<{ id: string; name: string }[]>([])
  const [kundeWahl, setKundeWahl] = useState<string | null>(null)
  useEffect(() => {
    let aktiv = true
    fetch('/api/kunden').then((r) => r.json()).then((j) => { if (aktiv) setKunden((j.kunden || j.customers || []).map((x: { id: string; name: string }) => ({ id: x.id, name: x.name })).sort((p: { name: string }, q: { name: string }) => p.name.localeCompare(q.name, 'de'))) }).catch(() => {})
    return () => { aktiv = false }
  }, [])

  const lade = useCallback(() => {
    fetch(`/api/ausschreibungen?id=${id}`, { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (j.success) { setA(j.ausschreibung); setDateien(j.dateien || []); setRolle(j.rolle || ''); setFehler('') } else setFehler(j.error || 'Die Ausschreibung konnte nicht geladen werden.') })
      .catch(() => setFehler('Die Ausschreibung konnte nicht geladen werden.'))
  }, [id])
  useEffect(() => { lade() }, [lade])

  async function aendereKopf(werte: Record<string, unknown>): Promise<boolean> {
    setMeldung('')
    try {
      const r = await fetch('/api/ausschreibungen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...werte }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) { setMeldung(j.error || 'Speichern fehlgeschlagen.'); return false }
      setA(j.ausschreibung); return true
    } catch { setMeldung('Speichern fehlgeschlagen: keine Verbindung zum Server. Bitte erneut versuchen.'); return false }
  }
  async function aendereDatei(dateiId: string, werte: Record<string, unknown>) {
    setMeldung('')
    const r = await fetch('/api/ausschreibungen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ datei_id: dateiId, ...werte }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung(j.error || 'Speichern fehlgeschlagen.'); return }
    setDateien((l) => l.map((d) => (d.id === dateiId ? j.datei : d)))
    // jede Änderung an einer Unterlage hebt eine erteilte Freigabe auf
    setA((alt) => (alt?.freigabe_am ? { ...alt, freigabe_am: null, freigabe_von: null } : alt))
  }
  function aendereStand(d: Datei, status: string) {
    if (status !== 'nicht_noetig') { void aendereDatei(d.id, { status }); return }
    // „nicht nötig“ nur mit Begründung: Sie steht später in der Prüfung vor der Abgabe
    const grund = window.prompt(`Warum ist „${d.name}“ nicht nötig? Die Begründung steht später in der Prüfung vor der Abgabe.`, d.nicht_noetig_grund || '')
    if (grund === null) return
    if (grund.trim().length < 3) { setMeldung('Bitte kurz begründen, warum diese Unterlage nicht nötig ist.'); return }
    void aendereDatei(d.id, { status, nicht_noetig_grund: grund.trim() })
  }
  async function dateienHinzu(liste: FileList | null) {
    const dateien = Array.from(liste || [])
    if (!dateien.length) return
    setMeldung('')
    const zuGross = dateien.find((d) => d.size > LIMITS.dateiBytes)
    if (zuGross) { setMeldung(`„${zuGross.name}“ ist zu groß (höchstens 50 MB je Datei).`); return }
    try {
      setHochlade('Dateien werden vorbereitet …')
      const r = await fetch('/api/ausschreibungen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'datei_hinzu', id, dateien: dateien.map((d) => ({ name: d.name, groesse: d.size })) }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Dateien konnten nicht hinzugefügt werden.')
      const speicher = createClient().storage.from(j.bucket)
      const uploads = j.uploads as { id: string; pfad: string; token: string }[]
      const misslungen: string[] = []
      for (let i = 0; i < uploads.length; i++) {
        const u = uploads[i], d = dateien[i]
        setHochlade(`Datei ${i + 1} von ${uploads.length} wird hochgeladen: ${d.name}`)
        let ok = false
        for (let versuch = 0; versuch < 2 && !ok; versuch++) {
          const { error } = await speicher.uploadToSignedUrl(u.pfad, u.token, d, { contentType: mimeVon(d.name), upsert: true })
          ok = !error
        }
        if (ok) await fetch('/api/ausschreibungen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'hochgeladen', ids: [u.id] }) }).catch(() => undefined)
        else misslungen.push(d.name)
      }
      if (misslungen.length) setMeldung(`Diese Dateien konnten nicht hochgeladen werden: ${misslungen.join(', ')}. Bitte erneut versuchen.`)
    } catch (e) { setMeldung((e as Error).message) }
    finally { setHochlade(''); lade() }
  }
  async function oeffne(d: Datei, laden: boolean) {
    setMeldung('')
    // Fenster sofort öffnen (sonst blockt der Browser es nach der Anfrage als Pop-up)
    const fenster = laden ? null : window.open('', '_blank')
    try {
      const r = await fetch(`/api/ausschreibungen?datei=${d.id}${laden ? '&laden=1' : ''}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Datei konnte nicht geöffnet werden.')
      if (fenster) fenster.location.replace(j.url); else window.location.assign(j.url)
    } catch (e) { fenster?.close(); setMeldung((e as Error).message) }
  }
  async function oeffneAusgefuellt(d: Datei, laden: boolean) {
    setMeldung('')
    const fenster = laden ? null : window.open('', '_blank')
    try {
      const r = await fetch(`/api/ausschreibungen?datei=${d.id}&fassung=ausgefuellt${laden ? '&laden=1' : ''}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Datei konnte nicht geöffnet werden.')
      if (fenster) fenster.location.replace(j.url); else window.location.assign(j.url)
    } catch (e) { fenster?.close(); setMeldung((e as Error).message) }
  }
  /** Ausgefüllte Fassung (z. B. außerhalb ausgefülltes PDF) zu einer Unterlage hochladen; sie ersetzt das Original im Abgabepaket. */
  async function ladeAusgefuelltHoch(dateiId: string, datei: File) {
    setMeldung(''); setLadeId(dateiId)
    try {
      const post = async (body: Record<string, unknown>) => {
        const r = await fetch('/api/ausschreibungen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.success) throw new Error(j.error || 'Die ausgefüllte Fassung konnte nicht gespeichert werden.')
        return j
      }
      const j = await post({ aktion: 'ausgefuellt', datei_id: dateiId, name: datei.name, groesse: datei.size })
      const { error } = await createClient().storage.from(j.bucket).uploadToSignedUrl(j.pfad, j.token, datei, { contentType: datei.type || 'application/octet-stream', upsert: true })
      if (error) throw new Error('Die Datei konnte nicht hochgeladen werden.')
      const fertig = await post({ aktion: 'ausgefuellt_fertig', datei_id: dateiId, pfad: j.pfad, name: datei.name, groesse: datei.size })
      setDateien((l) => l.map((d) => (d.id === dateiId ? fertig.datei : d)))
      setA((alt) => (alt?.freigabe_am ? { ...alt, freigabe_am: null, freigabe_von: null } : alt))
    } catch (e) { setMeldung((e as Error).message) } finally { setLadeId(null); setZiel(null); if (dateiEingabe.current) dateiEingabe.current.value = '' }
  }
  async function entferneAusgefuellt(d: Datei) {
    if (!window.confirm(`Die ausgefüllte Fassung von „${d.name}“ entfernen? Das Original bleibt erhalten, der Stand springt auf „in Arbeit“.`)) return
    setMeldung('')
    const r = await fetch('/api/ausschreibungen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'ausgefuellt_entfernen', datei_id: d.id }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung(j.error || 'Entfernen fehlgeschlagen.'); return }
    setDateien((l) => l.map((x) => (x.id === d.id ? j.datei : x)))
    setA((alt) => (alt?.freigabe_am ? { ...alt, freigabe_am: null, freigabe_von: null } : alt))
  }
  async function entferneDatei(d: Datei) {
    if (!window.confirm(`Die Datei „${d.name}“ aus dieser Ausschreibung entfernen? Das kann nicht rückgängig gemacht werden.`)) return
    setMeldung('')
    const r = await fetch('/api/ausschreibungen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'datei_entfernen', datei_id: d.id }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung(j.error || 'Entfernen fehlgeschlagen.'); return }
    setDateien((l) => l.filter((x) => x.id !== d.id))
    setA((alt) => (alt?.freigabe_am ? { ...alt, freigabe_am: null, freigabe_von: null } : alt))
  }
  async function loesche() {
    if (!a || !window.confirm(`Die Ausschreibung „${a.titel}“ mit allen ${dateien.length} Dateien endgültig löschen? Das kann nicht rückgängig gemacht werden.`)) return
    const r = await fetch(`/api/ausschreibungen?id=${id}`, { method: 'DELETE' })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung(j.error || 'Löschen fehlgeschlagen.'); return }
    router.push('/ausschreibungen')
  }

  if (fehler) return <main className="mx-auto max-w-6xl p-4"><div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{fehler}</div><Link href="/ausschreibungen" className="mt-3 inline-block text-sm text-blue-700 underline">Zur Übersicht</Link></main>
  if (!a) return <main className="mx-auto max-w-6xl p-4 text-sm text-slate-500">Lade Ausschreibung …</main>

  const k = kennzahlen(dateien)
  const f = fristLage(a.angebotsfrist, jetztLokal())
  const gl = (x: string | null | undefined) => (x || '').trim()
  const kopfGeaendert = bearbeiten && (gl(form.titel) !== gl(a.titel) || gl(form.vergabenummer) !== gl(a.vergabenummer) || gl(form.auftraggeber) !== gl(a.auftraggeber) || form.angebotsfrist !== (a.angebotsfrist || '').slice(0, 16) || form.bindefrist !== (a.bindefrist || '') || gl(form.notiz) !== gl(a.notiz) || (kundeWahl !== null && kundeWahl !== (a.customer_id ?? '')))
  const kopfKnopf = speicherKnopf(kopfGeaendert, kopfGespeichert, kopfArbeit)
  const fehlend = dateien.filter((d) => !d.hochgeladen)
  const bereiche: { titel: string; text: string; liste: Datei[]; arbeit: boolean }[] = [
    { titel: 'Formulare ausfüllen', text: 'Eigenerklärungen, Angebotsschreiben und weitere Formblätter.', liste: dateien.filter((d) => d.behandlung === 'ausfuellen'), arbeit: true },
    { titel: 'GAEB und Kalkulation', text: 'Leistungsverzeichnis: Preise eintragen und als Angebotsdatei (X84) zurückgeben.', liste: dateien.filter((d) => d.behandlung === 'gaeb'), arbeit: true },
    { titel: 'Projektunterlagen', text: 'Vergabetexte, Pläne, Statik, Fotos und Bauzeitenplan: nur zur Information.', liste: dateien.filter((d) => d.behandlung === 'lesen'), arbeit: false },
  ]
  const kachel = (titel: string, wert: string | number, unter: string) => (
    <div className="rounded-lg border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{titel}</p><p className="text-2xl font-bold">{wert}</p><p className="text-xs text-slate-500">{unter}</p></div>
  )

  return (
    <main className="mx-auto max-w-6xl p-4 text-slate-900">
      <Link href="/ausschreibungen" className="text-sm text-blue-700 hover:underline">← Alle Ausschreibungen</Link>
      <div className="mt-2 mb-4 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold" data-testid="as-kopf-titel">{a.titel}</h1>
          <p className="text-sm text-slate-600">{[a.vergabenummer ? `Vergabenummer ${a.vergabenummer}` : '', a.auftraggeber].filter(Boolean).join(' · ') || 'Vergabenummer und Auftraggeber fehlen noch'}</p>
          {a.customer_id && <p className="text-sm text-slate-600" data-testid="as-kunde">Kunde: <strong>{kunden.find((k) => k.id === a.customer_id)?.name || 'verknüpft'}</strong></p>}
        </div>
        <input id="as-datei-input" data-testid="as-datei-input" type="file" multiple className="hidden" onChange={(e) => { const f = e.target.files; void dateienHinzu(f).finally(() => { e.target.value = '' }) }} />
        <button type="button" data-testid="as-datei-hinzu" disabled={!!hochlade} className="rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50" onClick={() => document.getElementById('as-datei-input')?.click()}>Datei hinzufügen</button>
        <select className={feld + ' !w-auto'} value={a.status} onChange={(e) => void aendereKopf({ status: e.target.value })} aria-label="Stand der Ausschreibung">{AUSSCHREIBUNG_STATUS.map((s) => <option key={s} value={s}>{AUSSCHREIBUNG_STATUS_LABEL[s]}</option>)}</select>
        <button type="button" className="rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50" onClick={() => { if (bearbeiten && kopfGeaendert && !window.confirm('Die Änderungen sind noch nicht gespeichert. Trotzdem schließen?')) return; setKopfGespeichert(false); setMeldung(''); setKundeWahl(null); setForm({ titel: a.titel, vergabenummer: a.vergabenummer || '', auftraggeber: a.auftraggeber || '', angebotsfrist: (a.angebotsfrist || '').slice(0, 16), bindefrist: a.bindefrist || '', notiz: a.notiz || '' }); setBearbeiten(!bearbeiten) }}>{bearbeiten ? 'Schließen' : 'Eckdaten bearbeiten'}</button>
      </div>

      {hochlade && <div data-testid="as-hochlade" className="mb-4 rounded-md border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-800">{hochlade}</div>}
      {meldung && !bearbeiten && <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{meldung}</div>}
      {fehlend.length > 0 && <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">{fehlend.length} Datei(en) wurden beim Import nicht vollständig hochgeladen: {fehlend.slice(0, 5).map((d) => d.name).join(', ')}{fehlend.length > 5 ? ' …' : ''}. Diese Ausschreibung bitte löschen und das Paket erneut importieren.</div>}

      {bearbeiten && (
        <section className="mb-4 rounded-lg border border-slate-300 bg-white p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="text-sm md:col-span-2">Titel<input className={feld} maxLength={200} value={form.titel} onChange={(e) => setForm({ ...form, titel: e.target.value })} /></label>
            <label className="text-sm">Vergabenummer<input className={feld} value={form.vergabenummer} onChange={(e) => setForm({ ...form, vergabenummer: e.target.value })} /></label>
            <label className="text-sm">Auftraggeber / Vergabestelle<input className={feld} value={form.auftraggeber} onChange={(e) => setForm({ ...form, auftraggeber: e.target.value })} /></label>
            <label className="text-sm md:col-span-2">Kunde verknüpfen
              <select className={feld} value={kundeWahl ?? a.customer_id ?? ''} onChange={(e) => { setKundeWahl(e.target.value); const k = kunden.find((x) => x.id === e.target.value); if (k && !form.auftraggeber.trim()) setForm({ ...form, auftraggeber: k.name }) }} data-testid="as-kunde-wahl">
                <option value="">– kein Kunde verknüpft –</option>
                {kunden.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
              </select>
            </label>
            <label className="text-sm">Ablauf der Angebotsfrist<input type="datetime-local" className={feld} value={form.angebotsfrist} onChange={(e) => setForm({ ...form, angebotsfrist: e.target.value })} /></label>
            <label className="text-sm">Bindefrist bis<input type="date" className={feld} value={form.bindefrist} onChange={(e) => setForm({ ...form, bindefrist: e.target.value })} /></label>
            <label className="text-sm md:col-span-2">Notiz<textarea rows={3} className={feld} maxLength={4000} value={form.notiz} onChange={(e) => setForm({ ...form, notiz: e.target.value })} /></label>
          </div>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" data-testid="as-kopf-speichern" data-zustand={kopfKnopf.zustand} disabled={!!kopfArbeit} className={`rounded-md px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${kopfKnopf.klasse}`} onClick={async () => { setKopfArbeit('Speichert …'); try { if (await aendereKopf(kundeWahl === null ? form : { ...form, customer_id: kundeWahl })) { setKopfGespeichert(true); setKundeWahl(null) } } finally { setKopfArbeit('') } }}>{kopfKnopf.text}</button>
            {kopfGeaendert && !kopfArbeit && <span data-testid="as-kopf-hinweis" className="self-center text-xs text-orange-700">Nicht gespeichert – bitte „Speichern“ drücken</span>}
            {meldung && <span data-testid="as-kopf-fehler" className="w-full rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{meldung}</span>}
            <button type="button" className="ml-auto rounded-md border border-red-200 px-4 py-2 text-sm text-red-600 hover:bg-red-50" onClick={loesche}>Ausschreibung löschen</button>
          </div>
        </section>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="as-kennzahlen">
        <div className={`rounded-lg border p-4 ${f.lage === 'abgelaufen' || f.lage === 'heute' ? 'border-red-300 bg-red-50' : f.lage === 'bald' ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`}>
          <p className="text-xs text-slate-500">Angebotsfrist</p><p className="text-base font-bold">{fristText(a.angebotsfrist)}</p>
          <p className="text-xs text-slate-600">{f.lage === 'keine' ? 'nicht eingetragen' : f.lage === 'abgelaufen' ? 'abgelaufen' : f.lage === 'heute' ? 'läuft heute ab' : `noch ${f.tage} Tage`}{a.bindefrist ? ` · Bindefrist ${fristText(a.bindefrist)}` : ''}</p>
        </div>
        {kachel('Dateien', k.gesamt, 'importiert')}
        {kachel('Zu bearbeiten', k.zuBearbeiten, 'Formulare und Leistungsverzeichnis')}
        {kachel('Nur Information', k.nurInformation, 'lesen und ablegen')}
        {kachel('Fertig', `${k.fertig} / ${k.zuBearbeiten}`, `${k.fortschritt} % bearbeitet`)}
      </div>
      <div className="mb-6 h-2 rounded bg-slate-200"><div className="h-2 rounded bg-green-600" style={{ width: `${k.fortschritt}%` }} /></div>
      {a.notiz && !bearbeiten && <p className="mb-4 whitespace-pre-wrap rounded-md border border-slate-200 bg-white p-3 text-sm text-slate-700">{a.notiz}</p>}

      {bereiche.map((b) => (
        <section key={b.titel} className="mb-6 rounded-lg border border-slate-200 bg-white" data-testid="as-bereich">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
            <div className="min-w-0 flex-1"><h2 className="text-base font-semibold">{b.titel} <span className="font-normal text-slate-500">({b.liste.length})</span></h2><p className="text-xs text-slate-500">{b.text}</p></div>
            {b.titel.startsWith('GAEB') && <Link href="/gaeb" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Leistungsverzeichnis öffnen</Link>}
          </div>
          {b.liste.length === 0 ? <p className="px-4 py-3 text-sm text-slate-500">Keine Dateien.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <tbody>
                  {b.liste.map((d) => (
                    <tr key={d.id} className="border-t border-slate-100 align-top first:border-t-0" data-testid="as-datei">
                      <td className="px-4 py-2 min-w-[240px]">
                        <button type="button" className="text-left font-medium text-blue-700 hover:underline disabled:text-slate-400 disabled:no-underline" disabled={!d.hochgeladen} onClick={() => void oeffne(d, !/\.pdf$/i.test(d.name))}>{d.name}</button>
                        <span className="block text-xs text-slate-500">{[KATEGORIE_LABEL[d.kategorie], d.ordner, groesseText(d.groesse), d.felder > 0 ? `${d.felder} Felder` : '', d.separat ? 'getrennt hochladen' : ''].filter(Boolean).join(' · ')}</span>
                        {d.hinweis && <span className="block text-xs text-slate-600">{d.hinweis}</span>}
                        {d.ausgefuellt_name && (
                          <span className="block text-xs text-green-800" data-testid="as-ausgefuellt-zeile">
                            Ausgefüllte Fassung: {d.ausgefuellt_name}{d.ausgefuellt_am ? ` · hochgeladen am ${d.ausgefuellt_am.slice(0, 10).split('-').reverse().join('.')}` : ''}
                            <button type="button" className="ml-2 underline" onClick={() => void oeffneAusgefuellt(d, false)}>Ansehen</button>
                            <button type="button" className="ml-2 underline" onClick={() => void oeffneAusgefuellt(d, true)}>Herunterladen</button>
                            <button type="button" className="ml-2 underline text-red-700" onClick={() => void entferneAusgefuellt(d)} data-testid="as-ausgefuellt-entfernen">Entfernen</button>
                          </span>
                        )}
                        {d.status === 'nicht_noetig' && d.nicht_noetig_grund && <span className="block text-xs text-slate-600">Nicht nötig, weil: {d.nicht_noetig_grund}</span>}
                        {d.summe_netto != null && <span className="block text-xs font-medium text-slate-800">Angebotssumme netto: {Number(d.summe_netto).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</span>}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        <select className={klein} value={d.behandlung} onChange={(e) => void aendereDatei(d.id, { behandlung: e.target.value, ...(e.target.value !== 'lesen' && d.abgabe === 'keine' ? { abgabe: 'pflicht' } : {}) })} aria-label="Was ist zu tun">{BEHANDLUNGEN.map((x) => <option key={x} value={x}>{BEHANDLUNG_LABEL[x]}</option>)}</select>
                      </td>
                      {b.arbeit && <td className="px-2 py-2 whitespace-nowrap">
                        <select className={klein} value={d.abgabe} onChange={(e) => void aendereDatei(d.id, { abgabe: e.target.value })} aria-label="Abgabe">{ABGABEN.filter((x) => x !== 'keine').map((x) => <option key={x} value={x}>Abgabe {ABGABE_LABEL[x]}</option>)}</select>
                      </td>}
                      {b.arbeit && <td className="px-2 py-2 whitespace-nowrap">
                        <select className={`${klein} ${STATUS_FARBE[d.status]}`} value={d.status} onChange={(e) => aendereStand(d, e.target.value)} aria-label="Stand">{DATEI_STATUS.map((x) => <option key={x} value={x}>{DATEI_STATUS_LABEL[x]}</option>)}</select>
                      </td>}
                      <td className="px-4 py-2 text-right space-y-1">
                        {d.behandlung === 'gaeb' && /\.(x8\d|d8\d|xml)$/i.test(d.name) && d.hochgeladen && <Link href={`/ausschreibungen/${id}/gaeb/${d.id}`} className="mr-2 inline-block rounded bg-blue-600 px-2 py-1 text-xs font-semibold text-white hover:bg-blue-700" data-testid="as-kalkulieren">Kalkulieren</Link>}
                        {d.behandlung === 'ausfuellen' && /\.docx$/i.test(d.name) && d.felder > 0 && d.hochgeladen && <Link href={`/ausschreibungen/${id}/formular/${d.id}`} className="mr-2 inline-block rounded bg-blue-600 px-2 py-1 text-xs font-semibold text-white hover:bg-blue-700" data-testid="as-ausfuellen">Ausfüllen</Link>}
                        {d.behandlung === 'ausfuellen' && d.hochgeladen && <button type="button" className={klein + ' mr-2 hover:bg-slate-50 disabled:opacity-50'} disabled={ladeId === d.id} onClick={() => { setZiel(d.id); dateiEingabe.current?.click() }} data-testid="as-ausgefuellt-hochladen">{ladeId === d.id ? 'Lädt hoch …' : d.ausgefuellt_name ? 'Ausgefüllte Fassung ersetzen' : 'Ausgefüllte Fassung hochladen'}</button>}
                        {d.behandlung === 'ausfuellen' && /\.pdf$/i.test(d.name) && d.hochgeladen && <Link href={`/ausschreibungen/${id}/pdf-formular/${d.id}`} className="mr-2 inline-block rounded bg-blue-600 px-2 py-1 text-xs font-semibold text-white hover:bg-blue-700" data-testid="as-pdf-ausfuellen">Am Bildschirm ausfüllen</Link>}
                        {/\.pdf$/i.test(d.name) && <button type="button" className={klein + ' mr-2 hover:bg-slate-50 disabled:opacity-50'} disabled={!d.hochgeladen} onClick={() => void oeffne(d, false)}>Ansehen</button>}
                        <button type="button" className={klein + ' hover:bg-slate-50 disabled:opacity-50'} disabled={!d.hochgeladen} onClick={() => void oeffne(d, true)}>Herunterladen</button>
                        <button type="button" className={klein + ' ml-2 text-red-700 hover:bg-red-50'} onClick={() => void entferneDatei(d)} data-testid="as-datei-entfernen">Datei entfernen</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
      <input ref={dateiEingabe} type="file" accept={[...AUSGEFUELLT_ENDUNGEN.map((e) => `.${e}`), 'application/pdf', 'image/png', 'image/jpeg'].join(',')} className="hidden" data-testid="as-ausgefuellt-datei" onChange={(e) => { const f = e.target.files?.[0]; if (f && ziel) void ladeAusgefuelltHoch(ziel, f) }} />
      <AbgabeBereich ausschreibung={a} dateien={dateien} abgegeben={a.status === 'abgegeben'} istAdmin={rolle === 'admin'} onKopf={aendereKopf} onAktualisiert={(neu) => setA((alt) => (alt ? { ...alt, ...neu, status: 'abgegeben' } : alt))} />
      <p className="text-xs text-slate-500">Paket: {a.paket_name || '—'} · importiert am {a.created_at.slice(0, 10).split('-').reverse().join('.')}</p>
    </main>
  )
}
