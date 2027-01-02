'use client'

import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'

// ============================================================
// SCAFFOLD OS – Einstellungen → Zahlungen & Mahnwesen: E-Rechnung (nur Administrator kann speichern).
// Eine Angabe je Betrieb: war der Gesamtumsatz 2026 über 800.000 €? Davon hängt ab, ob „Nur PDF“ im Rechnungsversand
// an inländische Geschäftskunden 2027 noch erlaubt ist (UStG § 27 Abs. 38). ZUGFeRD und XRechnung gehen immer.
// ============================================================

type Wahl = 'ja' | 'nein' | 'offen'
const ausWert = (v: unknown): Wahl => (v === true ? 'ja' : v === false ? 'nein' : 'offen')
const zuWert = (w: Wahl): boolean | null => (w === 'ja' ? true : w === 'nein' ? false : null)

export default function ERechnungEinstellungen() {
  const [wahl, setWahl] = useState<Wahl>('offen')
  const [laedt, setLaedt] = useState(true)
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)

  useEffect(() => {
    let a = true
    fetch('/api/company').then((r) => r.json()).then((j) => {
      if (a && j?.success && j.company) setWahl(ausWert(j.company.erechnung_ueber_grenze))
    }).catch(() => undefined).finally(() => { if (a) setLaedt(false) })
    return () => { a = false }
  }, [])

  async function speichern() {
    setSpeichert(true); setMeldung(null)
    try {
      const r = await fetch('/api/company', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ erechnung_ueber_grenze: zuWert(wahl) }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setMeldung({ art: 'ok', text: 'Gespeichert.' })
    } catch (e) { setMeldung({ art: 'fehler', text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setSpeichert(false) }
  }

  const optionen: [Wahl, string, string][] = [
    ['ja', 'Ja, über 800.000 €', 'Seit 1.1.2027 musst Du an inländische Geschäftskunden eine E-Rechnung senden. „Nur PDF“ ist im Versand gesperrt.'],
    ['nein', 'Nein, bis 800.000 €', 'Bis 31.12.2027 darf eine PDF per E-Mail noch mit Zustimmung des Kunden gehen. Ab 1.1.2028 müssen alle E-Rechnungen senden.'],
    ['offen', 'Weiß ich noch nicht', 'Bis zur Angabe ist „Nur PDF“ für inländische Geschäftskunden gesperrt. Privatkunden sind nicht betroffen.'],
  ]

  return (
    <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-4" data-testid="erechnung-einstellungen">
      <div>
        <h2 className="text-lg font-bold text-[#1d1d1f]">E-Rechnung</h2>
        <p className="text-sm text-[#86868b]">Betrug der Gesamtumsatz dieses Betriebs im Jahr 2026 mehr als 800.000 €? Die Angabe bestimmt, ob Rechnungen 2027 noch als „Nur PDF“ per E-Mail gehen dürfen. ZUGFeRD und XRechnung sind immer möglich. Im Zweifel klärst Du die Angabe mit Deinem Steuerberater.</p>
      </div>
      {laedt ? <p className="text-sm text-[#86868b]">Lädt …</p> : (
        <>
          <fieldset className="space-y-2">
            <legend className="sr-only">Gesamtumsatz 2026 über 800.000 Euro</legend>
            {optionen.map(([k, titel, text]) => (
              <label key={k} className="flex items-start gap-3 rounded-lg border border-black/10 bg-white p-3 cursor-pointer">
                <input type="radio" name="erechnung-grenze" className="mt-1 h-5 w-5" checked={wahl === k} onChange={() => setWahl(k)} data-testid={`erechnung-grenze-${k}`} />
                <span><span className="block text-sm font-semibold text-[#1d1d1f]">{titel}</span><span className="block text-xs text-[#515154]">{text}</span></span>
              </label>
            ))}
          </fieldset>
          {meldung && <p className={`text-sm ${meldung.art === 'ok' ? 'text-emerald-700' : 'text-red-700'}`} role={meldung.art === 'fehler' ? 'alert' : undefined} data-testid="erechnung-meldung">{meldung.text}</p>}
          <button type="button" onClick={() => void speichern()} disabled={speichert} className="w-full rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2" data-testid="erechnung-speichern">
            <Save className="h-4 w-4" />{speichert ? 'Speichert…' : 'Einstellung speichern'}
          </button>
        </>
      )}
    </div>
  )
}
