'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { abgabeText } from '@/lib/abgabetermine'

// ============================================================
// SCAFFOLD OS – Dashboard: Abgabetermine (Submission) offener Anfragen in den nächsten 14 Tagen oder überschritten.
// Blendet sich aus, wenn nichts ansteht oder keine Berechtigung besteht.
// ============================================================

interface Eintrag { id: string; nummer: string | null; absender_name: string; absender_firma: string | null; baustelle_name: string | null; baustelle_adresse: string | null; abgabedatum: string; abgabe_uhrzeit: string | null; status: string; tage: number }
interface ProjektEintrag { id: string; name: string | null; adresse: string | null; abgabedatum: string; abgabe_uhrzeit: string | null; tage: number }
const de = (d: string) => d.split('-').reverse().join('.')

export default function AnfrageAbgabeCard() {
  const router = useRouter()
  const [liste, setListe] = useState<Eintrag[]>([])
  const [projekte, setProjekte] = useState<ProjektEintrag[]>([])
  useEffect(() => {
    fetch('/api/anfragen?faellig=1', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j.success) setListe(j.anfragen || []) }).catch(() => {})
    fetch('/api/projekt-abgaben', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j.success) setProjekte(j.projekte || []) }).catch(() => {})
  }, [])
  if (liste.length === 0 && projekte.length === 0) return null
  return (
    <section className="mb-6 rounded-xl border border-[#c9d9ea] bg-[#eef4fb] p-4" data-testid="abgabe-karte">
      <h2 className="mb-2 font-semibold">Abgabetermine offener Anfragen</h2>
      <ul className="space-y-1.5">
        {liste.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => router.push(`/externe-anfragen?id=${a.id}`)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left text-sm shadow-sm hover:bg-[#f7fafd]">
              <span><strong>{a.nummer || '–'}</strong> · {a.absender_firma || a.absender_name}{a.baustelle_name || a.baustelle_adresse ? ` · ${a.baustelle_name || a.baustelle_adresse}` : ''}</span>
              <span className={a.tage <= 3 ? 'font-semibold text-[#a02626]' : 'font-semibold text-[#8a5a12]'}>Abgabe {de(a.abgabedatum)} · {abgabeText(a.tage, a.abgabe_uhrzeit)}</span>
            </button>
          </li>
        ))}
        {projekte.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => router.push('/anfragen-angebote')} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left text-sm shadow-sm hover:bg-[#f7fafd]" data-testid="abgabe-projekt">
              <span><strong>{p.name || '–'}</strong>{p.adresse ? ` · ${p.adresse}` : ''}</span>
              <span className={p.tage <= 3 ? 'font-semibold text-[#a02626]' : 'font-semibold text-[#8a5a12]'}>Abgabe {de(p.abgabedatum)} · {abgabeText(p.tage, p.abgabe_uhrzeit)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
