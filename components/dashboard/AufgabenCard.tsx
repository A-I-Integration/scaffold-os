'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import AufgabeErledigtDialog, { type TerminAngabe } from '@/components/AufgabeErledigtDialog'
import { istTerminAufgabe } from '@/lib/fahrzeug-termine'

// ============================================================
// SCAFFOLD OS – Dashboard: meine offenen Aufgaben, die heute oder in den nächsten 3 Tagen fällig oder überfällig sind.
// Blendet sich aus, wenn nichts ansteht. Hier lässt sich direkt abhaken.
// ============================================================

interface Eintrag { id: string; titel: string; faellig: string | null; status: string; bezug_label: string | null; bezug_id?: string | null }
const de = (d: string) => d.split('-').reverse().join('.')

export default function AufgabenCard() {
  const [liste, setListe] = useState<Eintrag[]>([])
  const laden = () => fetch('/api/aufgaben?faellig=1', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j.success) setListe(j.aufgaben || []) }).catch(() => {})
  useEffect(() => { laden() }, [])
  const [frage, setFrage] = useState<Eintrag | null>(null)
  async function erledigen(notiz: string, termin?: TerminAngabe): Promise<string | null> {
    if (!frage) return null
    const j = await fetch('/api/aufgaben', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: frage.id, aktion: 'erledigt', notiz, ...(termin ? { termin } : {}) }) }).then((r) => r.json()).catch(() => null)
    if (!j?.success) return j?.error || 'Das hat nicht geklappt.'
    setFrage(null); laden()
    return null
  }
  if (liste.length === 0) return null
  return (
    <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4" data-testid="aufgaben-karte">
      <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Meine Aufgaben</h2><Link className="text-sm underline" href="/aufgaben">Alle ansehen</Link></div>
      <ul className="space-y-1.5">
        {liste.map((a) => (
          <li key={a.id} className="flex items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={false} onChange={() => setFrage(a)} aria-label={`${a.titel} erledigt`} />
            <span className="flex-1">{a.titel}{a.bezug_label ? ` · ${a.bezug_label}` : ''}</span>
            {a.faellig && <span className={a.status === 'ueberfaellig' ? 'font-semibold text-red-700' : 'text-slate-600'}>{de(a.faellig)}</span>}
          </li>
        ))}
      </ul>
      {frage && <AufgabeErledigtDialog titel={frage.titel} mitTermin={istTerminAufgabe(frage.titel, frage.bezug_id)} onBestaetigen={erledigen} onAbbrechen={() => setFrage(null)} />}
    </section>
  )
}
