'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { PROTOKOLL_TABELLEN, eintragText, zeitDe, type ProtokollEintrag } from '@/lib/aenderungsprotokoll'

// Änderungsprotokoll (nur Admin): wer hat wann was geändert, durchgängig für Kunden, Baustellen, Angebote und Rechnungen.

const SEITE = 100

export default function AenderungsprotokollSeite() {
  const [tabelle, setTabelle] = useState('')
  const [seite, setSeite] = useState(0)
  const [liste, setListe] = useState<ProtokollEintrag[] | null>(null)
  const [weitere, setWeitere] = useState(false)
  const [fehler, setFehler] = useState('')

  useEffect(() => {
    let aktiv = true
    ;(async () => {
      try {
        const r = await fetch(`/api/aenderungsprotokoll?limit=${SEITE}&seite=${seite}${tabelle ? `&tabelle=${tabelle}` : ''}`, { cache: 'no-store' })
        const j = await r.json().catch(() => ({}))
        if (r.status === 403) throw new Error('Das Änderungsprotokoll ist nur für Admins sichtbar.')
        if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
        if (!aktiv) return
        setListe(j.eintraege || []); setWeitere(!!j.weitere)
        setFehler(j.eingerichtet === false ? 'Das Änderungsprotokoll ist noch nicht eingerichtet (SQL phase-223 und phase-229).' : '')
      } catch (e) { if (aktiv) { setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen.'); setListe([]) } }
    })()
    return () => { aktiv = false }
  }, [tabelle, seite])

  const wechsle = (t: string, s: number) => { setListe(null); setTabelle(t); setSeite(s) }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4" data-testid="aenderungsprotokoll-seite">
      <Link href="/einstellungen" className="text-sm text-[#1d4e89] hover:underline">← Einstellungen</Link>
      <h1 className="text-xl font-semibold">Änderungsprotokoll</h1>
      <p className="text-sm text-[#86868b]">Wer hat wann was geändert. Angezeigt werden die geänderten Felder, nicht die Inhalte.</p>
      <label className="block text-sm">Bereich
        <select value={tabelle} onChange={(e) => wechsle(e.target.value, 0)} className="ml-2 rounded-lg border border-black/15 bg-white px-2 py-1.5" data-testid="protokoll-bereich">
          <option value="">Alle</option>
          {Object.entries(PROTOKOLL_TABELLEN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      {fehler && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{fehler}</p>}
      {liste === null && <p className="text-sm text-[#86868b]">Lädt …</p>}
      {liste && liste.length === 0 && !fehler && <p className="text-sm text-[#86868b]">Keine Einträge.</p>}
      {liste && liste.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-black/10 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#f5f5f7] text-xs text-[#86868b]"><tr><th className="p-2">Zeit</th><th className="p-2">Wer</th><th className="p-2">Bereich</th><th className="p-2">Datensatz</th><th className="p-2">Änderung</th></tr></thead>
            <tbody>
              {liste.map((e) => (
                <tr key={e.id} className="border-t border-black/5" data-testid="protokoll-zeile">
                  <td className="whitespace-nowrap p-2">{zeitDe(e.zeit)}</td><td className="p-2">{e.wer}</td><td className="p-2">{e.art}</td><td className="p-2">{e.datensatzName || '–'}</td><td className="p-2">{eintragText(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={seite === 0} onClick={() => wechsle(tabelle, Math.max(0, seite - 1))} className="rounded-lg border border-black/10 bg-[#f5f5f7] px-3 py-1.5 text-sm disabled:opacity-50">Neuere</button>
        <button type="button" disabled={!weitere} onClick={() => wechsle(tabelle, seite + 1)} className="rounded-lg border border-black/10 bg-[#f5f5f7] px-3 py-1.5 text-sm disabled:opacity-50" data-testid="protokoll-weiter">Ältere</button>
      </div>
    </div>
  )
}
