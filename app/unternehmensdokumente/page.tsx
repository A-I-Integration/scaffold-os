'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FIRMEN_KATEGORIEN, kategorieLabel, pruefeVollstaendigkeit, type VollstaendigkeitsStatus } from '@/lib/firmen-dokumente'
import { faelligkeit, faelligkeitText, sortiereNachFaelligkeit } from '@/lib/personal-dokumente'

// ============================================================
// SCAFFOLD OS – Unternehmensdokumente (Admin + Disposition)
// Handelsregister, Freistellung, Versicherungen, Unbedenklichkeitsbescheinigungen u. a. mit Ablaufdatum.
// Oben der Ausschreibungs-Check (liegt alles gültig vor?), darunter fällige Dokumente, Eingabe und alle Dokumente je Kategorie.
// ============================================================

interface Dok { id: string; kategorie: string; bezeichnung: string; aussteller: string | null; ausgestellt_am: string | null; gueltig_bis: string | null; file_name: string | null; notiz: string | null; mitarbeiter_anzahl?: number | null; mindestlohn_bestaetigt?: boolean | null }

const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const inputCls = 'w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm text-[#1d1d1f] placeholder-[#86868b] focus:border-[#e8590c] focus:outline-none'
const farbe = { abgelaufen: 'bg-red-50 text-red-700 border-red-200', bald: 'bg-amber-50 text-amber-700 border-amber-200', gueltig: 'bg-emerald-50 text-emerald-700 border-emerald-200', unbefristet: 'bg-slate-50 text-slate-700 border-slate-200' }
const STATUS_TEXT: Record<VollstaendigkeitsStatus, string> = { fehlt: 'fehlt', abgelaufen: 'abgelaufen', bald: 'läuft bald ab', gueltig: 'vorhanden' }
const STATUS_FARBE: Record<VollstaendigkeitsStatus, string> = { fehlt: 'bg-red-50 text-red-700 border-red-200', abgelaufen: 'bg-red-50 text-red-700 border-red-200', bald: 'bg-amber-50 text-amber-700 border-amber-200', gueltig: 'bg-emerald-50 text-emerald-700 border-emerald-200' }

