'use client'

import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { ERINNERUNG_STANDARD_TAGE, HALTEFRIST_STANDARD_TAGE, pruefeHaltefristEingabe } from '@/lib/angebot-haltefrist'
import { NB_LABEL, NB_MAX_EIGENE_GRUENDE, NB_MAX_GRUNDTEXT, normalisiereEigeneGruende } from '@/lib/nicht-beauftragt'

// ============================================================
// SCAFFOLD OS – Einstellungen → Angebote: Haltefrist, Erinnerung und eigene Absagegründe
// Speichert nur diese drei Felder im Firmenprofil (eigener Knopf), damit „Alles speichern“ der Seite unverändert bleibt.
// ============================================================

export default function AngebotEinstellungen() {
  const [haltefrist, setHaltefrist] = useState('')
  const [erinnerung, setErinnerung] = useState('')
  const [gruende, setGruende] = useState<string[]>([])
  const [neu, setNeu] = useState('')
  const [laedt, setLaedt] = useState(true)
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)

  useEffect(() => {
    let aktiv = true
    fetch('/api/company').then((r) => r.json()).then((j) => {
      if (!aktiv || !j?.success || !j.company) return
      if (j.company.angebot_haltefrist_tage != null) setHaltefrist(String(j.company.angebot_haltefrist_tage))
      if (j.company.angebot_erinnerung_tage != null) setErinnerung(String(j.company.angebot_erinnerung_tage))
      setGruende(normalisiereEigeneGruende(j.company.absagegruende))
    }).catch(() => undefined).finally(() => { if (aktiv) setLaedt(false) })
    return () => { aktiv = false }
  }, [])

  const hinzufuegen = () => {
    const liste = normalisiereEigeneGruende([...gruende, neu])
    if (liste.length === gruende.length) { setMeldung({ art: 'fehler', text: 'Dieser Grund ist leer, schon vorhanden oder entspricht einem festen Grund.' }); return }
    setGruende(liste); setNeu(''); setMeldung(null)
  }

  async function speichern() {
    const h = pruefeHaltefristEingabe(haltefrist, 'haltefrist')
    if (!h.ok) { setMeldung({ art: 'fehler', text: h.fehler }); return }
    const e = pruefeHaltefristEingabe(erinnerung, 'erinnerung')
    if (!e.ok) { setMeldung({ art: 'fehler', text: e.fehler }); return }
    setSpeichert(true); setMeldung(null)
    try {
      const r = await fetch('/api/company', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ angebot_haltefrist_tage: h.wert, angebot_erinnerung_tage: e.wert, absagegruende: gruende }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setMeldung({ art: 'ok', text: 'Gespeichert. Gilt für neue Angebote und für „Nicht beauftragt“.' })
    } catch (err) { setMeldung({ art: 'fehler', text: err instanceof Error ? err.message : 'Speichern fehlgeschlagen.' }) }
    finally { setSpeichert(false) }
  }

  const feld = 'w-full px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-amber-500'

  return (
    <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-4" data-testid="angebot-einstellungen">
      <div>
        <h2 className="text-lg font-bold text-[#1d1d1f]">Angebote: Haltefrist und Absagegründe</h2>
        <p className="text-sm text-[#86868b]">Die Haltefrist steht als „Gültig bis“ auf dem Angebot und lässt sich je Angebot im Projekt ändern. Vor Ablauf legt SCAFFOLD OS eine Aufgabe „Angebot nachfassen“ an. Eigene Absagegründe erscheinen bei „Nicht beauftragt“ zusätzlich zu den festen Gründen.</p>
      </div>
      {laedt ? <p className="text-sm text-[#86868b]">Lädt …</p> : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#86868b] mb-1">Haltefrist in Tagen (Standard für „Gültig bis“)</label>
              <input type="number" min={1} max={365} step={1} value={haltefrist} onChange={(e) => setHaltefrist(e.target.value)} placeholder={`leer = ${HALTEFRIST_STANDARD_TAGE}`} className={feld} data-testid="haltefrist-tage" />
              <p className="text-[11px] text-[#86868b] mt-1">Gilt ab dem Versanddatum. Schon versendete Angebote behalten ihr Datum.</p>
            </div>
            <div>
              <label className="block text-xs text-[#86868b] mb-1">Erinnerung so viele Tage vor Ablauf</label>
              <input type="number" min={0} max={365} step={1} value={erinnerung} onChange={(e) => setErinnerung(e.target.value)} placeholder={`leer = ${ERINNERUNG_STANDARD_TAGE}`} className={feld} data-testid="erinnerung-tage" />
              <p className="text-[11px] text-[#86868b] mt-1">0 = keine Aufgabe anlegen. Die Aufgabe erscheint unter Aufgaben und im Dashboard, wenn sie fällig wird.</p>
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#86868b] mb-1">Eigene Absagegründe (zusätzlich zu: {Object.values(NB_LABEL).join(', ')})</label>
            {gruende.length > 0 && (
              <ul className="mb-2 flex flex-wrap gap-2" data-testid="absagegruende-liste">
                {gruende.map((g) => (
                  <li key={g} className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-white px-3 py-1 text-sm">
                    {g}
                    <button type="button" onClick={() => setGruende(gruende.filter((x) => x !== g))} className="text-red-700" aria-label={`${g} entfernen`}>×</button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <input value={neu} maxLength={NB_MAX_GRUNDTEXT} onChange={(e) => setNeu(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); hinzufuegen() } }} placeholder="z. B. Preis zu hoch, Termin nicht machbar, Projekt verschoben" className={feld} disabled={gruende.length >= NB_MAX_EIGENE_GRUENDE} data-testid="absagegrund-neu" />
              <button type="button" onClick={hinzufuegen} disabled={gruende.length >= NB_MAX_EIGENE_GRUENDE} className="rounded-xl border border-black/15 bg-white px-3 text-sm font-semibold" data-testid="absagegrund-hinzufuegen">Hinzufügen</button>
            </div>
            <p className="text-[11px] text-[#86868b] mt-1">Höchstens {NB_MAX_EIGENE_GRUENDE} eigene Gründe. Ein entfernter Grund bleibt an schon abgelegten Anfragen als Text erhalten.</p>
          </div>
          {meldung && <p className={`text-sm ${meldung.art === 'ok' ? 'text-emerald-700' : 'text-red-700'}`} role={meldung.art === 'fehler' ? 'alert' : undefined}>{meldung.text}</p>}
          <button type="button" onClick={() => void speichern()} disabled={speichert} className="w-full rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2" data-testid="angebot-einstellungen-speichern">
            <Save className="h-4 w-4" />{speichert ? 'Speichert…' : 'Angebots-Einstellungen speichern'}
          </button>
        </>
      )}
    </div>
  )
}
