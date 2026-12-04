'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { hinweisAktiv } from '@/lib/monatsabrechnung'

// ============================================================
// SCAFFOLD OS – Dashboard: Hinweis auf noch zu schreibende Rechnungen ab dem 25. des Monats (für das ganze Büro).
// Zeigt nur Anzahlen, keine Beträge; die Beträge (Cockpit) stehen nur Admins auf der Seite selbst zur Verfügung.
// ============================================================

export default function MonatsabrechnungCard() {
  const [z, setZ] = useState<{ miete: number; ohne: number } | null>(null)
  useEffect(() => {
    const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
    if (!hinweisAktiv(heute)) return
    fetch('/api/monatsabrechnung', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j.success) setZ({ miete: (j.miete || []).length, ohne: (j.ohneRechnung || []).length }) }).catch(() => {})
  }, [])
  if (!z || z.miete + z.ohne === 0) return null
  return (
    <section className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4" data-testid="monatsabrechnung-karte">
      <h2 className="mb-1 font-semibold">Monatsende: Rechnungen noch zu schreiben</h2>
      <p className="text-sm">{z.miete > 0 && `${z.miete} Mietrechnung${z.miete === 1 ? '' : 'en'}`}{z.miete > 0 && z.ohne > 0 && ' · '}{z.ohne > 0 && `${z.ohne} gestellte${z.ohne === 1 ? 's' : ''} Gerüst${z.ohne === 1 ? '' : 'e'} ohne Rechnung`}</p>
      <Link href="/monatsabrechnung" className="mt-2 inline-block text-sm font-semibold underline">Zur Monatsabrechnung</Link>
    </section>
  )
}
