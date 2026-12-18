'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

// ============================================================
// SCAFFOLD OS – Dashboard: neue Antworten auf Mails, die aus einer Anfrage gesendet wurden (z. B. Genehmigung angefragt).
// Beim Laden werden Antworten im verbundenen Postfach bei der Anfrage abgelegt. Blendet sich aus, wenn nichts Neues da ist.
// ============================================================

interface Eintrag { projektId: string; name: string | null; adresse: string | null; neu: number; zuletzt: string; von: string; betreff: string }
const zeit = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) }

export default function AnfrageAntwortCard() {
  const router = useRouter()
  const [liste, setListe] = useState<Eintrag[]>([])
  useEffect(() => {
    fetch('/api/anfragen/antworten', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j?.success) setListe(j.liste || []) }).catch(() => {})
  }, [])
  if (liste.length === 0) return null
  return (
    <section className="mb-6 rounded-xl border border-[#c9d9ea] bg-[#eef4fb] p-4" data-testid="antwort-karte">
      <h2 className="mb-2 font-semibold">Neue Antworten zu Anfragen</h2>
      <ul className="space-y-1.5">
        {liste.map((a) => (
          <li key={a.projektId}>
            <button type="button" onClick={() => router.push(`/anfragen-angebote/${a.projektId}`)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left text-sm shadow-sm hover:bg-[#f7fafd]" data-testid="antwort-eintrag">
              <span><strong>{a.name || '–'}</strong>{a.adresse ? ` · ${a.adresse}` : ''}{a.von ? ` · von ${a.von}` : ''}</span>
              <span className="font-semibold text-[#1d4e89]">{a.neu === 1 ? '1 neue Antwort' : `${a.neu} neue Antworten`}{a.zuletzt ? ` · ${zeit(a.zuletzt)}` : ''}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
