'use client'

import { useMemo, useRef, useState } from 'react'
import { gruppiere, leseLvAusSeiten, zuAngebotsZeilen, type LvEintrag, type LvGruppe, type LvLesung, type UebernommeneZeile } from '@/lib/lv-pdf-einlesen'

// ============================================================
// SCAFFOLD OS – Freies Angebot: Leistungsverzeichnis aus einer PDF (Text oder Scan) einlesen.
// Die Datei wird im Browser gelesen und verlässt das Gerät nicht. Vor dem Übernehmen wählt das Büro Titel und Positionen aus.
// Übernommen werden Ordnungszahl, Kurztext (auf Wunsch Langtext), Menge und Einheit; der Einzelpreis bleibt leer.
// ============================================================

const knopf = 'rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50'
const mengeText = (e: LvEintrag) => (e.menge === null ? '–' : `${e.menge.toLocaleString('de-DE', { maximumFractionDigits: 3 })} ${e.einheit}`)

export default function LvEinlesenDialog({ onUebernehmen, onSchliessen }: { onUebernehmen: (zeilen: UebernommeneZeile[]) => void; onSchliessen: () => void }) {
  const [arbeit, setArbeit] = useState('')
  const [fehler, setFehler] = useState('')
  const [lesung, setLesung] = useState<LvLesung | null>(null)
  const [meta, setMeta] = useState<{ ocr: boolean; gekuerzt: boolean; name: string } | null>(null)
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set())
  const [mitLangtext, setMitLangtext] = useState(false)
  const [mitOz, setMitOz] = useState(true)
  const eingabe = useRef<HTMLInputElement>(null)

  const gruppen: LvGruppe[] = useMemo(() => (lesung ? gruppiere(lesung.eintraege) : []), [lesung])

  const lies = async (datei: File | undefined) => {
    if (!datei) return
    setFehler(''); setLesung(null); setArbeit('PDF wird gelesen …')
    try {
      const { leseLvDatei } = await import('@/lib/lv-datei-lesen')
      const t = await leseLvDatei(datei, setArbeit)
      const l = leseLvAusSeiten(t.seiten)
      setLesung(l); setMeta({ ocr: t.ocr, gekuerzt: t.gekuerzt, name: datei.name })
      // Vorauswahl: Gruppen, deren Titel „Gerüst“ enthält; gibt es keine, ist alles angekreuzt
      const alle = gruppiere(l.eintraege)
      const geruest = alle.filter((g) => g.titel && /gerüst|geruest/i.test(g.titel.kurztext))
      const vor = (geruest.length ? geruest : alle).flatMap((g) => g.positionen.map((p) => p.oz))
      setGewaehlt(new Set(vor))
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Die Datei konnte nicht gelesen werden.')
    } finally { setArbeit('') }
  }

  const umschalten = (oz: string) => setGewaehlt((s) => { const n = new Set(s); if (n.has(oz)) n.delete(oz); else n.add(oz); return n })
  const gruppeUmschalten = (g: LvGruppe) => setGewaehlt((s) => {
    const n = new Set(s)
    const alleDrin = g.positionen.every((p) => n.has(p.oz))
    g.positionen.forEach((p) => (alleDrin ? n.delete(p.oz) : n.add(p.oz)))
    return n
  })

  const uebernehmen = () => {
    const zeilen = zuAngebotsZeilen(gruppen, (e) => gewaehlt.has(e.oz), { mitLangtext, mitOz })
    if (!zeilen.length) { setFehler('Bitte mindestens eine Position auswählen.'); return }
    onUebernehmen(zeilen)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Leistungsverzeichnis einlesen" data-testid="lv-einlesen">
      <div className="mt-8 w-full max-w-3xl rounded-lg bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold">Leistungsverzeichnis aus PDF einlesen</h2>
          <button type="button" className={knopf} onClick={onSchliessen}>Schließen</button>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Die PDF kann Text enthalten oder ein Scan sein. Sie wird nur in deinem Browser gelesen. Übernommen werden Ordnungszahl, Kurztext, Menge und Einheit. Die Einzelpreise bleiben leer und trägst du danach ein. Bitte prüfe Mengen und Einheiten, besonders bei Scans.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input ref={eingabe} type="file" accept="application/pdf,.pdf" className="text-sm file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-orange-500 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-orange-600 disabled:file:opacity-50" onChange={(e) => void lies(e.target.files?.[0])} data-testid="lv-datei" disabled={!!arbeit} />
          {arbeit && <span className="text-sm text-slate-600" role="status">{arbeit}</span>}
        </div>
        {fehler && <p className="mt-2 text-sm text-red-700" role="alert">{fehler}</p>}

        {lesung && meta && (
          <div className="mt-4">
            <p className="text-xs text-slate-600">
              {meta.name}: {lesung.eintraege.filter((e) => e.art === 'position').length} Positionen gelesen{meta.ocr ? ' (Scan, per Texterkennung)' : ''}.
              {meta.gekuerzt ? ' Es wurden nur die ersten 40 Seiten gelesen.' : ''}
            </p>
            {lesung.hinweise.map((h) => <p key={h} className="mt-1 text-xs font-medium text-amber-800">{h}</p>)}

            <div className="mt-3 max-h-[50vh] overflow-y-auto rounded border border-slate-200">
              {gruppen.map((g, gi) => (
                <div key={`${g.titel?.oz ?? 'ohne'}-${gi}`} className="border-b border-slate-200 last:border-b-0">
                  <label className="flex items-center gap-2 bg-slate-100 px-3 py-2 text-sm font-semibold">
                    <input type="checkbox" checked={g.positionen.every((p) => gewaehlt.has(p.oz))} onChange={() => gruppeUmschalten(g)} />
                    {g.titel ? `${g.titel.oz} ${g.titel.kurztext}` : 'Positionen ohne Titel'}
                  </label>
                  {g.positionen.map((p) => (
                    <label key={p.oz} className="flex items-start gap-2 px-3 py-1.5 text-sm hover:bg-slate-50" data-testid="lv-position">
                      <input type="checkbox" className="mt-1" checked={gewaehlt.has(p.oz)} onChange={() => umschalten(p.oz)} />
                      <span className="w-24 shrink-0 text-xs text-slate-500">{p.oz}</span>
                      <span className="min-w-0 flex-1">{p.kurztext || '(ohne Kurztext)'}</span>
                      <span className={`shrink-0 text-xs ${p.unsicher ? 'font-semibold text-amber-800' : 'text-slate-700'}`}>{p.unsicher ? 'Menge prüfen' : mengeText(p)}</span>
                    </label>
                  ))}
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={mitOz} onChange={(e) => setMitOz(e.target.checked)} />Ordnungszahl vor den Text setzen</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={mitLangtext} onChange={(e) => setMitLangtext(e.target.checked)} />Langtext des Ausschreibers mit übernehmen</label>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="button" className="rounded-md bg-[#e8590c] px-3 py-2 text-sm text-white disabled:opacity-50" onClick={uebernehmen} disabled={gewaehlt.size === 0} data-testid="lv-uebernehmen">{gewaehlt.size} {gewaehlt.size === 1 ? 'Position' : 'Positionen'} ins Angebot übernehmen</button>
              <span className="text-xs text-slate-600">Sie werden unten an die Positionen angehängt. Bestehende Positionen bleiben unverändert.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
