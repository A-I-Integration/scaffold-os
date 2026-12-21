'use client'

import { useEffect, useState } from 'react'
import { NOTIZ_ARTEN, NOTIZ_ART_LABEL, NOTIZ_TEXT_MAX, notizFeldwert, notizZeit, sortiereNotizen, type KundenNotiz, type NotizArt } from '@/lib/kunden-notizen'

// ============================================================
// SCAFFOLD OS – Gesprächs- und Telefonnotizen je Kunde (Kundenakte → Reiter „Kunde“)
// Jede Notiz: Datum, Art, Text, Verfasser; optional Baustelle und Ansprechpartner.
// Das freie Notizfeld am Kunden bleibt daneben unverändert.
// ============================================================

interface Props {
  customerId: string
  /** Baustellen des Kunden für die Zuordnung (id → Anzeigename) */
  baustellen?: { id: string; name: string }[]
  /** Ansprechpartner des Kunden für die Zuordnung */
  kontakte?: { id: string; name: string }[]
  /** Wenn gesetzt: nur Notizen dieser Baustelle anzeigen und neue Notizen ihr zuordnen */
  projectId?: string | null
}

const leer = (projectId?: string | null) => ({ art: 'telefon' as NotizArt, datum: notizFeldwert(new Date().toISOString()), text: '', project_id: projectId ?? '', kontakt_id: '' })

