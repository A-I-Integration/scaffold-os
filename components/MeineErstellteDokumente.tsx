'use client'

import { useCallback, useEffect, useState } from 'react'
import SignaturePad from '@/components/aufmaß/SignaturePad'
import { oeffneBriefPdf } from '@/lib/brief-pdf-client'

// ============================================================
// SCAFFOLD OS – Meine Dokumente: vom Büro bereitgestellte Dokumente lesen und digital unterschreiben (Mitarbeiter-Zugang)
// ============================================================

interface Dok { id: string; titel: string; inhalt: string; gesendet_am: string | null; unterschrift_noetig: boolean; unterschrieben_am: string | null }
const zeit = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })

export default function MeineErstellteDokumente() {
  const [liste, setListe] = useState<Dok[] | null>(null)
  const [offen, setOffen] = useState<string | null>(null)
  const [gelesen, setGelesen] = useState<Record<string, boolean>>({})
  const [zeichnen, setZeichnen] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  const lade = useCallback(async () => {
    try {
      const r = await fetch(`/api/meine-dokumente/erstellt?t=${Date.now()}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      setListe(r.ok && j.success ? j.dokumente : [])
    } catch { setListe([]) }
  }, [])
  useEffect(() => { void lade() }, [lade])

  async function unterschreiben(id: string, bild: string) {
    setMeldung(null)
    const r = await fetch('/api/meine-dokumente/erstellt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, unterschrift: bild }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Unterschreiben fehlgeschlagen.' }); return }
    setZeichnen(null); setMeldung({ ok: true, text: 'Danke, das Dokument ist unterschrieben.' }); await lade()
  }
  async function drucken(d: Dok) {
    setMeldung(null)
    try { await oeffneBriefPdf(d.titel, d.inhalt) } catch { setMeldung({ ok: false, text: 'Das PDF konnte nicht erstellt werden.' }) }
  }

  if (!liste || liste.length === 0) return null
  return (
    <section className="space-y-3" data-testid="md-erstellt">
      <h2 className="text-lg font-bold text-[#1d1d1f]">Dokumente vom Büro</h2>
      {meldung && <p className={`rounded-xl border px-4 py-2 text-sm ${meldung.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`} data-testid="md-erstellt-meldung">{meldung.text}</p>}
      <ul className="space-y-3">
        {liste.map((d) => (
          <li key={d.id} className="rounded-2xl border border-black/10 bg-white p-4 space-y-3" data-testid="md-erstellt-karte">
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-semibold text-[#1d1d1f]">{d.titel}</p>
              {d.unterschrieben_am ? <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-xs font-semibold">Unterschrieben am {zeit(d.unterschrieben_am)}</span>
                : d.unterschrift_noetig ? <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-semibold" data-testid="md-erstellt-offen">Unterschrift offen</span> : null}
              <span className="ml-auto flex gap-4 text-sm font-medium">
                <button type="button" className="text-[#e8590c] underline" onClick={() => setOffen(offen === d.id ? null : d.id)} data-testid="md-erstellt-lesen">{offen === d.id ? 'Schließen' : 'Lesen'}</button>
                <button type="button" className="text-[#e8590c] underline" onClick={() => drucken(d)}>Drucken</button>
              </span>
            </div>
            {offen === d.id && <pre className="whitespace-pre-wrap text-sm bg-[#f5f5f7] rounded-xl p-4 max-h-96 overflow-auto font-sans" data-testid="md-erstellt-text">{d.inhalt}</pre>}
            {d.unterschrift_noetig && !d.unterschrieben_am && (
              <div className="space-y-2">
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={!!gelesen[d.id]} onChange={(e) => setGelesen((g) => ({ ...g, [d.id]: e.target.checked }))} className="mt-1" data-testid="md-erstellt-gelesen" /> Ich habe das Dokument vollständig gelesen.</label>
                {zeichnen === d.id
                  ? <SignaturePad onSave={(bild) => unterschreiben(d.id, bild)} onCancel={() => setZeichnen(null)} />
                  : <button type="button" disabled={!gelesen[d.id]} onClick={() => setZeichnen(d.id)} className="rounded-xl bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-40 text-white px-4 py-2 text-sm font-semibold" data-testid="md-erstellt-unterschreiben">Unterschreiben</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
