'use client'

import { useCallback, useEffect, useState } from 'react'
import UrlaubskontoKarte from '@/components/UrlaubskontoKarte'
import { approveAbsence, createAbsence, deleteAbsence, getAbsences, rejectAbsence } from '@/lib/actions/employees'
import { ABSENCE_TYPES, absenceLabel } from '@/lib/abwesenheit'

// ============================================================
// SCAFFOLD OS – Mitarbeiterakte, Reiter „Urlaub“: Urlaubskonto, Anträge und Abwesenheiten des Mitarbeiters
// Nutzt die vorhandenen Abwesenheiten (Genehmigen, Ablehnen, Löschen wie in der Disposition) und das Urlaubskonto.
// ============================================================

interface Abw { id: string; start_date: string; end_date: string; type: string; status: string; reason: string | null }
const de = (iso: string) => iso.split('-').reverse().join('.')
const STATUS: Record<string, { text: string; cls: string }> = {
  pending: { text: 'Antrag offen', cls: 'bg-amber-100 text-amber-800' },
  approved: { text: 'Genehmigt', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { text: 'Abgelehnt', cls: 'bg-red-100 text-red-800' },
}
const inputCls = 'w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm'

export default function AkteUrlaub({ employeeId }: { employeeId: string }) {
  const [liste, setListe] = useState<Abw[] | null>(null)
  const [meldung, setMeldung] = useState('')
  const [neu, setNeu] = useState({ type: 'vacation', von: '', bis: '', grund: '' })
  const [kontoNr, setKontoNr] = useState(0)

  const lade = useCallback(async () => {
    try { setListe((await getAbsences(employeeId)) as unknown as Abw[]) } catch (e) { setMeldung((e as Error).message || 'Abwesenheiten konnten nicht geladen werden.'); setListe([]) }
    setKontoNr((n) => n + 1)
  }, [employeeId])
  useEffect(() => { void lade() }, [lade])

  async function anlegen() {
    setMeldung('')
    if (!neu.von || !neu.bis) { setMeldung('Bitte „Von“ und „Bis“ eintragen.'); return }
    const fd = new FormData()
    fd.set('employee_id', employeeId); fd.set('type', neu.type); fd.set('start_date', neu.von); fd.set('end_date', neu.bis); fd.set('reason', neu.grund)
    const r = await createAbsence(fd)
    if (!r.success) { setMeldung(r.error || 'Speichern fehlgeschlagen.'); return }
    setNeu({ type: 'vacation', von: '', bis: '', grund: '' })
    await lade()
  }
  async function aktion(f: () => Promise<{ success: boolean; error?: string }>) {
    setMeldung('')
    const r = await f()
    if (!r.success) setMeldung(r.error || 'Aktion fehlgeschlagen.')
    await lade()
  }

  return (
    <div className="space-y-5" data-testid="akte-urlaub">
      <UrlaubskontoKarte key={kontoNr} employeeId={employeeId} von={neu.von} bis={neu.bis} />
      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-[#424245]">Urlaub oder Abwesenheit eintragen</h3>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 items-end">
          <label className="text-xs text-[#86868b]">Art<select value={neu.type} onChange={(e) => setNeu({ ...neu, type: e.target.value })} className={inputCls} data-testid="akte-urlaub-art">{ABSENCE_TYPES.map((t) => <option key={t} value={t}>{absenceLabel(t)}</option>)}</select></label>
          <label className="text-xs text-[#86868b]">Von<input type="date" value={neu.von} onChange={(e) => setNeu({ ...neu, von: e.target.value })} className={inputCls} data-testid="akte-urlaub-von" /></label>
          <label className="text-xs text-[#86868b]">Bis<input type="date" value={neu.bis} onChange={(e) => setNeu({ ...neu, bis: e.target.value })} className={inputCls} data-testid="akte-urlaub-bis" /></label>
          <label className="text-xs text-[#86868b]">Bemerkung<input value={neu.grund} onChange={(e) => setNeu({ ...neu, grund: e.target.value })} className={inputCls} /></label>
          <button type="button" onClick={anlegen} className="rounded-xl bg-[#e8590c] hover:bg-[#d9480f] text-white px-4 py-2 text-sm font-semibold" data-testid="akte-urlaub-speichern">Eintragen</button>
        </div>
        {meldung && <p className="text-sm text-red-700" data-testid="akte-urlaub-meldung">{meldung}</p>}
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-[#424245]">Anträge und Abwesenheiten</h3>
        {liste === null ? <p className="text-sm text-[#86868b]">Lade …</p> : liste.length === 0 ? <p className="text-sm text-[#86868b]">Noch keine Einträge.</p> : (
          <ul className="divide-y divide-black/5 rounded-xl border border-black/10 bg-white overflow-hidden">
            {liste.map((a) => {
              const st = STATUS[a.status] || { text: a.status, cls: 'bg-slate-100 text-slate-700' }
              return (
                <li key={a.id} data-testid="akte-urlaub-zeile" className="px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <span className="font-semibold min-w-[6rem]">{absenceLabel(a.type)}</span>
                  <span className="tabular-nums">{de(a.start_date)} – {de(a.end_date)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${st.cls}`}>{st.text}</span>
                  <span className="text-[#6e6e73] flex-1 min-w-[6rem]">{a.reason || ''}</span>
                  <span className="flex gap-3 text-xs font-medium">
                    {a.status === 'pending' && <button type="button" className="text-emerald-700 underline" onClick={() => aktion(() => approveAbsence(a.id))}>Genehmigen</button>}
                    {a.status === 'pending' && <button type="button" className="text-amber-700 underline" onClick={() => aktion(() => rejectAbsence(a.id))}>Ablehnen</button>}
                    <button type="button" className="text-red-700 underline" onClick={() => { if (window.confirm('Diesen Eintrag wirklich löschen?')) void aktion(() => deleteAbsence(a.id)) }}>Löschen</button>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
