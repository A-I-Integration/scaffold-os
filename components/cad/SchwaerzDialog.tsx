'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { schwaerzVorschau, schwaerzAusgeben, type SchwaerzVorschau, type SchwaerzSeite } from '@/lib/cad/plan-schwaerzen-render'
import type { SchwaerzRechteck } from '@/lib/cad/plan-schwaerzen'

// Vor jedem Upload eines Plans: Personendaten schwärzen, Vorschau prüfen, bestätigen. Erst dann geht eine Bildfassung ohne diese Stellen weiter.

interface Props { datei: File; onFertig: (dateien: File[] | null) => void }

export function SchwaerzDialog({ datei, onFertig }: Props) {
  const [vorschau, setVorschau] = useState<SchwaerzVorschau | null>(null)
  const [seiten, setSeiten] = useState<SchwaerzSeite[]>([])
  const [aktiv, setAktiv] = useState(0)
  const [fehler, setFehler] = useState<string | null>(null)
  const [geprueft, setGeprueft] = useState(false)
  const [arbeitet, setArbeitet] = useState(false)
  const [zieht, setZieht] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const flaeche = useRef<HTMLDivElement>(null)
  const vorschauRef = useRef<SchwaerzVorschau | null>(null)

  useEffect(() => {
    let abgebrochen = false
    schwaerzVorschau(datei).then((v) => {
      if (abgebrochen) { v.freigeben(); return }
      vorschauRef.current = v
      setVorschau(v); setSeiten(v.seiten)
    }).catch((e) => { if (!abgebrochen) setFehler((e as Error)?.message || 'Der Plan konnte nicht gelesen werden.') })
    return () => { abgebrochen = true; vorschauRef.current?.freigeben() }
  }, [datei])

  // Esc schließt den Dialog (nichts wird hochgeladen)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onFertig(null) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onFertig])

  const seite = seiten[aktiv]
  const setBereiche = useCallback((f: (alt: SchwaerzRechteck[]) => SchwaerzRechteck[]) => {
    setSeiten((alt) => alt.map((s, i) => (i === aktiv ? { ...s, bereiche: f(s.bereiche) } : s)))
    setGeprueft(false)
  }, [aktiv])

  const punkt = (e: React.PointerEvent) => {
    const r = flaeche.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * seite.breitePt, y: ((e.clientY - r.top) / r.height) * seite.hoehePt }
  }
  const ziehStart = (e: React.PointerEvent) => { if (!seite) return; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); const p = punkt(e); setZieht({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }) }
  const ziehBewegt = (e: React.PointerEvent) => { if (!zieht) return; const p = punkt(e); setZieht({ ...zieht, x1: p.x, y1: p.y }) }
  const ziehEnde = () => {
    if (!zieht || !seite) return
    const x = Math.min(zieht.x0, zieht.x1), y = Math.min(zieht.y0, zieht.y1), w = Math.abs(zieht.x1 - zieht.x0), h = Math.abs(zieht.y1 - zieht.y0)
    setZieht(null)
    if (w < 6 || h < 6) return
    setBereiche((alt) => [...alt, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), grund: 'Von Hand gezogen' }])
  }

  const hochladen = async () => {
    setArbeitet(true)
    try { onFertig(await schwaerzAusgeben(seiten)) }
    catch (e) { setFehler((e as Error)?.message || 'Das geschwärzte Bild konnte nicht erzeugt werden.'); setArbeitet(false) }
  }

  const gesamt = seiten.reduce((a, s) => a + s.bereiche.length, 0)
  const hinweis: ReactNode = !vorschau ? null
    : vorschau.automatischGelesen
      ? <>Gefunden: Plankopf-Felder (Bauherr, Grundeigentümer, Planverfasser), Nachbarntabelle, Planverfassererklärung und Namen daraus. Das ist ein Vorschlag – bitte das ganze Blatt prüfen.</>
      : <b>Dieses Bild hat keine lesbare Textebene: Es wurde nichts automatisch erkannt. Bitte Namen, Adressen und Unterschriften selbst mit der Maus schwärzen.</b>

  return (
    <div className='fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-3' role='dialog' aria-label='Personendaten schwärzen'>
      <div className='bg-white rounded-2xl shadow-xl w-full max-w-5xl max-h-[94vh] overflow-auto p-4 space-y-3' data-testid='schwaerz-dialog'>
        <div className='sticky top-0 z-10 -mx-4 -mt-4 px-4 py-3 bg-white border-b flex items-center justify-between gap-2'>
          <h2 className='text-base font-semibold text-[#1d1d1f]'>🔒 Personendaten schwärzen, bevor der Plan hochgeladen wird</h2>
          <button type='button' className='text-sm px-3 py-1.5 rounded-lg border text-[#1d1d1f]' onClick={() => onFertig(null)} data-testid='schwaerz-schliessen'>Schließen ✕ (Esc)</button>
        </div>
        <p className='text-xs text-[#424245]'>Hochgeladen und an die KI gegeben wird nur diese geschwärzte Bildfassung. Das Original bleibt auf deinem Rechner. Mit der Maus ein Rechteck aufziehen, um weitere Stellen zu schwärzen.</p>
        {hinweis && <p className='text-xs text-[#424245]' data-testid='schwaerz-hinweis'>{hinweis}</p>}
        {fehler && <p className='text-sm text-red-700' role='alert'>{fehler}</p>}
        {!vorschau && !fehler && <p className='text-sm text-[#86868b]'>Plan wird gelesen …</p>}

        {vorschau && seite && (
          <>
            {seiten.length > 1 && (
              <div className='flex gap-1 flex-wrap'>
                {seiten.map((s, i) => <button key={s.nr} type='button' onClick={() => setAktiv(i)} className={`text-xs px-2 py-1 rounded border ${i === aktiv ? 'bg-[#1d1d1f] text-white' : 'bg-white'}`}>Seite {s.nr} ({s.bereiche.length})</button>)}
              </div>
            )}
            {vorschau.ueberzaehligeSeiten > 0 && <p className='text-xs text-amber-800'>Es werden nur die ersten {seiten.length} Seiten übernommen; {vorschau.ueberzaehligeSeiten} weitere bleiben draußen.</p>}
            <div
              ref={flaeche} className='relative mx-auto select-none touch-none cursor-crosshair border rounded-lg overflow-hidden bg-[#f5f5f7]'
              style={{ aspectRatio: `${seite.breitePt} / ${seite.hoehePt}`, width: `min(100%, ${(58 * seite.breitePt / seite.hoehePt).toFixed(1)}vh)` }}
              onPointerDown={ziehStart} onPointerMove={ziehBewegt} onPointerUp={ziehEnde} data-testid='schwaerz-flaeche'
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={seite.url} alt='Plan-Vorschau' className='absolute inset-0 w-full h-full pointer-events-none' draggable={false} />
              {seite.bereiche.map((r, i) => (
                <div key={i} data-testid='schwaerz-rechteck' className='absolute bg-black pointer-events-none' style={{ left: `${(r.x / seite.breitePt) * 100}%`, top: `${(r.y / seite.hoehePt) * 100}%`, width: `${(r.w / seite.breitePt) * 100}%`, height: `${(r.h / seite.hoehePt) * 100}%` }} />
              ))}
              {zieht && <div className='absolute border-2 border-dashed border-red-600 bg-black/40 pointer-events-none' style={{ left: `${(Math.min(zieht.x0, zieht.x1) / seite.breitePt) * 100}%`, top: `${(Math.min(zieht.y0, zieht.y1) / seite.hoehePt) * 100}%`, width: `${(Math.abs(zieht.x1 - zieht.x0) / seite.breitePt) * 100}%`, height: `${(Math.abs(zieht.y1 - zieht.y0) / seite.hoehePt) * 100}%` }} />}
            </div>

            <ul className='text-xs space-y-1' data-testid='schwaerz-liste'>
              {seite.bereiche.map((r, i) => (
                <li key={i} className='flex items-center gap-2'>
                  <span className='inline-block w-3 h-3 bg-black rounded-sm' />
                  <span className='flex-1'>{r.grund}</span>
                  <button type='button' className='underline text-[#424245]' onClick={() => setBereiche((alt) => alt.filter((_, j) => j !== i))}>nicht schwärzen</button>
                </li>
              ))}
              {!seite.bereiche.length && <li className='text-[#86868b]'>Noch nichts geschwärzt auf dieser Seite.</li>}
            </ul>

            <label className='flex items-start gap-2 text-sm font-medium rounded-xl p-3 cursor-pointer' style={{ border: '2px solid #e8590c', background: geprueft ? '#e8590c' : 'rgba(232,89,12,0.12)', color: geprueft ? '#ffffff' : '#e8590c' }}>
              <input type='checkbox' className='mt-1' style={{ accentColor: '#ffffff' }} checked={geprueft} onChange={(e) => setGeprueft(e.target.checked)} data-testid='schwaerz-bestaetigung' />
              <span>Ich habe alles geprüft: Es sind keine Namen, Anschriften und Unterschriften von Bauherr, Eigentümern, Nachbarn oder Planverfasser mehr zu sehen.</span>
            </label>
            <div className='sticky bottom-0 z-10 -mx-4 -mb-4 px-4 py-3 bg-white border-t flex gap-2 justify-end'>
              <button type='button' className='text-sm px-3 py-2 rounded-lg border text-[#1d1d1f]' onClick={() => onFertig(null)}>Abbrechen</button>
              <button type='button' disabled={!geprueft || arbeitet} className='text-sm font-semibold px-4 py-2 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed' style={{ background: '#e8590c', color: '#ffffff' }} onClick={hochladen} data-testid='schwaerz-hochladen'>
                {arbeitet ? 'Wird erzeugt …' : `Geschwärzt hochladen (${gesamt} Bereiche)`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/** Hook: `schwaerzen(datei)` öffnet den Dialog und liefert die geschwärzten Bilder (null = abgebrochen); `dialog` irgendwo im JSX ausgeben. */
export function useSchwaerzung() {
  const [anfrage, setAnfrage] = useState<{ datei: File; fertig: (f: File[] | null) => void } | null>(null)
  const schwaerzen = useCallback((datei: File) => new Promise<File[] | null>((ok) => setAnfrage({ datei, fertig: ok })), [])
  const dialog = anfrage ? <SchwaerzDialog key={anfrage.datei.name + anfrage.datei.size} datei={anfrage.datei} onFertig={(f) => { anfrage.fertig(f); setAnfrage(null) }} /> : null
  return { schwaerzen, dialog }
}
