'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { AUTOMATISCH, ZWECKE, vorauswahl, type Zuordnung, type Zweck } from '@/lib/mail-absender'
import { abonniereAbsender, absenderFuer, setzeAbsender } from '@/lib/mail-absender-wahl'

// ============================================================
// SCAFFOLD OS – „Senden von“: Auswahl des Postfachs direkt beim Versand
// Vorausgewählt ist die Zuordnung aus „E-Mail → Versand“; sie lässt sich hier für diesen Versand ändern.
// Gibt es nichts zu wählen (kein gemeinsames Postfach verbunden) oder fehlt das Recht, erscheint nichts –
// dann gilt die Zuordnung bzw. der bisherige Versandweg.
// ============================================================

interface Konto { id: string; name: string; art: string; sendefaehig: boolean }
interface Daten { konten: Konto[]; zuordnung: Zuordnung; automatik: string }
let geladen: Promise<Daten | null> | null = null
/** Einmal je Seite laden – mehrere Auswahlfelder teilen sich die Antwort. */
function ladeDaten(): Promise<Daten | null> {
  if (!geladen) geladen = fetch('/api/mail-absender', { cache: 'no-store' }).then((r) => r.json()).then((j) => (j?.success ? { konten: (j.konten || []).filter((k: Konto) => k.sendefaehig), zuordnung: j.zuordnung || {}, automatik: j.automatik || '' } : null)).catch(() => null)
  return geladen
}

export default function AbsenderWahl({ zweck, className = '', kompakt = false, titel = 'Senden von' }: { zweck: Zweck; className?: string; /** ohne Beschriftung darüber, für enge Zeilen */ kompakt?: boolean; titel?: string }) {
  const [daten, setDaten] = useState<Daten | null>(null)
  const wert = useSyncExternalStore(abonniereAbsender, () => absenderFuer(zweck), () => undefined)
  useEffect(() => {
    let aktiv = true
    ladeDaten().then((d) => {
      if (!aktiv || !d || d.konten.length === 0) return
      setDaten(d)
      // Vorauswahl nur setzen, wenn auf dieser Seite noch nichts gewählt wurde
      if (!absenderFuer(zweck)) setzeAbsender(zweck, vorauswahl(d.zuordnung, zweck, d.konten.map((k) => k.id)))
    })
    return () => { aktiv = false }
  }, [zweck])
  if (!daten) return null
  const name = ZWECKE.find((z) => z.id === zweck)?.name ?? ''
  return (
    <label className={`block text-xs text-[#86868b] ${className}`} data-testid="absender-wahl">
      {!kompakt && <span className="mb-1 block">{titel}</span>}
      <select value={wert ?? AUTOMATISCH} onChange={(e) => setzeAbsender(zweck, e.target.value)} aria-label={`${titel} (${name})`} data-testid={`absender-wahl-${zweck}`}
        className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm text-[#1d1d1f] focus:border-[#e8590c] focus:outline-none">
        <option value={AUTOMATISCH}>Automatisch{daten.automatik ? ` – ${daten.automatik}` : ''}</option>
        {daten.konten.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
      </select>
    </label>
  )
}
