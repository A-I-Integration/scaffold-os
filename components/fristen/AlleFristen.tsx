'use client'

import { useEffect, useMemo, useState } from 'react'
import { baueAlleFristen, type AlleFristenEintrag, type FristGruppe, type QuelleFirmenDok, type QuelleFrist, type QuelleMaDok, type QuelleObjekt, type QuelleStammFrist } from '@/lib/alle-fristen'
import { FRIST_ART_LABEL, fristText } from '@/lib/fahrzeug-fristen'

// ============================================================
// SCAFFOLD OS – Reiter „Alle Fristen“ (Prüfungen & Fristen): alles, woran man denken muss, in einer Liste.
// Prüfungen kommen von der Seite selbst; Mitarbeiter-Papiere und Firmendokumente werden hier nachgeladen.
// ============================================================

const datumDe = (iso: string) => { const [j, m, t] = iso.split('-'); return `${t}.${m}.${j}` }
const GRUPPEN: { key: FristGruppe; titel: string; farbe: string }[] = [
  { key: 'ueberfaellig', titel: 'Überfällig', farbe: 'bg-red-100 text-red-800' },
  { key: 'monat', titel: 'In den nächsten 30 Tagen', farbe: 'bg-amber-100 text-amber-800' },
  { key: 'spaeter', titel: 'Später', farbe: 'bg-slate-100 text-slate-700' },
]

export default function AlleFristen({ objekte, fristen, heute }: { objekte: QuelleObjekt[]; fristen: QuelleFrist[]; heute: string }) {
  const [maDok, setMaDok] = useState<QuelleMaDok[]>([])
  const [stamm, setStamm] = useState<QuelleStammFrist[]>([])
  const [firma, setFirma] = useState<QuelleFirmenDok[]>([])
  const [fehlt, setFehlt] = useState<string[]>([])
  const [bereich, setBereich] = useState('alle')

  useEffect(() => {
    let ok = true
    const holen = async <T,>(pfad: string, name: string): Promise<T | null> => {
      try { const r = await fetch(pfad, { cache: 'no-store' }); const j = await r.json().catch(() => null); if (r.ok && j?.success) return j as T } catch { /* unten gemeldet */ }
      if (ok) setFehlt((l) => [...l, name])
      return null
    }
    void (async () => {
      const [m, s, f] = await Promise.all([holen<{ dokumente?: QuelleMaDok[] }>('/api/mitarbeiter-dokumente', 'Mitarbeiter-Papiere'), fetch('/api/mitarbeiter-stamm?faellig=1', { cache: 'no-store' }).then((r) => (r.ok ? (r.json() as Promise<{ success?: boolean; fristen?: QuelleStammFrist[] }>) : null)).catch(() => null), holen<{ dokumente?: QuelleFirmenDok[] }>('/api/firmen-dokumente', 'Firmendokumente')])
      if (!ok) return
      if (m) setMaDok(m.dokumente || [])
      if (s?.success) setStamm(s.fristen || []) // nur Chef: für die Disposition bleibt das leer
      if (f) setFirma(f.dokumente || [])
    })()
    return () => { ok = false }
  }, [])

  const alle = useMemo(() => baueAlleFristen({ objekte, fristen, fristArtLabel: FRIST_ART_LABEL, maDokumente: maDok, stammFristen: stamm, firmenDokumente: firma }, heute), [objekte, fristen, maDok, stamm, firma, heute])
  const bereiche = useMemo(() => Array.from(new Set(alle.map((e) => e.bereich))), [alle])
  const sicht: AlleFristenEintrag[] = bereich === 'alle' ? alle : alle.filter((e) => e.bereich === bereich)

  return (
    <section data-testid="alle-fristen" className="space-y-4">
      <p className="text-sm text-[#6e6e73]">Alles, woran man denken muss: Prüfungen von Fahrzeugen, Geräten und Material, Papiere der Mitarbeiter (Ausweis, Führerschein, Lehrgänge, Untersuchungen) und Firmendokumente, nach Datum sortiert. Zum Bearbeiten den jeweiligen Bereich öffnen.</p>
      {fehlt.length > 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">Nicht geladen: {fehlt.join(', ')}.</p>}
      <div className="flex flex-wrap gap-1.5">
        {['alle', ...bereiche].map((b) => (
          <button key={b} type="button" onClick={() => setBereich(b)} className={`px-3 py-1 rounded-full text-xs font-semibold border ${b === bereich ? 'bg-[#1d1d1f] text-white border-[#1d1d1f]' : 'bg-white text-[#1d1d1f] border-black/10'}`}>{b === 'alle' ? 'Alle Bereiche' : b}</button>
        ))}
      </div>
      {sicht.length === 0 ? <div className="rounded-2xl border border-dashed border-black/15 bg-white p-8 text-center text-sm text-[#6e6e73]">Keine Fristen eingetragen.</div> : GRUPPEN.map((g) => {
        const zeilen = sicht.filter((e) => e.gruppe === g.key)
        if (!zeilen.length) return null
        return (
          <div key={g.key} className="rounded-2xl border border-black/10 bg-white overflow-hidden" data-testid={`alle-fristen-${g.key}`}>
            <div className="px-4 py-2 border-b border-black/5 flex items-center gap-2"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${g.farbe}`}>{g.titel}</span><span className="text-xs text-[#86868b]">{zeilen.length}</span></div>
            <ul className="divide-y divide-black/5">
              {zeilen.map((e) => (
                <li key={e.schluessel} className="px-4 py-2 flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-sm">
                  <span className="font-semibold text-[#1d1d1f] min-w-[10rem]">{e.was}</span>
                  <span className="text-[#6e6e73] flex-1 min-w-[8rem]">{e.wer} · <span className="text-xs">{e.bereich}</span></span>
                  <span className="tabular-nums">{datumDe(e.faellig)}</span>
                  <span className="text-xs text-[#86868b] w-40 text-right">{fristText(e.faellig, heute)}</span>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}
