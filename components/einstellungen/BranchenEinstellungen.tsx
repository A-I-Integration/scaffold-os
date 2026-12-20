'use client'

import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { BRANCHEN_MAX, BRANCHE_MAX_LAENGE, normalisiereBranchen } from '@/lib/kunden-zustaendigkeit'

// ============================================================
// SCAFFOLD OS – Einstellungen → Branchenliste: vom Administrator gepflegt, als Vorschläge im Kundenstamm.
// Das Feld „Branche“ am Kunden bleibt Freitext; die Liste ergänzt die Vorschläge aus dem Kundenstamm.
// ============================================================

export default function BranchenEinstellungen() {
  const [liste, setListe] = useState<string[]>([])
  const [neu, setNeu] = useState('')
  const [laedt, setLaedt] = useState(true)
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)

  useEffect(() => {
    let aktiv = true
    fetch('/api/company').then((r) => r.json()).then((j) => { if (aktiv && j?.success && j.company) setListe(normalisiereBranchen(j.company.branchen)) }).catch(() => undefined).finally(() => { if (aktiv) setLaedt(false) })
    return () => { aktiv = false }
  }, [])

  const hinzufuegen = () => {
    const n = normalisiereBranchen([...liste, neu])
    if (n.length === liste.length) { setMeldung({ art: 'fehler', text: 'Diese Branche ist leer oder schon in der Liste.' }); return }
    setListe(n); setNeu(''); setMeldung(null)
  }

  async function speichern() {
    setSpeichert(true); setMeldung(null)
    try {
      const r = await fetch('/api/company', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ branchen: liste }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setMeldung({ art: 'ok', text: 'Gespeichert. Die Liste erscheint als Vorschlag im Feld „Branche“ beim Kunden.' })
    } catch (e) { setMeldung({ art: 'fehler', text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setSpeichert(false) }
  }

  const feld = 'w-full px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-amber-500'
  return (
    <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-4" data-testid="branchen-einstellungen">
      <div>
        <h2 className="text-lg font-bold text-[#1d1d1f]">Branchen der Kunden</h2>
        <p className="text-sm text-[#86868b]">Diese Liste wird im Kundenstamm als Vorschlag angeboten. Frei eingetragene Branchen bleiben weiter möglich und erscheinen ebenfalls als Vorschlag.</p>
      </div>
      {laedt ? <p className="text-sm text-[#86868b]">Lädt …</p> : (
        <>
          {liste.length > 0 && (
            <ul className="flex flex-wrap gap-2" data-testid="branchen-liste">
              {liste.map((b) => (
                <li key={b} className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-white px-3 py-1 text-sm">
                  {b}<button type="button" onClick={() => setListe(liste.filter((x) => x !== b))} className="text-red-700" aria-label={`${b} entfernen`}>×</button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <input value={neu} maxLength={BRANCHE_MAX_LAENGE} onChange={(e) => setNeu(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); hinzufuegen() } }} placeholder="z. B. Wohnungsbau, Industrie, Öffentliche Hand, Denkmalpflege" className={feld} disabled={liste.length >= BRANCHEN_MAX} data-testid="branche-neu" />
            <button type="button" onClick={hinzufuegen} disabled={liste.length >= BRANCHEN_MAX} className="rounded-xl border border-black/15 bg-white px-3 text-sm font-semibold" data-testid="branche-hinzufuegen">Hinzufügen</button>
          </div>
          {meldung && <p className={`text-sm ${meldung.art === 'ok' ? 'text-emerald-700' : 'text-red-700'}`} role={meldung.art === 'fehler' ? 'alert' : undefined}>{meldung.text}</p>}
          <button type="button" onClick={() => void speichern()} disabled={speichert} className="w-full rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2" data-testid="branchen-speichern">
            <Save className="h-4 w-4" />{speichert ? 'Speichert…' : 'Branchen speichern'}
          </button>
        </>
      )}
    </div>
  )
}
