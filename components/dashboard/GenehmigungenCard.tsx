'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { artLabel, restText } from '@/lib/genehmigungen'

// ============================================================
// SCAFFOLD OS – Dashboard: Genehmigungen der Straßenbehörde, die bald ablaufen oder abgelaufen sind.
// Blendet sich aus, wenn nichts ansteht oder keine Berechtigung besteht.
// ============================================================

interface Eintrag { id: string; project_id: string; art: string; behoerde: string | null; gueltig_bis: string; status: 'bald' | 'abgelaufen'; tage: number; baustelle: string; adresse: string | null; customer_id: string | null }
const de = (d: string) => d.split('-').reverse().join('.')

export default function GenehmigungenCard() {
  const router = useRouter()
  const [liste, setListe] = useState<Eintrag[]>([])
  useEffect(() => {
    fetch('/api/genehmigungen?faellig=1', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j.success) setListe(j.genehmigungen || []) }).catch(() => {})
  }, [])
  if (liste.length === 0) return null
  return (
    <section className="mb-6 rounded-xl border border-[#f0d9a8] bg-[#fff8e6] p-4" data-testid="genehmigungen-karte">
      <h2 className="mb-2 font-semibold">Genehmigungen laufen ab</h2>
      <ul className="space-y-1.5">
        {liste.map((g) => (
          <li key={g.id}>
            <button type="button" disabled={!g.customer_id} onClick={() => g.customer_id && router.push(`/kunden/${g.customer_id}?baustelle=${g.project_id}&tab=genehmigungen`)}
              className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left text-sm shadow-sm hover:bg-[#fdfaf6]">
              <span><strong>{g.baustelle}</strong> · {artLabel(g.art)}{g.behoerde ? ` (${g.behoerde})` : ''}</span>
              <span className={g.status === 'abgelaufen' ? 'font-semibold text-[#a02626]' : 'font-semibold text-[#8a5a12]'}>bis {de(g.gueltig_bis)} · {restText(g.tage)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
