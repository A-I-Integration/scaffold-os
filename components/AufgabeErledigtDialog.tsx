'use client'

import { useEffect, useRef, useState } from 'react'
import { NOTIZ_MAX } from '@/lib/aufgaben'

export interface TerminAngabe { termin_datum: string; termin_uhrzeit: string; termin_ort: string; termin_fahrer_id: string }
interface FahrerOption { id: string; name: string; hat_konto: boolean }

// ============================================================
// SCAFFOLD OS – Aufgabe abhaken: kleines Fenster mit optionaler Notiz („Was wurde erledigt, wo ist es hinterlegt?“).
// Die Aufgabe gilt erst als erledigt, wenn hier bestätigt wird. „Abbrechen“ lässt sie offen. Die Notiz sehen alle, die die Aufgabe sehen.
// onBestaetigen liefert null bei Erfolg oder einen Fehlertext, der im Fenster stehen bleibt.
// mitTermin (Aufgabe „Termin vereinbaren“ zu einer Prüfung am Fahrzeug): zusätzlich Datum, Uhrzeit, Werkstatt/Prüfstelle und Fahrer;
// sie werden mit dem Erledigen an der Prüfung am Fahrzeug gespeichert (Sperre in der Disposition, Aufgabe für den Fahrer).
// ============================================================
export default function AufgabeErledigtDialog({ titel, onBestaetigen, onAbbrechen, mitTermin = false }: { titel: string; onBestaetigen: (notiz: string, termin?: TerminAngabe) => Promise<string | null>; onAbbrechen: () => void; mitTermin?: boolean }) {
  const [notiz, setNotiz] = useState('')
  const [busy, setBusy] = useState(false)
  const [fehler, setFehler] = useState('')
  const feld = useRef<HTMLTextAreaElement>(null)
  const [datum, setDatum] = useState('')
  const [uhr, setUhr] = useState('')
  const [ort, setOrt] = useState('')
  const [fahrer, setFahrer] = useState('')
  const [fahrerListe, setFahrerListe] = useState<FahrerOption[]>([])
  useEffect(() => { if (!mitTermin) feld.current?.focus() }, [mitTermin])
  useEffect(() => {
    if (!mitTermin) return
    let aktiv = true
    fetch('/api/fahrzeuge', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktiv && Array.isArray(j?.mitarbeiter)) setFahrerListe(j.mitarbeiter) }).catch(() => {})
    return () => { aktiv = false }
  }, [mitTermin])
  const heute = new Date().toLocaleDateString('sv-SE')
  async function bestaetigen() {
    if (busy) return
    if (mitTermin && (!datum || !ort.trim())) { setFehler('Bitte Datum und Werkstatt bzw. Prüfstelle des Termins eintragen.'); return }
    setBusy(true); setFehler('')
    const f = await onBestaetigen(notiz.trim(), mitTermin ? { termin_datum: datum, termin_uhrzeit: uhr, termin_ort: ort.trim(), termin_fahrer_id: fahrer } : undefined)
    if (f) { setFehler(f); setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onAbbrechen() }}>
      <div role="dialog" aria-modal="true" aria-label="Aufgabe erledigt" className="w-full max-w-md space-y-3 rounded-xl bg-white p-5 shadow-xl" data-testid="aufgabe-erledigt-dialog">
        <h2 className="text-base font-semibold text-slate-900">Aufgabe erledigt</h2>
        <p className="text-sm text-slate-700">{titel}</p>
        {mitTermin && (
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3" data-testid="aufgabe-erledigt-termin">
            <p className="text-sm font-medium text-slate-800">Wann und wo ist der Termin?</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs text-slate-600">Datum *<input type="date" min={heute} value={datum} onChange={(e) => setDatum(e.target.value)} data-testid="aufgabe-termin-datum" className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" /></label>
              <label className="block text-xs text-slate-600">Uhrzeit (optional)<input type="time" value={uhr} onChange={(e) => setUhr(e.target.value)} data-testid="aufgabe-termin-uhrzeit" className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" /></label>
            </div>
            <label className="block text-xs text-slate-600">Werkstatt / Prüfstelle *<input value={ort} onChange={(e) => setOrt(e.target.value)} maxLength={120} placeholder="z. B. TÜV Prüfstelle Borken" data-testid="aufgabe-termin-ort" className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" /></label>
            {fahrerListe.length > 0 && (
              <label className="block text-xs text-slate-600">Fahrer (optional)
                <select value={fahrer} onChange={(e) => setFahrer(e.target.value)} data-testid="aufgabe-termin-fahrer" className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
                  <option value="">Noch offen</option>
                  {fahrerListe.map((m) => <option key={m.id} value={m.id}>{m.name}{m.hat_konto ? '' : ' (ohne Benutzerkonto)'}</option>)}
                </select>
              </label>
            )}
            <p className="text-xs text-slate-500">Der Termin wird am Fahrzeug unter „Prüfungen &amp; Fristen“ gespeichert, das Fahrzeug an diesem Tag in der Disposition gesperrt und der Fahrer (mit Benutzerkonto) bekommt eine Aufgabe.</p>
          </div>
        )}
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
