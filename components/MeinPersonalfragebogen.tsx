'use client'

import { useCallback, useEffect, useState } from 'react'
import SignaturePad from '@/components/aufmaß/SignaturePad'
import FragebogenFelder from '@/components/personal/FragebogenFelder'
import { fehlendePflicht, type FragebogenDaten } from '@/lib/personalfragebogen'

// ============================================================
// SCAFFOLD OS – Meine Dokumente: Personalfragebogen ausfüllen und unterschreiben (Mitarbeiter-Zugang)
// Erscheint nur, wenn das Büro den Fragebogen angefordert hat.
// ============================================================

const zeit = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })

export default function MeinPersonalfragebogen() {
  const [stand, setStand] = useState<{ status: 'keiner' | 'angefordert' | 'eingereicht'; eingereicht_am?: string | null } | null>(null)
  const [daten, setDaten] = useState<FragebogenDaten>({})
  const [erklaerung, setErklaerung] = useState(false)
  const [zeichnen, setZeichnen] = useState(false)
  const [offen, setOffen] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  const lade = useCallback(async () => {
    try {
      const r = await fetch(`/api/meine-dokumente/personalfragebogen?t=${Date.now()}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (r.ok && j.success) { setStand({ status: j.status, eingereicht_am: j.eingereicht_am }); setDaten(j.daten || {}) } else setStand({ status: 'keiner' })
    } catch { setStand({ status: 'keiner' }) }
  }, [])
  useEffect(() => { void lade() }, [lade])

  const aendern = (k: string, w: string | boolean) => setDaten((d) => ({ ...d, [k]: w }))
  async function speichern() {
    setMeldung(null)
    const r = await fetch('/api/meine-dokumente/personalfragebogen', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ daten }) })
    const j = await r.json().catch(() => ({}))
    setMeldung(r.ok && j.success ? { ok: true, text: 'Zwischenstand gespeichert.' } : { ok: false, text: j.error || 'Speichern fehlgeschlagen.' })
  }
  async function abgeben(bild: string) {
    setMeldung(null)
    const r = await fetch('/api/meine-dokumente/personalfragebogen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ daten, erklaerung: true, unterschrift: bild }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setZeichnen(false); setMeldung({ ok: false, text: j.error || 'Abgeben fehlgeschlagen.' }); return }
    setZeichnen(false); setOffen(false); setMeldung({ ok: true, text: 'Danke, dein Personalfragebogen ist abgegeben.' }); await lade()
  }

  if (!stand || stand.status === 'keiner') return null
  const fehlt = fehlendePflicht(daten)
  return (
    <section className="rounded-2xl border border-black/10 bg-white p-4 space-y-3" data-testid="mpf">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold text-[#1d1d1f]">Personalfragebogen</h2>
        {stand.status === 'eingereicht'
          ? <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-xs font-semibold" data-testid="mpf-status">Abgegeben{stand.eingereicht_am ? ` am ${zeit(stand.eingereicht_am)}` : ''}</span>
          : <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-semibold" data-testid="mpf-status">Bitte ausfüllen</span>}
        {stand.status === 'angefordert' && <button type="button" onClick={() => setOffen((o) => !o)} className="ml-auto text-sm font-medium text-[#e8590c] underline" data-testid="mpf-oeffnen">{offen ? 'Schließen' : 'Ausfüllen'}</button>}
      </div>
      {meldung && <p className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`} data-testid="mpf-meldung">{meldung.text}</p>}
      {stand.status === 'angefordert' && !offen && <p className="text-sm text-[#6e6e73]">Das Büro braucht deine Angaben für die Lohnabrechnung. Bereits bekannte Daten sind vorausgefüllt, bitte prüfe sie.</p>}
      {stand.status === 'angefordert' && offen && (
        <div className="space-y-4">
          <p className="text-sm text-[#6e6e73]">Felder mit * sind Pflicht. Die Angaben, die der Arbeitgeber ausfüllt, trägt das Büro selbst ein.</p>
          <FragebogenFelder wer="ma" werte={daten} aendern={aendern} />
          <div className="space-y-2 border-t border-black/10 pt-3">
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={erklaerung} onChange={(e) => setErklaerung(e.target.checked)} className="mt-1" data-testid="mpf-erklaerung" /> Ich versichere, dass die vorstehenden Angaben der Wahrheit entsprechen. Ich verpflichte mich, meinem Arbeitgeber alle Änderungen, insbesondere in Bezug auf weitere Beschäftigungen (Art, Dauer und Entgelt), unverzüglich mitzuteilen.</label>
            {fehlt.length > 0 && <p className="text-xs text-amber-800" data-testid="mpf-fehlt">Noch ausfüllen: {fehlt.join(', ')}.</p>}
            <p className="text-xs text-[#86868b]">Unter 18 Jahren: bitte beim Büro melden, der Fragebogen muss dann zusätzlich von einem gesetzlichen Vertreter unterschrieben werden.</p>
            {zeichnen
              ? <SignaturePad onSave={abgeben} onCancel={() => setZeichnen(false)} />
              : <div className="flex flex-wrap gap-3">
                  <button type="button" onClick={speichern} className="rounded-xl bg-black/5 hover:bg-black/10 px-4 py-2 text-sm font-semibold" data-testid="mpf-speichern">Zwischenstand speichern</button>
                  <button type="button" disabled={!erklaerung || fehlt.length > 0} onClick={() => setZeichnen(true)} className="rounded-xl bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-40 text-white px-4 py-2 text-sm font-semibold" data-testid="mpf-unterschreiben">Unterschreiben und abgeben</button>
                </div>}
          </div>
        </div>
      )}
    </section>
  )
}
