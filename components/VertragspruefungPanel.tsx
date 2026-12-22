'use client'

import { useState } from 'react'
import { LEERE_PRUEFUNG, NOTIZ_MAX, VERTRAGSPUNKTE, VERTRAGS_STAND_TEXT, speichereStand, vertragsStand, type Vertragspruefung } from '@/lib/vertragspruefung'

// ============================================================
// SCAFFOLD OS – Vertragsprüfung an der Anfrage: Checkliste, Notiz, Abschluss. Keine Sperre, nur Stand und Hinweis vor „Auftrag erteilt“.
// ============================================================

const heute = () => new Date().toISOString().slice(0, 10)
const de = (iso: string) => iso.split('-').reverse().join('.')

export default function VertragspruefungPanel({ projektId, wert, onWert }: { projektId: string; wert: Vertragspruefung; onWert: (v: Vertragspruefung) => void }) {
  const [punkte, setPunkte] = useState(wert.punkte)
  const [notiz, setNotiz] = useState(wert.notiz)
  const [busy, setBusy] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  const entwurf: Vertragspruefung = { ...LEERE_PRUEFUNG(), punkte, notiz, abgeschlossen: wert.abgeschlossen, geprueftAm: wert.geprueftAm }
  const stand = vertragsStand(wert.abgeschlossen && JSON.stringify(punkte) === JSON.stringify(wert.punkte) ? wert : { ...entwurf, abgeschlossen: false })

  async function sichern(abschliessen: boolean) {
    setMeldung(null)
    const s = speichereStand(punkte, notiz, abschliessen, heute())
    if (!s.ok) { setMeldung({ ok: false, text: s.fehler }); return }
    setBusy(true)
    try {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, data: { vertragspruefung: s.wert } }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      onWert(s.wert)
      setMeldung({ ok: true, text: abschliessen ? 'Vertragsprüfung abgeschlossen.' : 'Vertragsprüfung gespeichert.' })
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Keine Verbindung zum Server.' }) }
    setBusy(false)
  }

  return (
    <section className="rounded-xl border border-black/10 bg-white p-4 space-y-3" data-testid="vertragspruefung">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Vertragsprüfung</h2>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs" data-testid="vertragspruefung-stand">{VERTRAGS_STAND_TEXT[stand]}{wert.abgeschlossen && wert.geprueftAm ? ` am ${de(wert.geprueftAm)}` : ''}</span>
      </div>
      <ul className="space-y-1">
        {VERTRAGSPUNKTE.map((p) => (
          <li key={p.key}>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5" checked={punkte[p.key] === true} onChange={(e) => setPunkte((a) => ({ ...a, [p.key]: e.target.checked }))} data-testid={`vertrag-${p.key}`} />
              <span>{p.text}</span>
            </label>
          </li>
        ))}
      </ul>
      <textarea rows={3} maxLength={NOTIZ_MAX} className="w-full rounded-lg border border-black/15 px-3 py-2 text-sm" placeholder="Notiz zur Prüfung (z. B. Abweichungen, Rückfragen an den Kunden)" value={notiz} onChange={(e) => setNotiz(e.target.value)} data-testid="vertrag-notiz" />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void sichern(false)} className="rounded-lg bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" data-testid="vertrag-speichern">Speichern</button>
        <button type="button" disabled={busy} onClick={() => void sichern(true)} className="rounded-lg border border-black/20 px-4 py-2 text-sm font-semibold disabled:opacity-60" data-testid="vertrag-abschliessen">Vertragsprüfung abschließen</button>
      </div>
      {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`} data-testid="vertrag-meldung">{meldung.text}</p>}
    </section>
  )
}
