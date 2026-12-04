'use client'

import { useCallback, useEffect, useState } from 'react'
import { uploadVertragsdokument } from '@/lib/vertrag-upload-client'
import { fmtEur } from '@/lib/invoice-pdf'
import type { ZahlStand } from '@/lib/abrechnungsposten'
import { GENEHMIGUNG_ARTEN, STATUS_TEXT, artLabel, restText, type GStatus } from '@/lib/genehmigungen'

// ============================================================
// SCAFFOLD OS – Genehmigungen der Straßenbehörde (Reiter „Genehmigungen“ der Baustelle)
// Art, Behörde, Aktenzeichen, gültig von/bis, Bescheid als Datei. Erinnerung per E-Mail und im Dashboard vor Ablauf.
// ============================================================

interface G {
  id: string; project_id: string; art: string; behoerde: string | null; aktenzeichen: string | null
  gueltig_von: string | null; gueltig_bis: string; notiz: string | null; url: string | null; file_name: string | null
  erledigt: boolean; status: GStatus; tage: number
  gebuehr?: { id: string; netto: number; status: 'offen' | 'abgerechnet' | 'verworfen'; rechnung_nr: string | null; zahlung: ZahlStand } | null
}
interface Form { id?: string; art: string; behoerde: string; aktenzeichen: string; gueltig_von: string; gueltig_bis: string; notiz: string }
const LEER: Form = { art: 'sondernutzung', behoerde: '', aktenzeichen: '', gueltig_von: '', gueltig_bis: '', notiz: '' }
const de = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('.') : '–')
const feld = 'w-full border border-[#d8cfc4] rounded-md px-2 py-1.5 bg-white text-[14px] focus:outline-none focus:ring-2 focus:ring-[#e8590c]/30'
const knopf = 'rounded-md border border-[#d8cfc4] px-3 py-1.5 bg-[#faf6f1] text-[13px] hover:bg-[#f3e9dc] disabled:opacity-50'
const knopfAkzent = 'rounded-md px-3 py-1.5 bg-[#e8590c] text-white text-[13px] font-semibold hover:bg-[#c94a08] disabled:opacity-50'
const FARBE: Record<GStatus, string> = {
  gueltig: 'bg-[#e3f2e8] text-[#2c6e45]', bald: 'bg-[#fdf1d9] text-[#8a5a12]', abgelaufen: 'bg-[#fbe4e4] text-[#a02626]',
  noch_nicht: 'bg-[#eaf1f8] text-[#2f5d8a]', erledigt: 'bg-[#efe7dc] text-black/60',
}
const RAND: Record<GStatus, string> = { gueltig: '#4a8a5c', bald: '#b9791f', abgelaufen: '#c0392b', noch_nicht: '#3b6ea5', erledigt: '#b5aa9c' }

