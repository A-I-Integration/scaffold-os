'use client'

import { useState } from 'react'

// ============================================================
// SCAFFOLD OS – Mitarbeiterakte, Reiter „Notizen“: interne Notizen zum Mitarbeiter (nur Büro, der Mitarbeiter sieht sie nicht)
// ============================================================

export interface Notiz { id: string; text: string; created_at: string }
const zeit = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })

export default function AkteNotizen({ employeeId, notizen, neuLaden }: { employeeId: string; notizen: Notiz[]; neuLaden: () => void | Promise<void> }) {
  const [text, setText] = useState('')
  const [meldung, setMeldung] = useState('')
  const [laeuft, setLaeuft] = useState(false)

  async function speichern() {
    setMeldung(''); setLaeuft(true)
    try {
      const r = await fetch('/api/mitarbeiter-akte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'notiz', employee_id: employeeId, text }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) { setMeldung(j.error || 'Speichern fehlgeschlagen.'); return }
      setText(''); await neuLaden()
    } finally { setLaeuft(false) }
  }
  async function loeschen(id: string) {
    if (!window.confirm('Diese Notiz wirklich löschen?')) return
    const r = await fetch(`/api/mitarbeiter-akte?notiz_id=${id}`, { method: 'DELETE' })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung(j.error || 'Löschen fehlgeschlagen.'); return }
    await neuLaden()
  }

  return (
    <div className="space-y-4" data-testid="akte-notizen">
      <div className="space-y-2">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4000} placeholder="Notiz hinzufügen, z. B. Gespräch, Absprache, Vorfall …" className="w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm" data-testid="akte-notiz-text" />
        <div className="flex items-center gap-3">
          <button type="button" onClick={speichern} disabled={laeuft} className="rounded-xl bg-[#e8590c] hover:bg-[#d9480f] text-white disabled:opacity-50 px-4 py-2 text-sm font-semibold" data-testid="akte-notiz-speichern">Notiz speichern</button>
          {meldung && <span className="text-sm text-red-700">{meldung}</span>}
          <span className="text-xs text-[#86868b]">Nur im Büro sichtbar.</span>
        </div>
      </div>
      {notizen.length === 0 ? <p className="text-sm text-[#86868b]">Noch keine Notizen.</p> : (
        <ul className="space-y-2">
          {notizen.map((n) => (
            <li key={n.id} data-testid="akte-notiz" className="rounded-xl border border-black/10 bg-white px-4 py-3 text-sm">
              <p className="whitespace-pre-wrap">{n.text}</p>
              <p className="mt-1 flex gap-3 text-xs text-[#86868b]">{zeit(n.created_at)} <button type="button" onClick={() => loeschen(n.id)} className="text-red-700 underline">Löschen</button></p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
