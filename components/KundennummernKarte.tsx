'use client'

import { useCallback, useEffect, useState } from 'react'

// ============================================================
// SCAFFOLD OS – Kundennummern: erkanntes Schema anzeigen, Kunden ohne Nummer nummerieren.
// Erscheint nur, solange Kunden ohne Nummer da sind oder etwas zu prüfen ist.
// ============================================================

interface Stand {
  spalteDa: boolean; gesamt?: number; mitNummer?: number; ohneNummer?: number; naechste?: string; doppelt?: number; beispiel?: string[]
  schema?: { praefix: string; stellen: number; hoechste: number; abgelesen: boolean; nichtLesbar: number }
}

export default function KundennummernKarte({ onGeaendert }: { onGeaendert?: () => void }) {
  const [st, setSt] = useState<Stand | null>(null)
  const [busy, setBusy] = useState(false)
  const [meldung, setMeldung] = useState('')
  const lade = useCallback(async () => {
    try { const j = await fetch('/api/kunden/nummern', { cache: 'no-store' }).then((r) => r.json()); if (j.success) setSt(j) } catch { /* ohne Karte */ }
  }, [])
  useEffect(() => { void lade() }, [lade])

  if (!st) return null
  if (!st.spalteDa) return <p className="rounded border border-amber-400 bg-amber-50 px-3 py-2 text-[13px]">Für Kundennummern bitte einmalig die SQL „phase-kundennummer.sql“ im Supabase SQL-Editor ausführen.</p>
  if (!st.ohneNummer && !st.doppelt && !meldung) return null

  const vergeben = async () => {
    if (!confirm(`${st.ohneNummer} Kunden ohne Nummer werden jetzt der Reihe nach (älteste zuerst) nummeriert, beginnend mit ${st.naechste}. Fortfahren?`)) return
    setBusy(true); setMeldung('')
    try {
      const j = await fetch('/api/kunden/nummern', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'vergeben' }) }).then((r) => r.json())
      if (!j.success) throw new Error(j.error)
      setMeldung(`${j.vergeben} Kunden nummeriert.`); await lade(); onGeaendert?.()
    } catch (e) { setMeldung(e instanceof Error ? e.message : 'Das hat nicht geklappt.') } finally { setBusy(false) }
  }

  return (
    <div className="rounded border border-[#f0d9a8] bg-[#fff8e6] px-3 py-2 text-[13px] space-y-1" data-testid="kundennummern-karte">
      <p className="font-semibold">Kundennummern</p>
      {!!st.ohneNummer && <p>{st.ohneNummer} von {st.gesamt} Kunden haben noch keine Kundennummer. {st.schema?.abgelesen
        ? <>Erkanntes Schema aus den vorhandenen Nummern{st.beispiel?.length ? ` (z. B. ${st.beispiel.join(', ')})` : ''}: Die höchste ist {st.schema.praefix}{String(st.schema.hoechste).padStart(st.schema.stellen, '0')}, die nächste wäre <strong>{st.naechste}</strong>.</>
        : <>Es gibt noch keine Nummer, die Zählung würde bei <strong>{st.naechste}</strong> beginnen.</>}</p>}
      {!!st.schema?.nichtLesbar && <p>{st.schema.nichtLesbar} vorhandene Nummern passen nicht zum Schema und wurden bei der Zählung nicht berücksichtigt.</p>}
      {!!st.doppelt && <p className="text-red-700">Achtung: {st.doppelt} Kundennummern kommen doppelt vor.</p>}
      {meldung && <p>{meldung}</p>}
      {!!st.ohneNummer && <button type="button" disabled={busy} onClick={vergeben} className="rounded border border-black/30 bg-white px-3 py-1 hover:bg-[#f3e9dc] disabled:opacity-50">Nummern jetzt vergeben</button>}
    </div>
  )
}
