'use client'

import { useCallback, useEffect, useState } from 'react'
import VermittlerWahlFelder from '@/components/VermittlerWahlFelder'
import { LEERE_VERMITTLER_WAHL, pruefeVermittlerWahl, speichereVermittlerFuerProjekt, type VermittlerWahl } from '@/lib/vermittler-client'
import { VERMITTLER_ART_LABEL, type Vermittler } from '@/lib/vermittler'

interface Verbindung { vermittler_id: string; kommunikation_ueber: boolean; vermittler: Vermittler | null }

/** Zeigt, über wen eine Anfrage / ein Auftrag läuft (Architekt, Behörde …), und erlaubt, ihn zu setzen, zu ändern oder zu entfernen. */
export default function ProjektVermittler({ projectId, onGeaendert }: { projectId: string; onGeaendert?: () => void }) {
  const [v, setV] = useState<Verbindung | null>(null)
  const [geladen, setGeladen] = useState(false)
  const [offen, setOffen] = useState(false)
  const [wahl, setWahl] = useState<VermittlerWahl>(LEERE_VERMITTLER_WAHL())
  const [busy, setBusy] = useState(false)
  const [meldung, setMeldung] = useState('')

  const lade = useCallback(async () => {
    try {
      const j = await fetch(`/api/projekt-vermittler?project_id=${encodeURIComponent(projectId)}`, { cache: 'no-store' }).then((r) => r.json())
      setV(j?.success ? j.verbindung : null)
    } catch { setV(null) }
    setGeladen(true)
  }, [projectId])
  useEffect(() => { void lade() }, [lade])

  function oeffnen() {
    setMeldung('')
    setWahl(v ? { ...LEERE_VERMITTLER_WAHL(), modus: 'vorhanden', id: v.vermittler_id, ueber: v.kommunikation_ueber } : { ...LEERE_VERMITTLER_WAHL(), modus: 'vorhanden' })
    setOffen(true)
  }

  async function speichern() {
    const f = pruefeVermittlerWahl(wahl)
    if (f) { setMeldung(f); return }
    setBusy(true); setMeldung('')
    if (wahl.modus === 'kunde') {
      const r = await fetch('/api/projekt-vermittler', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projectId, vermittler_id: null }) }).then((x) => x.json()).catch(() => null)
      if (!r?.success) { setMeldung(r?.error || 'Entfernen fehlgeschlagen.'); setBusy(false); return }
    } else {
      const hinweis = await speichereVermittlerFuerProjekt(projectId, wahl)
      if (hinweis) { setMeldung(hinweis); setBusy(false); return }
    }
    await lade(); setOffen(false); setBusy(false); onGeaendert?.()
  }

  if (!geladen) return null
  const x = v?.vermittler
  return (
    <div className="px-5 py-3 border-t border-black/5 text-sm" data-testid="projekt-vermittler">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="text-xs text-[#86868b]">Angefragt über </span>
          {x ? (
            <span data-testid="vermittler-anzeige">
              <span className="font-semibold text-[#1d1d1f]">{x.name}</span> <span className="text-[#86868b]">({VERMITTLER_ART_LABEL[x.art] ?? 'Sonstige'})</span>
              {x.ansprechpartner && <span className="text-[#424245]"> · {x.ansprechpartner}</span>}
              {x.email && <span className="text-[#424245]"> · {x.email}</span>}
              {x.phone && <span className="text-[#424245]"> · {x.phone}</span>}
              <span className="block text-xs text-[#86868b]">{v!.kommunikation_ueber ? 'Mails, Angebots- und Rechnungsprüfung laufen über ihn (Kunde in Kopie).' : 'Der Kunde wird weiterhin direkt angeschrieben.'}</span>
            </span>
          ) : <span className="text-[#86868b]">niemanden, der Kunde fragt selbst an.</span>}
        </div>
        {!offen && <button type="button" onClick={oeffnen} className="rounded-lg border border-black/10 px-2.5 py-1 text-xs font-semibold text-[#1d1d1f] hover:bg-black/5" data-testid="vermittler-aendern">{x ? 'Ändern' : '+ Architekt / Behörde'}</button>}
      </div>
      {offen && (
        <div className="mt-2 space-y-2">
          <VermittlerWahlFelder wert={wahl} onChange={setWahl} />
          {meldung && <p className="text-xs text-red-700" role="alert">{meldung}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={speichern} disabled={busy} className="rounded-lg bg-[#e8590c] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60" data-testid="vermittler-speichern">{busy ? 'Speichert …' : 'Speichern'}</button>
            <button type="button" onClick={() => setOffen(false)} disabled={busy} className="rounded-lg border border-black/10 px-3 py-1.5 text-xs">Abbrechen</button>
          </div>
        </div>
      )}
    </div>
  )
}
