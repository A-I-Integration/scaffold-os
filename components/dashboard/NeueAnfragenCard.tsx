'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AMPEL_TEXT, anfrageAmpel, seitText, stundenSeit, type AnfrageAmpel } from '@/lib/anfrage-ampel'

// ============================================================
// SCAFFOLD OS – Dashboard: neue Anfragen aus dem Kundenportal, die noch niemand geöffnet hat.
// Jede Zeile trägt eine Ampel nach der Wartezeit. Blendet sich aus, wenn nichts Neues da ist oder keine Berechtigung besteht.
// ============================================================

interface Eintrag { id: string; nummer: string | null; absender_name: string; absender_firma: string | null; baustelle_name: string | null; baustelle_adresse: string | null; eingereicht_am: string | null; created_at: string }
const PUNKT: Record<AnfrageAmpel, string> = { gruen: 'bg-emerald-500', gelb: 'bg-amber-400', rot: 'bg-red-600' }

export default function NeueAnfragenCard() {
  const router = useRouter()
  const [liste, setListe] = useState<Eintrag[]>([])
  const [jetzt, setJetzt] = useState(0)
  useEffect(() => {
    fetch('/api/anfragen?status=neu', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (j?.success && Array.isArray(j.anfragen)) { setListe(j.anfragen); setJetzt(Date.now()) } })
      .catch(() => { /* Karte bleibt ausgeblendet */ })
  }, [])
  if (liste.length === 0) return null
  const zeilen = [...liste].sort((a, b) => Date.parse(a.eingereicht_am || a.created_at) - Date.parse(b.eingereicht_am || b.created_at))
  return (
    <section className="mb-6 rounded-xl border border-[#e7d9c4] bg-[#fdf6ea] p-4" data-testid="neue-anfragen-karte">
      <h2 className="mb-2 font-semibold">Neue Anfragen aus dem Portal ({liste.length})</h2>
      <ul className="space-y-1.5">
        {zeilen.map((a) => {
          const h = stundenSeit(a.eingereicht_am || a.created_at, jetzt)
          const ampel = anfrageAmpel(h)
          return (
            <li key={a.id}>
              <button type="button" onClick={() => router.push(`/externe-anfragen?id=${a.id}`)} data-testid={`neue-anfrage-${ampel}`} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left text-sm hover:bg-black/5">
                <span className="flex items-center gap-2">
                  <span className={`inline-block h-3 w-3 shrink-0 rounded-full ${PUNKT[ampel]}`} title={AMPEL_TEXT[ampel]} aria-label={AMPEL_TEXT[ampel]} />
                  <span><strong>{a.nummer || '–'}</strong> · {a.absender_firma || a.absender_name}{a.baustelle_name || a.baustelle_adresse ? ` · ${a.baustelle_name || a.baustelle_adresse}` : ''}</span>
                </span>
                <span className="text-[#86868b]">{AMPEL_TEXT[ampel]} · {seitText(h)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
