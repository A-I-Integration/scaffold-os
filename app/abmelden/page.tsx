'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'

// ============================================================
// SCAFFOLD OS – Newsletter abmelden (öffentlich, ohne Login). Der Link steht in jeder Newsletter-Mail.
// Erst ein Klick auf „Abmelden“ meldet ab; das Öffnen des Links allein ändert nichts (Mailprogramme prüfen Links oft vorab).
// ============================================================

function Inhalt() {
  const t = useSearchParams().get('t') || ''
  const [zustand, setZustand] = useState<'pruefe' | 'bereit' | 'ungueltig' | 'sendet' | 'fertig' | 'fehler'>('pruefe')
  const [text, setText] = useState('')

  useEffect(() => {
    let a = true
    fetch(`/api/newsletter-abmeldung?t=${encodeURIComponent(t)}`).then((r) => r.json())
      .then((j) => { if (a) setZustand(j?.gueltig ? 'bereit' : 'ungueltig') })
      .catch(() => { if (a) setZustand('fehler') })
    return () => { a = false }
  }, [t])

  async function abmelden() {
    setZustand('sendet')
    try {
      const j = await (await fetch('/api/newsletter-abmeldung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t }) })).json()
      if (j?.success) setZustand('fertig')
      else { setText(j?.error || ''); setZustand('fehler') }
    } catch { setZustand('fehler') }
  }

  return (
    <main className="min-h-screen bg-[#fbfbfd] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-black/5 bg-white p-8 text-center shadow-lg shadow-black/5" data-testid="abmelden-seite">
        <h1 className="text-xl font-semibold text-[#1d1d1f]">Newsletter abmelden</h1>
        {zustand === 'pruefe' && <p className="mt-4 text-sm text-[#6e6e73]">Einen Moment …</p>}
        {(zustand === 'bereit' || zustand === 'sendet') && (
          <>
            <p className="mt-4 text-sm text-[#6e6e73]">Möchten Sie keine Informationen mehr per E-Mail erhalten?</p>
            <button onClick={abmelden} disabled={zustand === 'sendet'} data-testid="abmelden-knopf"
              className="mt-6 w-full rounded-full bg-[#e8590c] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d14e06] disabled:opacity-60">
              {zustand === 'sendet' ? 'Einen Moment …' : 'Jetzt abmelden'}
            </button>
          </>
        )}
        {zustand === 'fertig' && <p className="mt-4 text-sm text-[#1d1d1f]" data-testid="abmelden-fertig">Sie sind abgemeldet und bekommen keine weiteren Newsletter mehr.</p>}
        {zustand === 'ungueltig' && <p className="mt-4 text-sm text-[#6e6e73]" data-testid="abmelden-ungueltig">Dieser Abmelde-Link ist ungültig oder unvollständig. Bitte den Link in der E-Mail noch einmal vollständig öffnen.</p>}
        {zustand === 'fehler' && <p className="mt-4 text-sm text-red-700">{text || 'Das hat gerade nicht geklappt. Bitte später noch einmal versuchen.'}</p>}
      </div>
    </main>
  )
}

export default function AbmeldenSeite() {
  return <Suspense fallback={null}><Inhalt /></Suspense>
}
