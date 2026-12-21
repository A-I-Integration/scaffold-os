'use client'

import { useEffect, useRef, useState } from 'react'
import { bewerteAntwort, istSchreibAnfrage, istSpeicherText, KEINE_VERBINDUNG, type Rueckmeldung } from '@/lib/speicher-rueckmeldung'

// Einheitliche Rückmeldung für JEDEN Speichern-Knopf der App: nach dem Klick erscheint unten „✓ Gespeichert“ oder ein roter
// Fehlertext. Gemeint sind nur schreibende Anfragen (POST/PATCH/PUT), die innerhalb weniger Sekunden nach einem Klick auf einen
// Knopf mit „Speichern“ im Text starten. Masken mit eigener Anzeige behalten sie zusätzlich.
const FENSTER_MS = 4000
type Anzeige = Rueckmeldung & { nr: number }

export default function SpeicherRueckmeldung() {
  const [anzeige, setAnzeige] = useState<Anzeige | null>(null)
  const zaehler = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const w = window as unknown as { __speicherRueckmeldung?: boolean }
    if (w.__speicherRueckmeldung) return
    w.__speicherRueckmeldung = true

    let klick: { zeit: number; knopf: HTMLElement | null } | null = null
    const zeige = (r: Rueckmeldung, knopf: HTMLElement | null) => {
      const nr = ++zaehler.current
      setAnzeige({ ...r, nr })
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => { if (zaehler.current === nr) setAnzeige(null) }, r.ok ? 2500 : 10000)
      if (knopf) {
        const klassen = r.ok ? ['ring-2', 'ring-green-600'] : ['ring-2', 'ring-red-600']
        knopf.classList.add(...klassen)
        setTimeout(() => knopf.classList.remove(...klassen), 2500)
      }
    }

    const beiKlick = (e: MouseEvent) => {
      const k = (e.target as HTMLElement | null)?.closest?.('button, [role="button"], input[type="submit"]') as HTMLElement | null
      if (!k) return
      const text = k instanceof HTMLInputElement ? k.value : k.textContent
      klick = istSpeicherText(text) ? { zeit: Date.now(), knopf: k } : null
    }
    document.addEventListener('click', beiKlick, true)

    const original = window.fetch.bind(window)
    window.fetch = async (eingabe: RequestInfo | URL, optionen?: RequestInit) => {
      const methode = optionen?.method || (eingabe instanceof Request ? eingabe.method : 'GET')
      const url = typeof eingabe === 'string' ? eingabe : eingabe instanceof URL ? eingabe.href : eingabe.url
      const gehoert = !!klick && Date.now() - klick.zeit < FENSTER_MS && istSchreibAnfrage(methode, url, window.location.origin)
      const knopf = klick?.knopf ?? null
      if (!gehoert) return original(eingabe, optionen)
      try {
        const antwort = await original(eingabe, optionen)
        let body: unknown = null
        if ((antwort.headers.get('content-type') || '').includes('json')) body = await antwort.clone().json().catch(() => null)
        zeige(bewerteAntwort(antwort.status, body), knopf)
        return antwort
      } catch (fehler) {
        zeige({ ok: false, text: KEINE_VERBINDUNG }, knopf)
        throw fehler
      }
    }
    // Absichtlich kein Aufräumen: der Eingriff gilt für die ganze Sitzung und ist über das Flag gegen Doppeleinbau geschützt.
  }, [])

  if (!anzeige) return null
  return (
    <div
      role={anzeige.ok ? 'status' : 'alert'}
      data-testid="speicher-rueckmeldung"
      data-art={anzeige.ok ? 'ok' : 'fehler'}
      className={`fixed bottom-4 left-1/2 z-[100] flex max-w-[92vw] -translate-x-1/2 items-start gap-3 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-lg ${anzeige.ok ? 'bg-green-700' : 'bg-red-700'}`}
    >
      <span>{anzeige.ok ? '✓ Gespeichert' : `Nicht gespeichert: ${anzeige.text}`}</span>
      {!anzeige.ok && <button type="button" aria-label="Meldung schließen" className="-mr-1 px-1 text-white/90 hover:text-white" onClick={() => setAnzeige(null)}>✕</button>}
    </div>
  )
}
