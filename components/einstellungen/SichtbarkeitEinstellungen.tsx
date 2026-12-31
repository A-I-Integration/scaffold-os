'use client'

import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { SICHTBARKEIT_UMGESETZT, SICHTBARKEIT_ROLLEN_LABEL, istAusgeblendet, normalisiereSichtbarkeit, type SichtbarkeitBereich } from '@/lib/sichtbarkeit'

// ============================================================
// SCAFFOLD OS – Einstellungen → Sicherheit & Daten: Sichtbarkeit je Rolle (nur Administrator).
// Der Standard bleibt wie bisher. Hier kann nur zusätzlich ausgeblendet werden; der Administrator sieht immer alles.
// Die Sperre gilt serverseitig: die Daten werden für die Rolle gar nicht erst ausgeliefert.
// ============================================================

type Auswahl = Record<SichtbarkeitBereich, string[]>
const LEER: Auswahl = { preise_margen: [], loehne_kosten: [], kundendaten: [] }

export default function SichtbarkeitEinstellungen() {
  const [auswahl, setAuswahl] = useState<Auswahl>(LEER)
  const [laedt, setLaedt] = useState(true)
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)

  useEffect(() => {
    let a = true
    fetch('/api/company').then((r) => r.json()).then((j) => {
      if (a && j?.success && j.company) setAuswahl(normalisiereSichtbarkeit(j.company.sichtbarkeit))
    }).catch(() => undefined).finally(() => { if (a) setLaedt(false) })
    return () => { a = false }
  }, [])

  function umschalten(bereich: SichtbarkeitBereich, rolle: string, ausblenden: boolean) {
    setAuswahl((v) => ({ ...v, [bereich]: ausblenden ? [...v[bereich].filter((r) => r !== rolle), rolle] : v[bereich].filter((r) => r !== rolle) }))
  }

  async function speichern() {
    setSpeichert(true); setMeldung(null)
    try {
      const r = await fetch('/api/company', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sichtbarkeit: auswahl }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setMeldung({ art: 'ok', text: 'Gespeichert. Die Änderung gilt spätestens nach etwa 15 Sekunden.' })
    } catch (e) { setMeldung({ art: 'fehler', text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setSpeichert(false) }
  }

  return (
    <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-4" data-testid="sichtbarkeit-einstellungen">
      <div>
        <h2 className="text-lg font-bold text-[#1d1d1f]">Sichtbarkeit je Rolle</h2>
        <p className="text-sm text-[#86868b]">Hier legst Du fest, was eine Rolle in diesem Betrieb nicht sehen soll. Ohne Haken bleibt alles wie bisher. Der Administrator sieht immer alles. Ausgeblendete Daten werden für die Rolle gar nicht erst ausgeliefert.</p>
      </div>
      {laedt ? <p className="text-sm text-[#86868b]">Lädt …</p> : (
        <>
          <ul className="space-y-3">
            {SICHTBARKEIT_UMGESETZT.map((b) => (
              <li key={b.id} className="rounded-lg border border-black/10 bg-white p-3" data-testid={`sichtbarkeit-bereich-${b.id}`}>
                <p className="text-sm font-semibold text-[#1d1d1f]">{b.label}</p>
                <p className="text-xs text-[#515154] mb-2">{b.beschreibung}</p>
                <div className="flex flex-wrap gap-4">
                  {b.rollen.map((rolle) => (
                    <label key={rolle} className="flex items-center gap-2 text-sm text-[#1d1d1f]">
                      <input type="checkbox" className="h-5 w-5" checked={istAusgeblendet(auswahl, b.id, rolle)} onChange={(e) => umschalten(b.id, rolle, e.target.checked)} data-testid={`sichtbarkeit-${b.id}-${rolle}`} />
                      Für {SICHTBARKEIT_ROLLEN_LABEL[rolle] || rolle} ausblenden
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-[#86868b]">Mitarbeiter sehen Preise ohnehin nie. Löhne sieht nur der Administrator. Weitere Bereiche folgen.</p>
          {meldung && <p className={`text-sm ${meldung.art === 'ok' ? 'text-emerald-700' : 'text-red-700'}`} role={meldung.art === 'fehler' ? 'alert' : undefined} data-testid="sichtbarkeit-meldung">{meldung.text}</p>}
          <button type="button" onClick={() => void speichern()} disabled={speichert} className="w-full rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2" data-testid="sichtbarkeit-speichern">
            <Save className="h-4 w-4" />{speichert ? 'Speichert…' : 'Einstellung speichern'}
          </button>
        </>
      )}
    </div>
  )
}
