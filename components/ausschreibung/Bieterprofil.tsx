'use client'

import { useEffect, useState } from 'react'
import { BIETERPROFIL_FELDER, normalisiereBieterprofil, type Bieterprofil as Profil } from '@/lib/ausschreibung-vorbelegung'

// Angaben des Betriebs, die nur Ausschreibungen brauchen. Name, Anschrift, Telefon, E-Mail, Steuernummer und USt-IdNr. kommen aus dem Firmenprofil.
export default function Bieterprofil({ onGespeichert }: { onGespeichert?: () => void }) {
  const [p, setP] = useState<Profil>({})
  const [lade, setLade] = useState(true)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [speichert, setSpeichert] = useState(false)
  useEffect(() => {
    fetch('/api/company', { cache: 'no-store' }).then((r) => r.json()).then((j) => setP(normalisiereBieterprofil(j?.company?.bieterprofil))).catch(() => setMeldung({ ok: false, text: 'Das Firmenprofil konnte nicht geladen werden.' })).finally(() => setLade(false))
  }, [])
  async function speichern() {
    setSpeichert(true); setMeldung(null)
    try {
      const r = await fetch('/api/company', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bieterprofil: normalisiereBieterprofil(p) }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j.success === false) throw new Error(j.error || 'Speichern fehlgeschlagen (SQL phase-172 ausgeführt?).')
      setMeldung({ ok: true, text: 'Bieterprofil gespeichert.' }); onGespeichert?.()
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }) } finally { setSpeichert(false) }
  }
  if (lade) return <p className="text-sm text-slate-500">Lade Bieterprofil …</p>
  return (
    <div data-testid="bieterprofil">
      <p className="mb-3 text-sm text-slate-600">Diese Angaben werden in Formblätter übernommen. Name, Anschrift, Telefon, E-Mail, Steuernummer und USt-IdNr. kommen aus dem Firmenprofil (Menü Einstellungen). Ändern kann das Bieterprofil nur der Chef.</p>
      {meldung && <div className={`mb-3 rounded border px-3 py-2 text-sm ${meldung.ok ? 'border-green-200 bg-green-50 text-green-700' : 'border-red-200 bg-red-50 text-red-700'}`}>{meldung.text}</div>}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {BIETERPROFIL_FELDER.map(([k, label]) => (
          <label key={k} className="text-sm">{label}<input className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" maxLength={200} value={p[k] ?? ''} onChange={(e) => setP({ ...p, [k]: e.target.value })} /></label>
        ))}
      </div>
      <button type="button" onClick={speichern} disabled={speichert} className="mt-3 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{speichert ? 'Speichert …' : 'Bieterprofil speichern'}</button>
    </div>
  )
}
