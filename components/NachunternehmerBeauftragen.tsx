'use client'

import { useCallback, useEffect, useState } from 'react'
import AbsenderWahl from '@/components/AbsenderWahl'
import { absenderFeld } from '@/lib/mail-absender-wahl'
import { mailEntwurf, nochZuBeauftragen } from '@/lib/fremdangebot-status'

// Beim Erteilen eines Auftrags: Nachunternehmer-Angebote der Baustelle (Reiter „Sub-Angebote“) gleich per E-Mail beauftragen.
// Gleicher Weg wie im Reiter selbst (/api/fremdangebote/status): Die Mail geht erst nach Klick raus, das Original-Angebot hängt als PDF an,
// der Status wird erst nach erfolgreichem Versand auf „Beauftragt“ gesetzt. Gibt es keine offenen Angebote, erscheint nichts.
interface Zeile { id: string; bezeichnung: string; angebotsnummer?: string | null; status?: string | null }
const feld = 'w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm'

export default function NachunternehmerBeauftragen({ projectId, baustelle }: { projectId: string; baustelle?: string | null }) {
  const [liste, setListe] = useState<Zeile[]>([])
  const [offen, setOffen] = useState<{ id: string; to: string; betreff: string; nachricht: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  const laden = useCallback(async () => {
    const j = await fetch(`/api/fremdangebote?project_id=${encodeURIComponent(projectId)}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null)
    if (j?.success && Array.isArray(j.angebote)) setListe(j.angebote)
  }, [projectId])
  useEffect(() => { void Promise.resolve().then(laden) }, [laden])

  const zeilen = nochZuBeauftragen(liste)
  if (!zeilen.length && !meldung) return null

  function oeffnen(z: Zeile) {
    setMeldung(null)
    const m = mailEntwurf('beauftragen', { bezeichnung: z.bezeichnung, baustelle: baustelle || null, angebotsnummer: z.angebotsnummer || null })
    setOffen({ id: z.id, to: '', betreff: m.betreff, nachricht: m.nachricht })
  }

  async function senden() {
    if (!offen) return
    const to = offen.to.trim()
    if (!to) { setMeldung({ ok: false, text: 'Bitte die E-Mail-Adresse des Nachunternehmers eintragen.' }); return }
    setBusy(true); setMeldung(null)
    try {
      const body = { id: offen.id, aktion: 'beauftragen', to, betreff: offen.betreff, nachricht: offen.nachricht, ...absenderFeld('sonstiges') }
      const j = await fetch('/api/fremdangebote/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => null)
      if (!j?.success) { setMeldung({ ok: false, text: j?.error || 'Die Mail konnte nicht gesendet werden.' }); return }
      setOffen(null)
      setMeldung({ ok: true, text: `Mail gesendet, „${j.angebot?.bezeichnung || 'Angebot'}“ ist beauftragt.` })
      await laden()
    } finally { setBusy(false) }
  }

  return (
    <div className="mb-3 space-y-2 rounded-lg border border-slate-300 bg-slate-50 p-3" data-testid="nu-beauftragen">
      <p className="text-sm font-semibold">Nachunternehmer gleich beauftragen (optional)</p>
      {zeilen.length > 0 && <p className="text-xs text-slate-500">Zu dieser Baustelle gibt es Angebote von Nachunternehmern. Die Mail geht erst nach deinem Klick raus, das Original-Angebot hängt als PDF an. Die Beauftragung des Kunden bleibt davon unberührt.</p>}
      <ul className="space-y-1">
        {zeilen.map((z) => (
          <li key={z.id} className="flex flex-wrap items-center gap-2 text-sm" data-testid="nu-zeile">
            <span>{z.bezeichnung}{z.angebotsnummer ? ` (${z.angebotsnummer})` : ''}</span>
            <button type="button" className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm hover:bg-slate-50 disabled:opacity-50" disabled={busy} onClick={() => oeffnen(z)} data-testid="nu-oeffnen">Per E-Mail beauftragen …</button>
          </li>
        ))}
      </ul>
      {offen && (
        <div className="space-y-2 rounded-lg border border-slate-300 bg-white p-3" data-testid="nu-mail">
          <label className="block text-xs text-slate-500">E-Mail des Nachunternehmers<input className={feld} type="email" value={offen.to} onChange={(e) => setOffen({ ...offen, to: e.target.value })} data-testid="nu-mail-an" /></label>
          <label className="block text-xs text-slate-500">Betreff<input className={feld} value={offen.betreff} onChange={(e) => setOffen({ ...offen, betreff: e.target.value })} /></label>
          <label className="block text-xs text-slate-500">Text<textarea rows={6} className={feld} value={offen.nachricht} onChange={(e) => setOffen({ ...offen, nachricht: e.target.value })} /></label>
          <AbsenderWahl zweck="sonstiges" />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rounded-xl bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy} onClick={() => void senden()} data-testid="nu-senden">{busy ? 'Sendet …' : 'Mail senden und beauftragen'}</button>
            <button type="button" className="text-xs underline" disabled={busy} onClick={() => setOffen(null)}>Abbrechen</button>
          </div>
        </div>
      )}
      {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`} data-testid="nu-meldung">{meldung.text}</p>}
    </div>
  )
}
