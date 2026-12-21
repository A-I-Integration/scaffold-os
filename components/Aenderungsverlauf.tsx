'use client'

import { useState } from 'react'
import { eintragText, zeitDe, type ProtokollEintrag } from '@/lib/aenderungsprotokoll'

// Änderungsverlauf eines Datensatzes (Kunde, Baustelle/Anfrage, Rechnung, Angebot): wer hat wann was geändert.
// Wird erst beim Aufklappen geladen; ohne Berechtigung (403) bleibt der Block unsichtbar.

export default function Aenderungsverlauf({ tabelle, id, titel = 'Änderungsverlauf' }: { tabelle: string; id: string; titel?: string }) {
  const [offen, setOffen] = useState(false)
  const [liste, setListe] = useState<ProtokollEintrag[] | null>(null)
  const [hinweis, setHinweis] = useState('')
  const [verboten, setVerboten] = useState(false)

  async function laden(auf: boolean) {
    setOffen(auf)
    if (!auf || liste) return
    try {
      const r = await fetch(`/api/aenderungsprotokoll?tabelle=${encodeURIComponent(tabelle)}&id=${encodeURIComponent(id)}`, { cache: 'no-store' })
      if (r.status === 403) { setVerboten(true); return }
      const j = await r.json()
      if (!j.success) throw new Error(j.error || 'Der Verlauf konnte nicht geladen werden.')
      setListe(j.eintraege || [])
      if (j.eingerichtet === false) setHinweis('Das Änderungsprotokoll ist noch nicht eingerichtet.')
    } catch (e) { setHinweis(e instanceof Error ? e.message : 'Der Verlauf konnte nicht geladen werden.'); setListe([]) }
  }

  if (verboten || !id) return null
  return (
    <details open={offen} onToggle={(e) => void laden((e.target as HTMLDetailsElement).open)} className="rounded-xl border border-black/10 bg-white p-4" data-testid="aenderungsprotokoll-block">
      <summary className="cursor-pointer text-sm font-semibold">{titel}</summary>
      <div className="mt-3 space-y-1 text-sm">
        {liste === null && <p className="text-[#86868b]">Lädt …</p>}
        {hinweis && <p className="text-amber-800">{hinweis}</p>}
        {liste && liste.length === 0 && !hinweis && <p className="text-[#86868b]">Noch keine Änderungen protokolliert.</p>}
        {liste?.map((e) => (
          <p key={e.id} data-testid="aenderung-zeile"><span className="text-[#86868b]">{zeitDe(e.zeit)}</span> · <span className="font-medium">{e.wer}</span> · {eintragText(e)}</p>
        ))}
      </div>
    </details>
  )
}