export default function GenehmigungenBlock({ projectId }: { projectId: string }) {
  const [liste, setListe] = useState<G[]>([])
  const [fehlt, setFehlt] = useState(false)
  const [form, setForm] = useState<Form | null>(null)
  const [verl, setVerl] = useState<{ id: string; von: string; bis: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [meldung, setMeldung] = useState('')
  const [erledigteZeigen, setErledigteZeigen] = useState(false)
  const [darfAbrechnen, setDarfAbrechnen] = useState(false)
  const [gebuehrForm, setGebuehrForm] = useState<{ id: string; betrag: string; bezeichnung: string } | null>(null)

  const lade = useCallback(async () => {
    try {
      const j = await fetch(`/api/genehmigungen?project_id=${projectId}`, { cache: 'no-store' }).then((r) => r.json())
      if (!j.success) throw new Error(j.error)
      setListe(j.genehmigungen || []); setFehlt(!!j.tabelleFehlt); setDarfAbrechnen(!!j.darfAbrechnen)
    } catch (e) { setMeldung(e instanceof Error ? e.message : 'Laden fehlgeschlagen') }
  }, [projectId])
  useEffect(() => { void lade() }, [lade])

  const senden = async (methode: string, body: unknown, query = ''): Promise<any | null> => {
    setBusy(true); setMeldung('')
    try {
      const r = await fetch('/api/genehmigungen' + query, { method: methode, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j.success === false) { setMeldung(j.error || 'Das hat nicht geklappt.'); return null }
      await lade(); return j
    } catch { setMeldung('Keine Verbindung. Bitte noch einmal versuchen.'); return null } finally { setBusy(false) }
  }

  const speichern = async () => {
    if (!form) return
    const j = form.id ? await senden('PATCH', form) : await senden('POST', { ...form, project_id: projectId })
    if (j) setForm(null)
  }
  const gebuehrVormerken = async () => {
    if (!gebuehrForm) return
    setBusy(true); setMeldung('')
    try {
      const r = await fetch('/api/abrechnungsposten', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projectId, genehmigung_id: gebuehrForm.id, kategorie: 'genehmigung', bezeichnung: gebuehrForm.bezeichnung, menge: 1, einheit: 'Stk.', einzelpreis: gebuehrForm.betrag }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j.success === false) { setMeldung(j.error || 'Das hat nicht geklappt.'); return }
      setGebuehrForm(null); await lade()
    } catch { setMeldung('Keine Verbindung. Bitte noch einmal versuchen.') } finally { setBusy(false) }
  }
  const datei = async (g: G, f: File) => {
    setBusy(true); setMeldung('')
    try {
      const up = await uploadVertragsdokument(f, projectId, 'genehmigungen')
      setBusy(false)
      await senden('PATCH', { id: g.id, aktion: 'datei', storage_path: up.storage_path, file_name: up.file_name, file_type: up.file_type })
    } catch (e) { setMeldung(e instanceof Error ? e.message : 'Upload fehlgeschlagen'); setBusy(false) }
  }

  const offene = liste.filter((g) => g.status !== 'erledigt')
  const erledigte = liste.filter((g) => g.status === 'erledigt')
  const zeige = erledigteZeigen ? liste : offene

  return (
    <section className="space-y-3 text-[14px] text-black" data-testid="genehmigungen">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold">Genehmigungen der Straßenbehörde</h3>
          <p className="text-[13px] text-black/60">Sondernutzung, Verkehrsanordnung, Halteverbot – mit Gültigkeit. Vor Ablauf kommt eine Erinnerung per E-Mail und im Dashboard (28, 14 und 7 Tage vorher).</p>
        </div>
        {!form && <button className={knopfAkzent} onClick={() => { setForm({ ...LEER }); setMeldung('') }}>+ Genehmigung eintragen</button>}
      </div>
      {fehlt && <p className="rounded border border-amber-400 bg-amber-50 px-3 py-2">Bitte einmalig die SQL „phase-genehmigungen.sql“ im Supabase SQL-Editor ausführen.</p>}
      {meldung && <p className="text-red-600">❌ {meldung}</p>}

      {form && (
        <div className="rounded-xl border border-[#e6ddd2] bg-white p-4 shadow-sm space-y-3">
          <h4 className="font-semibold">{form.id ? 'Genehmigung bearbeiten' : 'Neue Genehmigung'}</h4>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="block text-[12px] text-black/60">Art
              <select className={feld} value={form.art} onChange={(e) => setForm({ ...form, art: e.target.value })}>{GENEHMIGUNG_ARTEN.map((a) => <option key={a.art} value={a.art}>{a.label}</option>)}</select>
            </label>
            <label className="block text-[12px] text-black/60">Behörde
              <input className={feld} value={form.behoerde} placeholder="z. B. Stadt Vreden, Ordnungsamt" onChange={(e) => setForm({ ...form, behoerde: e.target.value })} maxLength={120} />
            </label>
            <label className="block text-[12px] text-black/60">Aktenzeichen
              <input className={feld} value={form.aktenzeichen} onChange={(e) => setForm({ ...form, aktenzeichen: e.target.value })} maxLength={80} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-[12px] text-black/60">Gültig von
                <input type="date" className={feld} value={form.gueltig_von} onChange={(e) => setForm({ ...form, gueltig_von: e.target.value })} />
              </label>
              <label className="block text-[12px] text-black/60">Gültig bis *
                <input type="date" className={feld} value={form.gueltig_bis} onChange={(e) => setForm({ ...form, gueltig_bis: e.target.value })} data-testid="genehmigung-bis" />
              </label>
            </div>
            <label className="block text-[12px] text-black/60 md:col-span-2">Notiz (z. B. Auflagen, Ansprechpartner)
              <textarea className={feld} rows={2} value={form.notiz} onChange={(e) => setForm({ ...form, notiz: e.target.value })} maxLength={1000} />
            </label>
          </div>
          <div className="flex gap-2">
            <button className={knopfAkzent} disabled={busy} onClick={() => void speichern()}>Speichern</button>
            <button className={knopf} onClick={() => setForm(null)}>Abbrechen</button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {zeige.map((g) => (
          <div key={g.id} className="rounded-xl border border-[#e6ddd2] bg-white p-3 shadow-sm" style={{ borderLeft: `4px solid ${RAND[g.status]}` }}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{artLabel(g.art)}</p>
                <p className="text-[13px] text-black/70">{[g.behoerde, g.aktenzeichen && `Az. ${g.aktenzeichen}`].filter(Boolean).join(' · ') || 'Behörde / Aktenzeichen nicht eingetragen'}</p>
                <p className="text-[13px]">Gültig {g.gueltig_von ? `von ${de(g.gueltig_von)} ` : ''}bis <strong>{de(g.gueltig_bis)}</strong></p>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${FARBE[g.status]}`}>{STATUS_TEXT[g.status]}{g.status !== 'erledigt' && g.status !== 'noch_nicht' ? ` · ${restText(g.tage)}` : ''}</span>
            </div>
            {g.notiz && <p className="mt-1 text-[13px] text-black/70">{g.notiz}</p>}
            {darfAbrechnen && (
              <div className="mt-2 rounded-lg bg-[#fdfaf6] px-3 py-2 text-[13px]" data-testid="genehmigung-gebuehr">
                {g.gebuehr && g.gebuehr.status !== 'verworfen' ? (
                  <p>
                    <span className="font-semibold">Gebühr {fmtEur(g.gebuehr.netto)} netto</span>{' · '}
                    {g.gebuehr.zahlung === 'bezahlt' && <span className="text-[#2c6e45] font-semibold">bezahlt{g.gebuehr.rechnung_nr ? ` (Rechnung ${g.gebuehr.rechnung_nr})` : ''}</span>}
                    {g.gebuehr.zahlung === 'in_rechnung' && <span className="text-[#8a5a12] font-semibold">in Rechnung{g.gebuehr.rechnung_nr ? ` ${g.gebuehr.rechnung_nr}` : ''} · Zahlung noch offen</span>}
                    {g.gebuehr.zahlung === 'storniert' && <span className="text-[#a02626] font-semibold">Rechnung{g.gebuehr.rechnung_nr ? ` ${g.gebuehr.rechnung_nr}` : ''} storniert – unter „Noch abzurechnen“ wieder öffnen</span>}
                    {g.gebuehr.zahlung === 'offen' && <span className="text-[#8a5a12] font-semibold">noch nicht abgerechnet (siehe „Noch abzurechnen“)</span>}
                  </p>
                ) : gebuehrForm?.id === g.id ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="text-[12px] text-black/60">Gebühr netto (€) *<input className={feld} inputMode="decimal" value={gebuehrForm.betrag} onChange={(e) => setGebuehrForm({ ...gebuehrForm, betrag: e.target.value })} placeholder="z. B. 120,00" /></label>
                    <label className="min-w-[14rem] flex-1 text-[12px] text-black/60">Bezeichnung auf der Rechnung<input className={feld} value={gebuehrForm.bezeichnung} onChange={(e) => setGebuehrForm({ ...gebuehrForm, bezeichnung: e.target.value })} maxLength={300} /></label>
                    <button className={knopfAkzent} disabled={busy || !gebuehrForm.betrag.trim() || !gebuehrForm.bezeichnung.trim()} onClick={() => void gebuehrVormerken()}>Zur Abrechnung vormerken</button>
                    <button className={knopf} onClick={() => setGebuehrForm(null)}>Abbrechen</button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-black/60">{g.gebuehr?.status === 'verworfen' ? 'Gebühr wurde verworfen.' : 'Keine Gebühr zur Abrechnung vorgemerkt.'}</span>
                    <button className={knopf} disabled={busy} onClick={() => setGebuehrForm({ id: g.id, betrag: '', bezeichnung: `Genehmigungsgebühr ${artLabel(g.art).split(' (')[0]}${g.aktenzeichen ? ` (Az. ${g.aktenzeichen})` : ''}` })}>Gebühr zur Abrechnung vormerken</button>
                  </div>
                )}
              </div>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {g.url ? <a className={knopf} href={g.url} target="_blank" rel="noreferrer">Bescheid ansehen{g.file_name ? ` (${g.file_name.slice(0, 24)})` : ''}</a> : null}
              <label className={`${knopf} cursor-pointer`}>{g.url ? 'Bescheid ersetzen' : '+ Bescheid hochladen'}
                <input type="file" accept="application/pdf,.pdf,image/*" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void datei(g, f); e.target.value = '' }} />
              </label>
              {g.status !== 'erledigt' && <button className={knopf} disabled={busy} onClick={() => setVerl({ id: g.id, von: g.gueltig_bis, bis: '' })}>Verlängerung eintragen</button>}
              <button className={knopf} disabled={busy} onClick={() => setForm({ id: g.id, art: g.art, behoerde: g.behoerde || '', aktenzeichen: g.aktenzeichen || '', gueltig_von: g.gueltig_von || '', gueltig_bis: g.gueltig_bis, notiz: g.notiz || '' })}>Bearbeiten</button>
              <button className={knopf} disabled={busy} onClick={() => void senden('PATCH', { id: g.id, aktion: g.erledigt ? 'wieder_offen' : 'erledigt' })}>{g.erledigt ? 'Wieder öffnen' : 'Erledigt (nicht mehr nötig)'}</button>
              <button className={`${knopf} text-red-700`} disabled={busy} onClick={() => { if (confirm('Diese Genehmigung endgültig löschen?')) void senden('DELETE', null, `?id=${g.id}`) }}>Löschen</button>
            </div>
            {verl?.id === g.id && (
              <div className="mt-2 flex flex-wrap items-end gap-2 rounded-lg bg-[#fdfaf6] p-2">
                <label className="text-[12px] text-black/60">Neu gültig von<input type="date" className={feld} value={verl.von} onChange={(e) => setVerl({ ...verl, von: e.target.value })} /></label>
                <label className="text-[12px] text-black/60">Neu gültig bis *<input type="date" className={feld} value={verl.bis} onChange={(e) => setVerl({ ...verl, bis: e.target.value })} /></label>
                <button className={knopfAkzent} disabled={busy || !verl.bis} onClick={async () => { const j = await senden('PATCH', { id: g.id, aktion: 'verlaengern', gueltig_von: verl.von, gueltig_bis: verl.bis }); if (j) setVerl(null) }}>Verlängerung speichern</button>
                <button className={knopf} onClick={() => setVerl(null)}>Abbrechen</button>
                <p className="w-full text-[12px] text-black/60">Es entsteht ein neuer Eintrag mit den neuen Daten; die bisherige Genehmigung gilt danach als erledigt und bleibt als Nachweis erhalten.</p>
              </div>
            )}
          </div>
        ))}
        {zeige.length === 0 && !fehlt && <p className="text-black/60">Noch keine Genehmigung eingetragen.</p>}
      </div>
      {erledigte.length > 0 && <button className="text-[13px] underline text-black/60" onClick={() => setErledigteZeigen(!erledigteZeigen)}>{erledigteZeigen ? 'Erledigte ausblenden' : `${erledigte.length} erledigte anzeigen`}</button>}
    </section>
  )
}
