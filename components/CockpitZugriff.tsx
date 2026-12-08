'use client'

import { useCallback, useEffect, useState } from 'react'

// ============================================================
// SCAFFOLD OS – wer sieht das Umsatz-Cockpit? Erscheint nur für Admins, die das verwalten dürfen
// (Freigeschaltete, bzw. bei der Ersteinrichtung jeder Admin). Alle anderen sehen diesen Block nicht.
// ============================================================

interface Person { id: string; name: string; rolle: string; aktiv: boolean }

export default function CockpitZugriff({ onGeaendert }: { onGeaendert?: () => void }) {
  const [darf, setDarf] = useState(false)
  const [personen, setPersonen] = useState<Person[]>([])
  const [erst, setErst] = useState(false)
  const [warnung, setWarnung] = useState('')
  const [fehler, setFehler] = useState('')
  const laden = useCallback(async () => {
    try {
      const j = await (await fetch('/api/cockpit-zugriff', { cache: 'no-store' })).json()
      if (!j.success) return
      setDarf(!!j.darfVerwalten); setPersonen(j.personen || []); setErst(!!j.ersteinrichtung); setWarnung(j.tabelleFehlt ? j.warnung : '')
    } catch { /* Block bleibt weg */ }
  }, [])
  useEffect(() => { laden() }, [laden])
  async function umschalten(p: Person) {
    setFehler('')
    const j = await (await fetch('/api/cockpit-zugriff', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: p.id, aktiv: !p.aktiv }) })).json()
    if (!j.success) setFehler(j.error || 'Änderung fehlgeschlagen.'); else { await laden(); onGeaendert?.() }
  }
  if (warnung) return <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">{warnung}</div>
  if (!darf) return null
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="cockpit-zugriff">
      <h2 className="mb-1 font-semibold">Wer sieht das Umsatz-Cockpit und die Geschäftszahlen?</h2>
      <p className="mb-1 text-xs text-slate-500">Gilt auch für Umsatz, Kosten, Gewinn, Marge und Lagerwert auf der Übersicht. Wer nicht angehakt ist, kann alles andere wie gewohnt nutzen.</p>
      <p className="mb-3 text-xs text-slate-500">{erst ? 'Noch niemand freigeschaltet: Hake die Personen an, die das Cockpit sehen sollen. Danach können nur noch diese Personen die Liste ändern.' : 'Nur die angehakten Personen sehen die Umsatzzahlen und ändern diese Liste.'}</p>
      {fehler && <div role="alert" className="mb-2 rounded-lg border border-red-300 bg-red-50 p-2 text-sm text-red-800">{fehler}</div>}
      <ul className="space-y-1">
        {personen.map((p) => (
          <li key={p.id}><label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={p.aktiv} onChange={() => umschalten(p)} />{p.name} <span className="text-xs text-slate-500">({p.rolle === 'admin' ? 'Admin' : 'Disposition'})</span></label></li>
        ))}
      </ul>
    </section>
  )
}
