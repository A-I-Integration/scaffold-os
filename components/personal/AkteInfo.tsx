'use client'

import { useEffect, useMemo, useState } from 'react'
import { KUENDIGUNG_DURCH, PROBEZEIT_MONATE, probezeitStand, type AkteInfo } from '@/lib/akte'

// ============================================================
// SCAFFOLD OS – Mitarbeiterakte, Reiter „Info“: Eintritt, Probezeit-Rechner, Kündigung eintragen
// Die Probezeit richtet sich nach dem Arbeitsvertrag; hier wird nur das Datum gerechnet. Fristen der Kündigung bitte im Vertrag
// und im Tarifvertrag prüfen (im Baugewerbe oft abweichend): das System berät nicht rechtlich.
// ============================================================

const de = (iso: string) => iso.split('-').reverse().join('.')
const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const inputCls = 'w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm'
const TEXT: Record<string, string> = { laeuft: 'läuft noch', endet_heute: 'endet heute', beendet: 'beendet', noch_nicht_begonnen: 'noch nicht begonnen' }

export default function AkteInfoTab({ employeeId, eintritt, info, istChef, neuLaden }: { employeeId: string; eintritt: string | null; info: AkteInfo | null; istChef: boolean; neuLaden: () => void | Promise<void> }) {
  const [eintrittRechner, setEintrittRechner] = useState(eintritt || '')
  const [form, setForm] = useState({ probezeit_monate: '', kuendigung_am: '', kuendigung_durch: '', beendigung_zum: '', kuendigung_notiz: '' })
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => { setEintrittRechner(eintritt || '') }, [eintritt, employeeId])
  useEffect(() => {
    setForm({ probezeit_monate: info?.probezeit_monate ? String(info.probezeit_monate) : '', kuendigung_am: info?.kuendigung_am || '', kuendigung_durch: info?.kuendigung_durch || '', beendigung_zum: info?.beendigung_zum || '', kuendigung_notiz: info?.kuendigung_notiz || '' })
    setMeldung(null)
  }, [info, employeeId])

  const stand = useMemo(() => (eintrittRechner && form.probezeit_monate ? probezeitStand(eintrittRechner, Number(form.probezeit_monate), heute()) : null), [eintrittRechner, form.probezeit_monate])
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function speichern() {
    setMeldung(null)
    const r = await fetch('/api/mitarbeiter-akte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'info', employee_id: employeeId, ...form }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen.' }); return }
    setMeldung({ ok: true, text: j.stammAktualisiert ? 'Gespeichert. Das Austrittsdatum im Personalstamm wurde übernommen.' : 'Gespeichert.' })
    await neuLaden()
  }

  return (
    <div className="space-y-6" data-testid="akte-info">
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[#424245]">Probezeit-Rechner</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="text-xs text-[#86868b]">Eintrittsdatum{!istChef && !eintritt ? ' (steht im Personalstamm, nur Chef)' : ''}<input type="date" value={eintrittRechner} onChange={(e) => setEintrittRechner(e.target.value)} className={inputCls} data-testid="akte-eintritt" /></label>
          <label className="text-xs text-[#86868b]">Probezeit (Monate)<select value={form.probezeit_monate} onChange={set('probezeit_monate')} className={inputCls} data-testid="akte-probezeit"><option value="">–</option>{PROBEZEIT_MONATE.map((m) => <option key={m} value={m}>{m} {m === 1 ? 'Monat' : 'Monate'}</option>)}</select></label>
          <div className="text-sm self-end pb-2" data-testid="akte-probezeit-ergebnis">
            {stand ? <span>Probezeit bis <b>{de(stand.ende)}</b> ({TEXT[stand.status]}{stand.status === 'laeuft' ? `, noch ${stand.tageRest} Tage` : ''})</span> : <span className="text-[#86868b]">Eintritt und Monate wählen.</span>}
          </div>
        </div>
        <p className="text-xs text-[#86868b]">Maßgeblich ist, was im Arbeitsvertrag steht. Die Monate werden mit dem Vertrag zusammen gespeichert.</p>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[#424245]">Kündigung eintragen</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="text-xs text-[#86868b]">Kündigung erhalten / ausgesprochen am<input type="date" value={form.kuendigung_am} onChange={set('kuendigung_am')} className={inputCls} data-testid="akte-kuendigung-am" /></label>
          <label className="text-xs text-[#86868b]">Gekündigt durch<select value={form.kuendigung_durch} onChange={set('kuendigung_durch')} className={inputCls} data-testid="akte-kuendigung-durch"><option value="">–</option>{KUENDIGUNG_DURCH.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></label>
          <label className="text-xs text-[#86868b]">Arbeitsverhältnis endet am<input type="date" value={form.beendigung_zum} onChange={set('beendigung_zum')} className={inputCls} data-testid="akte-beendigung" /></label>
        </div>
        <label className="block text-xs text-[#86868b]">Notiz<textarea rows={2} maxLength={500} value={form.kuendigung_notiz} onChange={set('kuendigung_notiz')} className={inputCls} /></label>
        <p className="text-xs text-[#86868b]">Fristen bitte im Vertrag und im Tarifvertrag prüfen. {istChef ? 'Das Ende wird als Austrittsdatum in den Personalstamm übernommen.' : 'Das Austrittsdatum im Personalstamm trägt der Chef ein.'}</p>
      </section>

      <div className="flex items-center gap-3">
        <button type="button" onClick={speichern} className="rounded-xl bg-[#e8590c] hover:bg-[#d9480f] text-white px-5 py-2.5 font-semibold" data-testid="akte-info-speichern">Speichern</button>
        {meldung && <span data-testid="akte-info-meldung" className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`}>{meldung.text}</span>}
      </div>
    </div>
  )
}
