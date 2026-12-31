'use client'

import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { BEWERTUNGEN, BEWERTUNG_LABEL } from '@/lib/kunden-bonitaet'
import { BEZEICHNUNG_MAX, STANDARD_EINSTELLUNGEN, normalisiereBonitaetEinstellungen, pruefeBonitaetEinstellungen, type BonitaetEinstellungen } from '@/lib/bonitaet-einstellungen'

// ============================================================
// SCAFFOLD OS – Einstellungen → Kundenbewertung: Bezeichnung und Score-Abzug je Stufe sowie die Ampel-Schwellen.
// Die Stufen AAA bis C bleiben fest; benannt und gewichtet werden sie vom Betrieb.
// ============================================================

type Eingabe = { bezeichnungen: Record<string, string>; abzuege: Record<string, string>; gruenAb: string; orangeAb: string }
const aus = (e: BonitaetEinstellungen): Eingabe => ({
  bezeichnungen: { ...e.bezeichnungen },
  abzuege: Object.fromEntries(BEWERTUNGEN.map((b) => [b, String(e.abzuege[b])])),
  gruenAb: String(e.gruenAb), orangeAb: String(e.orangeAb),
})

export default function BonitaetEinstellungenForm() {
  const [f, setF] = useState<Eingabe>(aus(STANDARD_EINSTELLUNGEN))
  const [laedt, setLaedt] = useState(true)
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)

  useEffect(() => {
    let aktiv = true
    fetch('/api/company').then((r) => r.json()).then((j) => { if (aktiv && j?.success && j.company) setF(aus(normalisiereBonitaetEinstellungen(j.company.bonitaet_einstellungen))) }).catch(() => undefined).finally(() => { if (aktiv) setLaedt(false) })
    return () => { aktiv = false }
  }, [])

  const payload = () => ({
    bezeichnungen: f.bezeichnungen,
    abzuege: Object.fromEntries(BEWERTUNGEN.map((b) => [b, f.abzuege[b]])),
    gruenAb: f.gruenAb, orangeAb: f.orangeAb,
  })

  async function speichern() {
    setMeldung(null)
    const fehler = pruefeBonitaetEinstellungen(payload())
    if (fehler) { setMeldung({ art: 'fehler', text: fehler }); return }
    setSpeichert(true)
    try {
      const r = await fetch('/api/company', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bonitaet_einstellungen: payload() }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setF(aus(normalisiereBonitaetEinstellungen(j.company?.bonitaet_einstellungen ?? payload())))
      setMeldung({ art: 'ok', text: 'Gespeichert. Gilt sofort für alle Kunden (Reiter „Zahlung & Bonität“).' })
    } catch (e) { setMeldung({ art: 'fehler', text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setSpeichert(false) }
  }

  const feld = 'w-full px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-amber-500'
  return (
    <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-4" data-testid="bonitaet-einstellungen">
      <div>
        <h2 className="text-lg font-bold text-[#1d1d1f]">Kundenbewertung und Score</h2>
        <p className="text-sm text-[#86868b]">Jede Stufe bekommt eine eigene Bezeichnung und einen Abzug im Score (Punkte von 100). Die Ampel schaltet bei den Grenzen unten um. Sichtbar nur für Administratoren.</p>
      </div>
      {laedt ? <p className="text-sm text-[#86868b]">Lädt …</p> : (
        <>
          <div className="space-y-2">
            <div className="grid grid-cols-[3rem_1fr_6rem] gap-2 text-xs text-[#86868b]"><span>Stufe</span><span>Bezeichnung</span><span>Abzug</span></div>
            {BEWERTUNGEN.map((b) => (
              <div key={b} className="grid grid-cols-[3rem_1fr_6rem] gap-2 items-center">
                <span className="text-sm font-semibold text-[#1d1d1f]">{b}</span>
                <input className={feld} maxLength={BEZEICHNUNG_MAX} value={f.bezeichnungen[b] ?? ''} placeholder={BEWERTUNG_LABEL[b]} onChange={(e) => setF({ ...f, bezeichnungen: { ...f.bezeichnungen, [b]: e.target.value } })} data-testid={`bonitaet-bezeichnung-${b}`} />
                <input className={feld} inputMode="numeric" value={f.abzuege[b] ?? ''} onChange={(e) => setF({ ...f, abzuege: { ...f.abzuege, [b]: e.target.value } })} data-testid={`bonitaet-abzug-${b}`} />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-[#86868b]">Grün ab (Punkte)
              <input className={`${feld} mt-1`} inputMode="numeric" value={f.gruenAb} onChange={(e) => setF({ ...f, gruenAb: e.target.value })} data-testid="bonitaet-gruen-ab" />
            </label>
            <label className="block text-xs text-[#86868b]">Orange ab (Punkte, darunter Rot)
              <input className={`${feld} mt-1`} inputMode="numeric" value={f.orangeAb} onChange={(e) => setF({ ...f, orangeAb: e.target.value })} data-testid="bonitaet-orange-ab" />
            </label>
          </div>
          {meldung && <p className={`text-sm ${meldung.art === 'ok' ? 'text-emerald-700' : 'text-red-700'}`} role={meldung.art === 'fehler' ? 'alert' : undefined} data-testid="bonitaet-einstellungen-meldung">{meldung.text}</p>}
          <button type="button" onClick={() => void speichern()} disabled={speichert} className="w-full rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2" data-testid="bonitaet-einstellungen-speichern">
            <Save className="h-4 w-4" />{speichert ? 'Speichert…' : 'Bewertung speichern'}
          </button>
        </>
      )}
    </div>
  )
}
