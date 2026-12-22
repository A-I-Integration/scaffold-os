'use client'

import { useRef, useState } from 'react'
import { leseAngebotAusSeiten, type AngebotLesung, type GeleseneZeile } from '@/lib/angebot-pdf-einlesen'

// ============================================================
// SCAFFOLD OS – Freies Angebot: eigenes oder altes Angebot (PDF mit Preisen) einlesen.
// Die Datei wird im Browser gelesen und verlässt das Gerät nicht. Übernommen werden Positionen mit Menge, Einheit und Preis,
// Eventualpositionen („nur EP“), freie Hinweise und auf Wunsch Einleitung und Schlusstext. Danach lässt sich alles bearbeiten.
// ============================================================

const knopf = 'rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50'

export default function AngebotEinlesenDialog({ onUebernehmen, onSchliessen }: { onUebernehmen: (zeilen: GeleseneZeile[], texte: { einleitung?: string; schlusstext?: string }) => void; onSchliessen: () => void }) {
  const [arbeit, setArbeit] = useState('')
  const [fehler, setFehler] = useState('')
  const [lesung, setLesung] = useState<AngebotLesung | null>(null)
  const [name, setName] = useState('')
  const [gewaehlt, setGewaehlt] = useState<Set<number>>(new Set())
  const [mitEinleitung, setMitEinleitung] = useState(true)
  const [mitSchluss, setMitSchluss] = useState(true)
  const eingabe = useRef<HTMLInputElement>(null)

  const lies = async (datei: File | undefined) => {
    if (!datei) return
    setFehler(''); setLesung(null); setArbeit('PDF wird gelesen …')
    try {
      const { leseLvDatei } = await import('@/lib/lv-datei-lesen')
      const t = await leseLvDatei(datei, setArbeit)
      if (t.ocr) throw new Error('Diese PDF ist ein Scan ohne Textebene. Preise lassen sich so nicht sicher lesen. Bitte die PDF aus dem Programm verwenden, in dem das Angebot erstellt wurde.')
      const l = leseAngebotAusSeiten(t.seiten)
      if (!l.zeilen.length) throw new Error(l.hinweise[0] || 'Es wurden keine Positionen gefunden.')
      setLesung(l); setName(datei.name); setGewaehlt(new Set(l.zeilen.map((_, i) => i)))
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Die Datei konnte nicht gelesen werden.') } finally { setArbeit('') }
  }
  const umschalten = (i: number) => setGewaehlt((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n })
  const uebernehmen = () => {
    if (!lesung) return
    const zeilen = lesung.zeilen.filter((_, i) => gewaehlt.has(i))
    if (!zeilen.length) { setFehler('Bitte mindestens eine Position auswählen.'); return }
    onUebernehmen(zeilen, { ...(mitEinleitung && lesung.einleitung ? { einleitung: lesung.einleitung } : {}), ...(mitSchluss && lesung.schlusstext ? { schlusstext: lesung.schlusstext } : {}) })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Angebot aus PDF einlesen" data-testid="angebot-einlesen">
      <div className="mt-8 w-full max-w-3xl rounded-lg bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold">Eigenes Angebot aus PDF einlesen (mit Preisen)</h2>
          <button type="button" className={knopf} onClick={onSchliessen}>Schließen</button>
        </div>
        <p className="mt-1 text-xs text-slate-600">Für ein Angebot, das schon als PDF vorliegt (zum Beispiel aus einem anderen Programm). Die PDF wird nur in deinem Browser gelesen. Positionen, Mengen, Einheiten, Preise und Texte werden übernommen und lassen sich danach alle ändern. Bestehende Positionen bleiben unverändert, die neuen kommen darunter.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input ref={eingabe} type="file" accept="application/pdf,.pdf" className="text-sm file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-orange-500 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white" onChange={(e) => void lies(e.target.files?.[0])} data-testid="angebot-einlesen-datei" />
          {arbeit && <span className="text-sm text-slate-600" role="status">{arbeit}</span>}
        </div>
        {fehler && <p className="mt-2 text-sm text-red-700" role="alert">{fehler}</p>}
        {lesung && (
          <div className="mt-4">
            <p className="text-xs text-slate-600">{name}: {lesung.zeilen.filter((z) => !z.hinweis).length} Positionen gelesen{lesung.nettoPdf !== null ? `, Nettosumme laut PDF ${lesung.nettoPdf.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €` : ''}.</p>
            {lesung.hinweise.map((h) => <p key={h} className="mt-1 text-xs font-medium text-amber-800">{h}</p>)}
            <div className="mt-3 max-h-[45vh] overflow-y-auto rounded border border-slate-200">
              {lesung.zeilen.map((z, i) => (
                <label key={i} className="flex items-start gap-2 border-b border-slate-100 px-3 py-1.5 text-sm last:border-b-0 hover:bg-slate-50" data-testid="angebot-einlesen-zeile">
                  <input type="checkbox" className="mt-1" checked={gewaehlt.has(i)} onChange={() => umschalten(i)} />
                  <span className="min-w-0 flex-1 whitespace-pre-line">{z.hinweis ? 'Hinweistext: ' : z.eventual ? 'Eventuell: ' : ''}{z.text.split('\n').slice(0, z.hinweis ? 2 : 1).join('\n')}{z.hinweis || z.text.includes('\n') ? ' …' : ''}</span>
                  {!z.hinweis && <span className="shrink-0 text-xs text-slate-700">{z.menge} {z.einheit} × {z.ep} €{z.eventual ? ' (nur EP)' : ''}</span>}
                </label>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
              {lesung.einleitung && <label className="flex items-center gap-2"><input type="checkbox" checked={mitEinleitung} onChange={(e) => setMitEinleitung(e.target.checked)} />Einleitungstext übernehmen (ersetzt den bisherigen)</label>}
              {lesung.schlusstext && <label className="flex items-center gap-2"><input type="checkbox" checked={mitSchluss} onChange={(e) => setMitSchluss(e.target.checked)} />Schlusstext übernehmen (ersetzt den bisherigen)</label>}
            </div>
            <div className="mt-4"><button type="button" className="rounded-md bg-[#e8590c] px-3 py-2 text-sm text-white disabled:opacity-50" onClick={uebernehmen} disabled={gewaehlt.size === 0} data-testid="angebot-einlesen-uebernehmen">{gewaehlt.size} Zeilen übernehmen</button></div>
          </div>
        )}
      </div>
    </div>
  )
}