export default function UnternehmensdokumentePage() {
  const [alle, setAlle] = useState<Dok[]>([])
  const [laedt, setLaedt] = useState(true)
  const [kategorie, setKategorie] = useState<string>('handelsregister')
  const [bezeichnung, setBezeichnung] = useState('')
  const [aussteller, setAussteller] = useState('')
  const [ausgestellt, setAusgestellt] = useState('')
  const [gueltigBis, setGueltigBis] = useState('')
  const [notiz, setNotiz] = useState('')
  const [mitarbeiterAnzahl, setMitarbeiterAnzahl] = useState('')
  const [mindestlohn, setMindestlohn] = useState(false)
  const [datei, setDatei] = useState<File | null>(null)
  const [ersetztId, setErsetztId] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const dateiRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLElement>(null)

  const laden = useCallback(async () => {
    const res = await fetch('/api/firmen-dokumente', { cache: 'no-store' })
    const j = await res.json().catch(() => ({}))
    if (j.success) setAlle(j.dokumente || [])
    else setMeldung({ ok: false, text: j.error || 'Dokumente konnten nicht geladen werden.' })
    setLaedt(false)
  }, [])
  useEffect(() => { void Promise.resolve().then(laden) }, [laden])

  const tag = heuteIso()
  const check = useMemo(() => pruefeVollstaendigkeit(alle, tag), [alle, tag])
  const faellig = useMemo(() => sortiereNachFaelligkeit(alle.filter((d) => ['abgelaufen', 'bald'].includes(faelligkeit(d.gueltig_bis, tag))), tag), [alle, tag])
  const kritisch = check.filter((c) => c.status !== 'gueltig').length

  function formularLeeren() { setBezeichnung(''); setAussteller(''); setAusgestellt(''); setGueltigBis(''); setNotiz(''); setMitarbeiterAnzahl(''); setMindestlohn(false); setDatei(null); setErsetztId(''); if (dateiRef.current) dateiRef.current.value = '' }

  async function speichern() {
    setLaeuft(true); setMeldung(null)
    try {
      const fd = new FormData()
      fd.set('kategorie', kategorie); fd.set('bezeichnung', bezeichnung); fd.set('aussteller', aussteller)
      fd.set('ausgestellt_am', ausgestellt); fd.set('gueltig_bis', gueltigBis); fd.set('notiz', notiz)
      if (kategorie === 'lohnbuero') { fd.set('mitarbeiter_anzahl', mitarbeiterAnzahl); if (mindestlohn) fd.set('mindestlohn_bestaetigt', '1') }
      if (ersetztId) fd.set('ersetzt_id', ersetztId)
      if (datei) fd.set('file', datei)
      const res = await fetch('/api/firmen-dokumente', { method: 'POST', body: fd })
      const j = await res.json().catch(() => ({}))
      if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen' }); return }
      const warErneuert = !!ersetztId
      formularLeeren()
      await laden()
      setMeldung({ ok: true, text: warErneuert ? 'Dokument erneuert, das alte ist ersetzt.' : 'Dokument gespeichert.' })
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler beim Speichern' }) }
    finally { setLaeuft(false) }
  }

  async function oeffnen(id: string) {
    const res = await fetch(`/api/firmen-dokumente/signed-url?id=${id}`)
    const j = await res.json().catch(() => ({}))
    if (j.success) window.open(j.url, '_blank', 'noopener')
    else setMeldung({ ok: false, text: j.error || 'Datei konnte nicht geöffnet werden.' })
  }

  async function loeschen(id: string) {
    if (!confirm('Dieses Dokument wirklich löschen?')) return
    const res = await fetch(`/api/firmen-dokumente?id=${id}`, { method: 'DELETE' })
    const j = await res.json().catch(() => ({}))
    if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Löschen fehlgeschlagen' }); return }
    await laden()
  }

  function erneuern(d: Dok) {
    setKategorie(d.kategorie); setBezeichnung(d.bezeichnung); setAussteller(d.aussteller || ''); setNotiz(d.notiz || '')
    setAusgestellt(''); setGueltigBis(''); setMitarbeiterAnzahl(''); setMindestlohn(false); setDatei(null); setErsetztId(d.id)
    setMeldung({ ok: true, text: `Neues Dokument für „${d.bezeichnung}“ eintragen: Ablaufdatum und Datei ergänzen, das alte wird beim Speichern ersetzt.` })
    formRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const zeile = (d: Dok) => {
    const f = faelligkeit(d.gueltig_bis, tag)
    return (
      <li key={d.id} data-testid="firmen-dok-zeile" className={`flex flex-wrap items-center justify-between gap-2 text-sm rounded-lg border px-3 py-2 ${farbe[f]}`}>
        <span>
          <b>{d.bezeichnung}</b> <span className="opacity-70">({kategorieLabel(d.kategorie)})</span> – {faelligkeitText(d.gueltig_bis, tag)}
          {typeof d.mitarbeiter_anzahl === 'number' ? ` · ${d.mitarbeiter_anzahl} Mitarbeiter` : ''}{d.mindestlohn_bestaetigt ? ' · Mindestlohn bestätigt' : ''}{d.aussteller ? ` · ${d.aussteller}` : ''}{d.notiz ? ` · ${d.notiz}` : ''}{!d.file_name ? ' · keine Datei' : ''}
        </span>
        <span className="flex gap-3 text-xs font-medium">
          {d.file_name && <button onClick={() => oeffnen(d.id)} className="underline">Ansehen</button>}
          <button onClick={() => erneuern(d)} className="underline" data-testid="firmen-dok-erneuern">Erneuern</button>
          <button onClick={() => loeschen(d.id)} className="text-red-700 underline">Löschen</button>
        </span>
      </li>
    )
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4" data-testid="unternehmensdokumente">
      <div>
        <h1 className="text-xl font-semibold text-[#1d1d1f]">Unternehmensdokumente</h1>
        <p className="mt-1 text-sm text-[#86868b]">Nachweise, die bei Ausschreibungen und Aufträgen verlangt werden – mit Ablaufdatum und Erinnerung 30 Tage vorher per E-Mail an die Firmen-Adresse.</p>
      </div>

      {meldung && <p role="status" data-testid="firmen-dok-meldung" className={`rounded-lg border p-3 text-sm ${meldung.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-red-300 bg-red-50 text-red-800'}`}>{meldung.text}</p>}

      <section className="space-y-3 rounded-2xl border border-black/5 bg-white p-5" data-testid="firmen-dok-check">
        <h2 className="text-lg font-semibold">Ausschreibungs-Check</h2>
        <p className="text-sm text-[#86868b]">{laedt ? 'Lade …' : kritisch === 0 ? 'Alle üblichen Nachweise liegen gültig vor.' : `${kritisch} von ${check.length} Nachweisen fehlen, sind abgelaufen oder laufen bald ab.`}</p>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {check.map((c) => (
            <li key={c.kategorie} data-testid={`firmen-dok-check-${c.kategorie}`} className={`flex items-center justify-between rounded-lg border px-3 py-1.5 text-sm ${STATUS_FARBE[c.status]}`}>
              <span>{c.label}{c.anzahl > 1 ? ` (${c.anzahl})` : ''}</span><span className="text-xs font-semibold">{STATUS_TEXT[c.status]}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-[#86868b]">Gezählt werden nur Einträge mit hochgeladener Datei. Welche Nachweise eine Ausschreibung konkret verlangt, steht in deren Unterlagen.</p>
      </section>

      <section className="space-y-3 rounded-2xl border border-black/5 bg-white p-5">
        <h2 className="text-lg font-semibold">Bald fällig oder abgelaufen</h2>
        {faellig.length === 0 ? <p className="text-sm text-[#86868b]" data-testid="firmen-dok-nichts-faellig">Nichts fällig in den nächsten 30 Tagen.</p> : <ul className="space-y-1.5" data-testid="firmen-dok-faellig">{faellig.map(zeile)}</ul>}
      </section>

      <section ref={formRef} className="space-y-4 rounded-2xl border border-black/5 bg-white p-5">
        <h2 className="text-lg font-semibold">{ersetztId ? 'Dokument erneuern' : 'Dokument eintragen'}</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div><label className="mb-1 block text-xs text-[#86868b]">Kategorie *</label>
            <select value={kategorie} onChange={(e) => setKategorie(e.target.value)} className={inputCls} data-testid="firmen-dok-kategorie" disabled={!!ersetztId}>
              {FIRMEN_KATEGORIEN.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select></div>
          <div><label className="mb-1 block text-xs text-[#86868b]">Bezeichnung *</label>
            <input value={bezeichnung} onChange={(e) => setBezeichnung(e.target.value)} className={inputCls} placeholder={FIRMEN_KATEGORIEN.find((k) => k.value === kategorie)?.beispiel || ''} data-testid="firmen-dok-bezeichnung" /></div>
          <div><label className="mb-1 block text-xs text-[#86868b]">Aussteller</label>
            <input value={aussteller} onChange={(e) => setAussteller(e.target.value)} className={inputCls} placeholder="z. B. Krankenkasse, Finanzamt, Versicherung" /></div>
          <div><label className="mb-1 block text-xs text-[#86868b]">Ausgestellt am</label>
            <input type="date" value={ausgestellt} onChange={(e) => setAusgestellt(e.target.value)} className={inputCls} /></div>
          <div><label className="mb-1 block text-xs text-[#86868b]">Gültig bis (leer = unbefristet)</label>
            <input type="date" value={gueltigBis} onChange={(e) => setGueltigBis(e.target.value)} className={inputCls} data-testid="firmen-dok-gueltig-bis" /></div>
          <div><label className="mb-1 block text-xs text-[#86868b]">Datei (PDF, JPG, PNG, max. 10 MB)</label>
            <input ref={dateiRef} type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setDatei(e.target.files?.[0] || null)} data-testid="firmen-dok-datei"
              className="w-full text-sm text-[#424245] file:mr-3 file:rounded-lg file:border-0 file:bg-black/10 file:px-3 file:py-2 file:text-sm file:font-medium" /></div>
        </div>
        {kategorie === 'lohnbuero' && (
          <div className="max-w-xs"><label className="mb-1 block text-xs text-[#86868b]">Anzahl Mitarbeiter laut Bescheinigung</label>
            <input type="number" min={0} max={100000} step={1} inputMode="numeric" value={mitarbeiterAnzahl} onChange={(e) => setMitarbeiterAnzahl(e.target.value)} className={inputCls} data-testid="firmen-dok-mitarbeiterzahl" />
            <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={mindestlohn} onChange={(e) => setMindestlohn(e.target.checked)} data-testid="firmen-dok-mindestlohn" /> Mindestlohn laut Bescheinigung bestätigt</label></div>
        )}
        <div><label className="mb-1 block text-xs text-[#86868b]">Notiz</label>
          <input value={notiz} onChange={(e) => setNotiz(e.target.value)} className={inputCls} placeholder="z. B. Anzahl Mitarbeiter laut Bescheinigung" /></div>
        <div className="flex items-center gap-3">
          <button onClick={speichern} disabled={laeuft} data-testid="firmen-dok-speichern" className="rounded-xl bg-[#e8590c] px-5 py-2.5 font-semibold text-white transition hover:bg-[#d9480f] disabled:opacity-50">{laeuft ? 'Speichert …' : ersetztId ? 'Erneuern und speichern' : 'Speichern'}</button>
          {ersetztId && <button onClick={formularLeeren} className="rounded-xl border border-black/10 px-4 py-2.5 text-sm">Abbrechen</button>}
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-black/5 bg-white p-5">
        <h2 className="text-lg font-semibold">Alle Dokumente</h2>
        {alle.length === 0 ? <p className="text-sm text-[#86868b]">{laedt ? 'Lade …' : 'Noch keine Dokumente eingetragen.'}</p> : FIRMEN_KATEGORIEN.map((k) => {
          const dk = sortiereNachFaelligkeit(alle.filter((d) => d.kategorie === k.value), tag)
          return dk.length === 0 ? null : <div key={k.value}><h3 className="mb-1 text-sm font-semibold text-[#424245]">{k.label}</h3><ul className="space-y-1.5">{dk.map(zeile)}</ul></div>
        })}
      </section>
    </div>
  )
}
