'use client'

import GeschenkKarte from '@/components/GeschenkKarte'
import { istGutscheinKategorie } from '@/lib/personal-dokumente'
import MeineErstellteDokumente from '@/components/MeineErstellteDokumente'
import MeinPersonalfragebogen from '@/components/MeinPersonalfragebogen'
import { useEffect, useState } from 'react'

// ============================================================
// SCAFFOLD OS – Meine Dokumente: Bescheinigungen, die das Büro für den Mitarbeiter hinterlegt hat
// (z. B. Badge Social Luxemburg). Ansehen auf dem Handy und herunterladen, damit sie bei Kontrollen dabei sind.
// ============================================================

interface Dok { id: string; kategorie: string; bezeichnung: string; ausgestellt_am: string | null; gueltig_bis: string | null; file_name: string; gruss?: string | null; gutschein_code?: string | null }
const datumDe = (iso: string | null) => (iso ? iso.split('-').reverse().join('.') : null)
const istBild = (n: string) => /\.(jpe?g|png)$/i.test(n)

export default function MeineDokumenteInhalt() {
  const [dok, setDok] = useState<Dok[] | null>(null)
  const [verknuepft, setVerknuepft] = useState(true)
  const [fehler, setFehler] = useState('')
  const [bilder, setBilder] = useState<Record<string, string>>({})
  const geschenke = (dok || []).filter((d) => istGutscheinKategorie(d.kategorie))
  const papiere = (dok || []).filter((d) => !istGutscheinKategorie(d.kategorie))

  useEffect(() => {
    let ok = true
    fetch('/api/meine-dokumente', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!ok) return
      if (j.success) { setDok(j.dokumente || []); setVerknuepft(j.verknuepft !== false) } else setFehler(j.error || 'Die Dokumente konnten nicht geladen werden.')
    }).catch(() => ok && setFehler('Die Dokumente konnten nicht geladen werden.'))
    return () => { ok = false }
  }, [])
  useEffect(() => {
    let ok = true
    for (const d of (dok || []).filter((x) => x.file_name && istBild(x.file_name))) {
      fetch(`/api/meine-dokumente/signed-url?id=${d.id}`).then((r) => r.json()).then((j) => { if (ok && j?.success) setBilder((b) => ({ ...b, [d.id]: j.url })) }).catch(() => undefined)
    }
    return () => { ok = false }
  }, [dok])

  async function oeffne(id: string, laden: boolean) {
    setFehler('')
    const fenster = laden ? null : window.open('', '_blank')
    try {
      const r = await fetch(`/api/meine-dokumente/signed-url?id=${id}${laden ? '&download=1' : ''}`)
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Datei konnte nicht geöffnet werden.')
      if (fenster) fenster.location.replace(j.url); else window.location.assign(j.url)
    } catch (e) { fenster?.close(); setFehler((e as Error).message) }
  }

  return (
    <div className="space-y-5" data-testid="meine-dokumente-inhalt">
        <MeinPersonalfragebogen />
        <MeineErstellteDokumente />
        {fehler && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{fehler}</p>}
        {geschenke.length > 0 && <ul className="space-y-4" data-testid="md-geschenke">{geschenke.map((g) => <GeschenkKarte key={g.id} g={g} oeffne={oeffne} />)}</ul>}
        {dok === null ? <p className="text-sm text-[#86868b]">Lade …</p>
          : !verknuepft ? <p className="rounded-2xl border border-dashed border-black/15 bg-white p-6 text-sm text-[#6e6e73]" data-testid="md-nicht-verknuepft">Dein Zugang ist noch keinem Mitarbeiter zugeordnet. Bitte im Büro melden.</p>
          : papiere.length === 0 ? (geschenke.length > 0 ? null : <p className="rounded-2xl border border-dashed border-black/15 bg-white p-6 text-sm text-[#6e6e73]" data-testid="md-leer">Für dich sind noch keine Dokumente hinterlegt.</p>)
          : <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4" data-testid="md-liste">
              {papiere.map((d) => (
                <li key={d.id} className="rounded-2xl border border-black/10 bg-white overflow-hidden flex flex-col" data-testid="md-karte">
                  <div className="h-44 bg-[#f5f5f7] flex items-center justify-center">
                    {istBild(d.file_name) && bilder[d.id]
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <button type="button" className="h-full w-full" onClick={() => oeffne(d.id, false)}><img src={bilder[d.id]} alt={d.bezeichnung} className="h-full w-full object-contain" /></button>
                      : <button type="button" onClick={() => oeffne(d.id, false)} className="text-center text-sm text-[#424245]"><span className="block text-4xl">📄</span>{istBild(d.file_name) ? 'Vorschau lädt …' : 'PDF öffnen'}</button>}
                  </div>
                  <div className="p-4 flex-1">
                    <p className="font-semibold text-[#1d1d1f]">{d.bezeichnung}</p>
                    <p className="text-xs text-[#6e6e73]">{[d.ausgestellt_am && `ausgestellt ${datumDe(d.ausgestellt_am)}`, d.gueltig_bis && `gültig bis ${datumDe(d.gueltig_bis)}`].filter(Boolean).join(' · ') || 'unbefristet'}</p>
                  </div>
                  <div className="px-4 pb-3 flex gap-4 text-sm font-medium">
                    <button type="button" onClick={() => oeffne(d.id, false)} className="text-[#e8590c] underline">Ansehen</button>
                    <button type="button" onClick={() => oeffne(d.id, true)} className="text-[#e8590c] underline">Herunterladen</button>
                  </div>
                </li>
              ))}
            </ul>}
    </div>
  )
}
