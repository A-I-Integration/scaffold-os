'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'

// ============================================================
// SCAFFOLD OS – Anrufer-Erkennung: /kunden/anruf?nummer=+49…
// Genau ein Treffer → Kundenakte (Reiter mit den Notizen) öffnet sich. Mehrere → Auswahl. Keiner → Hinweis.
// Gedacht für den Link der Telefonanlage („Kontakt-URL beim Anruf öffnen“), geht auch von Hand.
// ============================================================

interface Treffer { customer_id: string; kunde: string; ort: string; gefunden: string }

function Inhalt() {
  const router = useRouter()
  const params = useSearchParams()
  const start = params.get('nummer') || ''
  const [nummer, setNummer] = useState(start)
  const [treffer, setTreffer] = useState<Treffer[] | null>(null)
  const [fehler, setFehler] = useState('')
  const [laedt, setLaedt] = useState(false)

  const suche = useCallback(async (n: string, weiterleiten: boolean) => {
    if (!n.trim()) return
    setLaedt(true); setFehler(''); setTreffer(null)
    try {
      const r = await fetch(`/api/kunden/anruf?nummer=${encodeURIComponent(n.trim())}`, { cache: 'no-store' })
      const j = await r.json()
      if (!j.success) { setFehler(j.error || 'Die Suche ist fehlgeschlagen.'); return }
      if (weiterleiten && j.treffer.length === 1) { router.replace(`/kunden/${j.treffer[0].customer_id}?tab=kunde`); return }
      setTreffer(j.treffer)
    } catch { setFehler('Keine Verbindung zum Server.') } finally { setLaedt(false) }
  }, [router])

  useEffect(() => { if (start) void Promise.resolve().then(() => suche(start, true)) }, [start, suche])

  return (
    <main className="mx-auto max-w-xl p-4 space-y-4" data-testid="anruf-seite">
      <h1 className="text-xl font-semibold">📞 Anrufer suchen</h1>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void suche(nummer, false) }}>
        <input className="flex-1 rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm" placeholder="Telefonnummer" value={nummer} onChange={(e) => setNummer(e.target.value)} data-testid="anruf-nummer" />
        <button type="submit" className="rounded-xl bg-[#e8590c] px-4 py-2.5 text-sm font-semibold text-white" data-testid="anruf-suchen">Suchen</button>
      </form>
      {laedt && <p className="text-sm text-[#86868b]">Suche …</p>}
      {fehler && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{fehler}</p>}
      {treffer && treffer.length === 0 && (
        <div className="rounded-xl border border-black/10 bg-white p-4 text-sm space-y-2" data-testid="anruf-keiner">
          <p>Zu dieser Nummer gibt es noch keinen Kunden oder Ansprechpartner.</p>
          <Link href="/kunden" className="font-semibold text-[#e8590c]">Zur Kundenliste (neuen Kunden anlegen)</Link>
        </div>
      )}
      {treffer && treffer.length > 0 && (
        <ul className="divide-y divide-black/5 rounded-xl border border-black/10 bg-white" data-testid="anruf-treffer">
          {treffer.map((t) => (
            <li key={t.customer_id}>
              <Link href={`/kunden/${t.customer_id}?tab=kunde`} className="block p-3 hover:bg-black/5">
                <span className="font-medium">{t.kunde || '(ohne Namen)'}</span>
                <span className="block text-sm text-[#86868b]">{[t.ort, t.gefunden].filter(Boolean).join(' · ')}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

export default function AnrufSeite() {
  return <Suspense fallback={<p className="p-4 text-sm text-[#86868b]">Lade …</p>}><Inhalt /></Suspense>
}
