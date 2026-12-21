'use client'

import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'

// ============================================================
// SCAFFOLD OS – Einstellungen → KI-Funktionen: ein Schalter je Betrieb (nur Administrator).
// Aus = keine Anfrage an einen KI-Dienst, die KI-Knöpfe melden dann „ausgeschaltet“.
// Vorhandene Daten, Angebote und Berechnungen bleiben unverändert; die festen Berechnungen (Material, Preise) laufen ohne KI.
// ============================================================

const FUNKTIONEN = [
  'Angebotsassistent (Anfrage aus Freitext, Vorab-Angebot)',
  'Leistungsverzeichnis einlesen und übersetzen, Belegvorlage übernehmen',
  'Hilfe-Assistent und Sprachnotiz',
  'Lager: Foto lesen und zählen, Prognose',
  'Gerüst-Maker (Beschreibung, Skizze) und CAD (Befehlsleiste, Grundriss-Analyse, DIN-Check, Foto-Analyse)',
  'Planung: Abbau, Umdisposition, Wochenplanung, Team-Vorschlag, Tourenplan',
]

export default function KiEinstellungen() {
  const [aktiv, setAktiv] = useState(true)
  const [laedt, setLaedt] = useState(true)
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)

  useEffect(() => {
    let a = true
    fetch('/api/company').then((r) => r.json()).then((j) => { if (a && j?.success && j.company) setAktiv(j.company.ki_aktiv !== false) }).catch(() => undefined).finally(() => { if (a) setLaedt(false) })
    return () => { a = false }
  }, [])

  async function speichern() {
    setSpeichert(true); setMeldung(null)
    try {
      const r = await fetch('/api/company', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ki_aktiv: aktiv }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setMeldung({ art: 'ok', text: aktiv ? 'Gespeichert. Die KI-Funktionen sind eingeschaltet.' : 'Gespeichert. Die KI-Funktionen sind ausgeschaltet; die Änderung gilt spätestens nach etwa 15 Sekunden überall.' })
    } catch (e) { setMeldung({ art: 'fehler', text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setSpeichert(false) }
  }

  return (
    <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-4" data-testid="ki-einstellungen">
      <div>
        <h2 className="text-lg font-bold text-[#1d1d1f]">KI-Funktionen</h2>
        <p className="text-sm text-[#86868b]">Ist der Schalter aus, geht keine Anfrage mehr an einen KI-Dienst. Die festen Berechnungen (Material, Preise, Rechnungen) laufen weiter wie bisher.</p>
      </div>
      {laedt ? <p className="text-sm text-[#86868b]">Lädt …</p> : (
        <>
          <label className="flex items-center gap-3 text-sm font-semibold text-[#1d1d1f]">
            <input type="checkbox" checked={aktiv} onChange={(e) => setAktiv(e.target.checked)} className="h-5 w-5" data-testid="ki-aktiv" />
            KI-Funktionen eingeschaltet
          </label>
          <div>
            <p className="text-sm font-semibold text-[#1d1d1f]">Betroffen sind:</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-[#1d1d1f] space-y-0.5">{FUNKTIONEN.map((f) => <li key={f}>{f}</li>)}</ul>
          </div>
          {meldung && <p className={`text-sm ${meldung.art === 'ok' ? 'text-emerald-700' : 'text-red-700'}`} role={meldung.art === 'fehler' ? 'alert' : undefined}>{meldung.text}</p>}
          <button type="button" onClick={() => void speichern()} disabled={speichert} className="w-full rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2" data-testid="ki-speichern">
            <Save className="h-4 w-4" />{speichert ? 'Speichert…' : 'KI-Einstellung speichern'}
          </button>
        </>
      )}
    </div>
  )
}
