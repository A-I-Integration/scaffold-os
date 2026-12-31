'use client'

import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { EXTERNE_DIENSTE, dienstAktivAusWert, type ExternerDienst } from '@/lib/externe-dienste'

// ============================================================
// SCAFFOLD OS – Einstellungen → Sicherheit & Daten: externe Dienste je Betrieb ein- oder ausschalten (nur Administrator).
// Aus = es geht keine Anfrage mehr an diesen Dienst; vorhandene Daten bleiben unverändert.
// ============================================================

export default function ExterneDiensteEinstellungen() {
  const [aktiv, setAktiv] = useState<Record<ExternerDienst, boolean>>({ google_karten: true, osm_dienste: true, autodesk: true })
  const [laedt, setLaedt] = useState(true)
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)

  useEffect(() => {
    let a = true
    fetch('/api/company').then((r) => r.json()).then((j) => {
      if (a && j?.success && j.company) {
        const w = j.company.externe_dienste
        setAktiv({ google_karten: dienstAktivAusWert(w, 'google_karten'), osm_dienste: dienstAktivAusWert(w, 'osm_dienste'), autodesk: dienstAktivAusWert(w, 'autodesk') })
      }
    }).catch(() => undefined).finally(() => { if (a) setLaedt(false) })
    return () => { a = false }
  }, [])

  async function speichern() {
    setSpeichert(true); setMeldung(null)
    try {
      const r = await fetch('/api/company', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ externe_dienste: aktiv }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setMeldung({ art: 'ok', text: 'Gespeichert. Die Änderung gilt spätestens nach etwa 15 Sekunden.' })
    } catch (e) { setMeldung({ art: 'fehler', text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setSpeichert(false) }
  }

  return (
    <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-4" data-testid="externe-dienste-einstellungen">
      <div>
        <h2 className="text-lg font-bold text-[#1d1d1f]">Externe Dienste</h2>
        <p className="text-sm text-[#86868b]">Hier legst Du fest, an welche Dienste außerhalb von SCAFFOLD OS Daten gehen dürfen. Ist ein Dienst aus, geht keine Anfrage mehr dorthin. Vorhandene Daten, Angebote und Rechnungen bleiben unverändert.</p>
      </div>
      {laedt ? <p className="text-sm text-[#86868b]">Lädt …</p> : (
        <>
          <ul className="space-y-3">
            {EXTERNE_DIENSTE.map((d) => (
              <li key={d.id} className="rounded-lg border border-black/10 bg-white p-3">
                <label className="flex items-center gap-3 text-sm font-semibold text-[#1d1d1f]">
                  <input type="checkbox" checked={aktiv[d.id]} onChange={(e) => setAktiv((v) => ({ ...v, [d.id]: e.target.checked }))} className="h-5 w-5" data-testid={`dienst-${d.id}`} />
                  {d.label}
                </label>
                <p className="mt-1 text-xs text-[#515154]">Anbieter: {d.anbieter}. {d.daten}</p>
                <p className="text-xs text-[#86868b]">Wenn aus: {d.ohne}</p>
              </li>
            ))}
          </ul>
          <p className="text-xs text-[#86868b]">Die KI hat einen eigenen Schalter im Reiter „KI“. Der Werbe-Tag von Google läuft nur auf der Website scaffoldos.de und nie in Kundeninstanzen.</p>
          {meldung && <p className={`text-sm ${meldung.art === 'ok' ? 'text-emerald-700' : 'text-red-700'}`} role={meldung.art === 'fehler' ? 'alert' : undefined} data-testid="externe-dienste-meldung">{meldung.text}</p>}
          <button type="button" onClick={() => void speichern()} disabled={speichert} className="w-full rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2" data-testid="externe-dienste-speichern">
            <Save className="h-4 w-4" />{speichert ? 'Speichert…' : 'Einstellung speichern'}
          </button>
        </>
      )}
    </div>
  )
}