export default function KundenNotizen({ customerId, baustellen = [], kontakte = [], projectId = null }: Props) {
  const [liste, setListe] = useState<KundenNotiz[]>([])
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [offen, setOffen] = useState(false)
  const [form, setForm] = useState(leer(projectId))
  const [bearbeitet, setBearbeitet] = useState<string | null>(null)
  const [stand, setStand] = useState(0)
  const lade = () => setStand((n) => n + 1)

  useEffect(() => {
    let aktiv = true
    const q = `customer_id=${customerId}${projectId ? `&project_id=${projectId}` : ''}`
    fetch(`/api/kunden-notizen?${q}`, { cache: 'no-store' })
      .then(async (r) => ({ r, j: await r.json() }))
      .then(({ r, j }) => {
        if (!aktiv) return
        if (!r.ok || !j.success) { setFehler(j.error || 'Notizen konnten nicht geladen werden.'); return }
        setListe(sortiereNotizen(j.notizen ?? [])); setFehler(null)
      })
      .catch(() => { if (aktiv) setFehler('Notizen konnten nicht geladen werden.') })
    return () => { aktiv = false }
  }, [customerId, projectId, stand])

  const name = (id: string | null, l: { id: string; name: string }[]) => (id ? l.find((x) => x.id === id)?.name ?? null : null)

  async function speichern() {
    if (!form.text.trim()) { setFehler('Die Notiz braucht einen Text.'); return }
    setLaeuft(true); setFehler(null)
    try {
      const body = { art: form.art, datum: form.datum ? new Date(form.datum).toISOString() : undefined, text: form.text, project_id: form.project_id || null, kontakt_id: form.kontakt_id || null }
      const r = bearbeitet
        ? await fetch('/api/kunden-notizen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: bearbeitet, ...body }) })
        : await fetch('/api/kunden-notizen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer_id: customerId, ...body }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setForm(leer(projectId)); setOffen(false); setBearbeitet(null); lade()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    finally { setLaeuft(false) }
  }

  function bearbeiten(n: KundenNotiz) {
    setBearbeitet(n.id)
    setForm({ art: n.art, datum: notizFeldwert(n.datum), text: n.text, project_id: n.project_id ?? '', kontakt_id: n.kontakt_id ?? '' })
    setOffen(true)
  }

  async function loeschen(n: KundenNotiz) {
    if (!window.confirm(`Notiz vom ${notizZeit(n.datum)} löschen?`)) return
    const r = await fetch(`/api/kunden-notizen?id=${n.id}`, { method: 'DELETE' })
    const j = await r.json().catch(() => null)
    if (!r.ok || !j?.success) setFehler(j?.error || 'Löschen fehlgeschlagen.')
    lade()
  }

  const inputCls = 'w-full border border-black/15 bg-white px-2 py-1.5 text-sm'

  return (
    <div className="bg-white border border-[#b8b8b8] p-3 space-y-3" data-testid="kunden-notizen">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#1d1d1f]">Gesprächs- und Telefonnotizen{projectId ? ' (diese Baustelle)' : ''}</h3>
        {!offen && <button type="button" onClick={() => { setForm(leer(projectId)); setBearbeitet(null); setOffen(true) }} className="rounded border border-black/15 bg-white px-3 py-1.5 text-sm font-semibold" data-testid="notiz-neu">+ Notiz</button>}
      </div>
      <p className="text-xs text-[#86868b]">Jeder Eintrag mit Datum, Art und Verfasser; auf Wunsch einer Baustelle und einem Ansprechpartner zugeordnet. Das Notizfeld oben in den Stammdaten bleibt davon unberührt.</p>

      {offen && (
        <div className="border border-black/10 bg-[#f5f5f7] p-3 space-y-2" data-testid="notiz-formular">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-[#86868b] mb-1">Art</label>
              <select value={form.art} onChange={(e) => setForm({ ...form, art: e.target.value as NotizArt })} className={inputCls} data-testid="notiz-art">
                {NOTIZ_ARTEN.map((a) => <option key={a} value={a}>{NOTIZ_ART_LABEL[a]}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#86868b] mb-1">Datum und Uhrzeit</label>
              <input type="datetime-local" value={form.datum} onChange={(e) => setForm({ ...form, datum: e.target.value })} className={inputCls} data-testid="notiz-datum" />
            </div>
            {!projectId && baustellen.length > 0 && (
              <div>
                <label className="block text-xs text-[#86868b] mb-1">Baustelle (optional)</label>
                <select value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })} className={inputCls} data-testid="notiz-baustelle">
                  <option value="">keine</option>
                  {baustellen.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            )}
            {kontakte.length > 0 && (
              <div>
                <label className="block text-xs text-[#86868b] mb-1">Ansprechpartner (optional)</label>
                <select value={form.kontakt_id} onChange={(e) => setForm({ ...form, kontakt_id: e.target.value })} className={inputCls} data-testid="notiz-kontakt">
                  <option value="">keiner</option>
                  {kontakte.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                </select>
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs text-[#86868b] mb-1">Notiz</label>
            <textarea value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value.slice(0, NOTIZ_TEXT_MAX) })} rows={4} className={inputCls} placeholder="Was wurde besprochen, was ist vereinbart, was ist offen?" data-testid="notiz-text" />
            <div className="text-[11px] text-[#86868b] text-right">{form.text.length} / {NOTIZ_TEXT_MAX}</div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void speichern()} disabled={laeuft} className="rounded bg-[#1d1d1f] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50" data-testid="notiz-speichern">{laeuft ? 'Speichert …' : bearbeitet ? 'Änderung speichern' : 'Notiz speichern'}</button>
            <button type="button" onClick={() => { setOffen(false); setBearbeitet(null); setForm(leer(projectId)) }} className="rounded border border-black/15 px-3 py-1.5 text-sm">Abbrechen</button>
          </div>
        </div>
      )}

      {fehler && <p className="text-sm text-red-700" role="alert">{fehler}</p>}

      {liste.length === 0 ? <p className="text-sm text-[#86868b]">Noch keine Notizen.</p> : (
        <ul className="divide-y divide-black/5 border border-black/10 text-sm">
          {liste.map((n) => (
            <li key={n.id} className="px-3 py-2" data-testid="kunden-notiz">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <div className="text-xs text-[#86868b]">
                  <span className="font-semibold text-[#1d1d1f]">{notizZeit(n.datum)}</span>
                  {' · '}{NOTIZ_ART_LABEL[n.art] ?? n.art}
                  {n.verfasser_name ? ` · ${n.verfasser_name}` : ''}
                  {name(n.kontakt_id, kontakte) ? ` · mit ${name(n.kontakt_id, kontakte)}` : ''}
                  {!projectId && name(n.project_id, baustellen) ? ` · Baustelle: ${name(n.project_id, baustellen)}` : ''}
                </div>
                <div className="flex gap-3 text-xs">
                  <button type="button" onClick={() => bearbeiten(n)} className="underline">Bearbeiten</button>
                  <button type="button" onClick={() => void loeschen(n)} className="text-red-700">Löschen</button>
                </div>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-[#1d1d1f]">{n.text}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
