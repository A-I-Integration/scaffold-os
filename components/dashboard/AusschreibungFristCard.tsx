'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { abgabeText } from '@/lib/abgabetermine'
import { faelligeAusschreibungen, type AusschreibungFrist } from '@/lib/ausschreibung-fristen'

// ============================================================
// SCAFFOLD OS – Dashboard: Angebotsfristen öffentlicher Ausschreibungen (nächste 14 Tage oder überschritten).
// Blendet sich aus, wenn nichts ansteht oder keine Berechtigung besteht (Ausschreibungen sehen nur Admin und Disposition).
// ============================================================

const de = (d: string) => d.split('-').reverse().join('.')
const heuteIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export default function AusschreibungFristCard() {
  const router = useRouter()
  const [liste, setListe] = useState<AusschreibungFrist[]>([])
  useEffect(() => {
    let aktiv = true
    fetch('/api/ausschreibungen', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (aktiv && j.success) setListe(faelligeAusschreibungen(j.ausschreibungen || [], heuteIso()))
    }).catch(() => {})
    return () => { aktiv = false }
  }, [])
  if (liste.length === 0) return null
  return (
    <section className="mb-6 rounded-xl border border-[#c9d9ea] bg-[#eef4fb] p-4" data-testid="ausschreibung-frist-karte">
      <h2 className="mb-2 font-semibold">Angebotsfristen Ausschreibungen</h2>
      <ul className="space-y-1.5">
        {liste.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => router.push(`/ausschreibungen/${a.id}`)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left text-sm hover:bg-[#f5f5f7]">
              <span><strong>{a.titel}</strong>{a.vergabenummer ? ` · ${a.vergabenummer}` : ''}{a.auftraggeber ? ` · ${a.auftraggeber}` : ''}</span>
              <span className={a.tage <= 3 ? 'font-semibold text-[#a02626]' : 'font-semibold text-[#8a5a12]'}>Frist {de(a.datum)} · {abgabeText(a.tage, a.uhrzeit)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
