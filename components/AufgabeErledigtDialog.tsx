'use client'

import { useEffect, useRef, useState } from 'react'
import { NOTIZ_MAX } from '@/lib/aufgaben'

// ============================================================
// SCAFFOLD OS – Aufgabe abhaken: kleines Fenster mit optionaler Notiz („Was wurde erledigt, wo ist es hinterlegt?“).
// Die Aufgabe gilt erst als erledigt, wenn hier bestätigt wird. „Abbrechen“ lässt sie offen. Die Notiz sehen alle, die die Aufgabe sehen.
// onBestaetigen liefert null bei Erfolg oder einen Fehlertext, der im Fenster stehen bleibt.
// ============================================================
export default function AufgabeErledigtDialog({ titel, onBestaetigen, onAbbrechen }: { titel: string; onBestaetigen: (notiz: string) => Promise<string | null>; onAbbrechen: () => void }) {
  const [notiz, setNotiz] = useState('')
  const [busy, setBusy] = useState(false)
  const [fehler, setFehler] = useState('')
  const feld = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { feld.current?.focus() }, [])
  async function bestaetigen() {
    if (busy) return
    setBusy(true); setFehler('')
    const f = await onBestaetigen(notiz.trim())
    if (f) { setFehler(f); setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onAbbrechen() }}>
      <div role="dialog" aria-modal="true" aria-label="Aufgabe erledigt" className="w-full max-w-md space-y-3 rounded-xl bg-white p-5 shadow-xl" data-testid="aufgabe-erledigt-dialog">
        <h2 className="text-base font-semibold text-slate-900">Aufgabe erledigt</h2>
        <p className="text-sm text-slate-700">{titel}</p>
        <label className="block text-sm text-slate-700">Notiz (optional)
          <textarea ref={feld} value={notiz} onChange={(e) => setNotiz(e.target.value)} maxLength={NOTIZ_MAX} rows={4} data-testid="aufgabe-erledigt-notiz"
            placeholder="z. B. Genehmigung bei der Stadt angefragt am 15.12., Ansprechpartner Frau Müller" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>
        <p className="text-xs text-slate-500">Die Notiz steht danach an der Aufgabe und ist für alle sichtbar, die diese Aufgabe sehen.</p>
        {fehler && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-2 text-sm text-red-800">{fehler}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onAbbrechen} disabled={busy} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50" data-testid="aufgabe-erledigt-abbrechen">Abbrechen</button>
          <button type="button" onClick={bestaetigen} disabled={busy} className="rounded-lg bg-amber-500 px-4 py-1.5 text-sm font-semibold text-slate-900 disabled:opacity-50" data-testid="aufgabe-erledigt-ok">{busy ? 'Speichert …' : 'Erledigt'}</button>
        </div>
      </div>
    </div>
  )
}
