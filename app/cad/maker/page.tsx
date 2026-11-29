'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { generateCADModel, generateBillOfMaterials, type CADModel } from '@/lib/calculations/cad-engine'
import { GERUEST_SYSTEME, findeSystem, STANDARD_SYSTEM_ID } from '@/lib/calculations/geruest-systeme'
import { erzeugeAufbauSchritte } from '@/lib/geruest/aufbau-schritte'
import { makerGewicht, makerZuGebaeude, pruefeMakerEingabe, type MakerEingabe, type MakerSeite } from '@/lib/geruest/maker'
import { bildZuordnung, ladeBildIndex } from '@/lib/export/artikelbilder'

const Scaffold3D = dynamic(() => import('@/components/cad/Scaffold3D'), { ssr: false, loading: () => <div className='w-full h-full flex items-center justify-center text-sm text-[#86868b]'>3D wird geladen…</div> })

// ============================================================
// SCAFFOLD OS – Gerüst-Maker: wenige Eingaben → einfaches Gerüst in 3D, Teileliste mit Gewicht, Aufbauanleitung mit Bildern.
// Rechnet über dieselbe CAD-Berechnung wie /cad. Schematisch, kein Standsicherheitsnachweis.
// ============================================================

const SEITEN: { id: MakerSeite; label: string }[] = [
  { id: 'front', label: 'Vorne' }, { id: 'back', label: 'Hinten' }, { id: 'left', label: 'Links' }, { id: 'right', label: 'Rechts' },
]
const SICHTBAR: Record<string, boolean> = {
  frame: true, deck: true, railing: true, diagonal: true, footplate: true, coupling: true, anchor: true, console: true, stair: true,
  net: true, board: true, protection_roof: true, safety_net: true, load_plate: true, corner_brace: true, ladder: true,
}
const de = (n: number, d = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })
const zahl = (t: string) => { const n = Number(t.replace(',', '.')); return t.trim() === '' ? NaN : n }

export default function GeruestMakerSeite() {
  const [systemId, setSystemId] = useState(STANDARD_SYSTEM_ID)
  const [laenge, setLaenge] = useState('10')
  const [tiefe, setTiefe] = useState('8')
  const [hoehe, setHoehe] = useState('6')
  const [seiten, setSeiten] = useState<MakerSeite[]>(['front'])
  const [breite, setBreite] = useState<number>(findeSystem(STANDARD_SYSTEM_ID)?.rahmenBreitenM[0] ?? 0.73)
  const [treppe, setTreppe] = useState(true)
  const [reiter, setReiter] = useState<'teile' | 'anleitung'>('teile')
  const [bildIndex, setBildIndex] = useState<Record<string, string>>({})
  const [aufbauNr, setAufbauNr] = useState<number | null>(null)
  const [bilder, setBilder] = useState<(string | undefined)[]>([])
  const [erzeugt, setErzeugt] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const system = findeSystem(systemId)
  const hersteller = useMemo(() => Array.from(new Set(GERUEST_SYSTEME.map((s) => s.hersteller))), [])
  const breiten = system?.rahmenBreitenM ?? []
  const breiteGueltig = breiten.some((b) => Math.abs(b - breite) < 1e-6) ? breite : (breiten[0] ?? breite)

  const eingabe: MakerEingabe = useMemo(() => ({
    systemId, laengeM: zahl(laenge), tiefeM: zahl(tiefe), hoeheM: zahl(hoehe), seiten, breiteM: breiteGueltig, treppe,
  }), [systemId, laenge, tiefe, hoehe, seiten, breiteGueltig, treppe])
  const meldungen = useMemo(() => pruefeMakerEingabe(eingabe), [eingabe])

  const { model, fehler } = useMemo((): { model: CADModel | null; fehler: string | null } => {
    if (meldungen.length > 0) return { model: null, fehler: null }
    try { return { model: generateCADModel(makerZuGebaeude(eingabe), eingabe.systemId, eingabe.breiteM), fehler: null } }
    catch (e) { return { model: null, fehler: e instanceof Error ? e.message : 'Die Berechnung ist fehlgeschlagen.' } }
  }, [eingabe, meldungen])

  const materials = useMemo(() => (model ? generateBillOfMaterials(model) : []), [model])
  const gewicht = useMemo(() => makerGewicht(materials), [materials])
  const schritte = useMemo(() => (model ? erzeugeAufbauSchritte(model) : []), [model])
  const zuordnung = useMemo(() => bildZuordnung(materials, systemId, bildIndex), [materials, systemId, bildIndex])

  useEffect(() => { void ladeBildIndex().then(setBildIndex) }, [])
  // Eingaben geändert: erzeugte Anleitungsbilder passen nicht mehr
  useEffect(() => { setBilder([]); setErzeugt(false); setAufbauNr(null) }, [model])

  const hiddenLevels = useMemo(() => {
    if (aufbauNr === null || !schritte[aufbauNr]) return undefined
    const s = new Set<number>(schritte[aufbauNr].versteckteLagen)
    return s.size > 0 ? s : undefined
  }, [aufbauNr, schritte])

  const waehleSystem = (id: string) => { setSystemId(id); const b = findeSystem(id)?.rahmenBreitenM ?? []; if (b.length) setBreite(b[0]) }
  const schalteSeite = (s: MakerSeite) => setSeiten((cur) => cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s])

  const [laeuft, setLaeuft] = useState(false)
  const erzeugeAnleitung = useCallback(async () => {
    if (schritte.length === 0) return
    setLaeuft(true)
    try {
      const warte = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
      const neu: (string | undefined)[] = []
      for (let i = 0; i < schritte.length; i++) {
        setAufbauNr(i)
        await warte(700)
        let b: string | undefined
        try { b = canvasRef.current ? canvasRef.current.toDataURL('image/jpeg', 0.85) : undefined } catch { b = undefined }
        neu.push(b)
      }
      setBilder(neu); setErzeugt(true)
    } finally { setAufbauNr(null); setLaeuft(false) }
  }, [schritte])

  const pdf = useCallback(async () => {
    if (!erzeugt) return
    const { erzeugeAufbauplanPdf } = await import('@/lib/export/aufbauplan-pdf')
    const daten = erzeugeAufbauplanPdf(schritte, bilder, { projektName: `Gerüst ${de(eingabe.laengeM, 1)} × ${de(eingabe.tiefeM, 1)} × ${de(eingabe.hoeheM, 1)} m`, datum: new Date().toLocaleDateString('de-DE') })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([daten as BlobPart], { type: 'application/pdf' }))
    a.download = `Aufbauanleitung-${new Date().toISOString().split('T')[0]}.pdf`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }, [erzeugt, schritte, bilder, eingabe])

  // Bauteile je Aufbauschritt: Artikelnummer → Menge (aus dem Modell), Name aus der Stückliste
  const teileJeSchritt = useMemo(() => {
    if (!model) return []
    return schritte.map((s) => {
      const lagenIds = new Set(model.levels.filter((l) => l.index === s.bisLageIndex).map((l) => l.id))
      const zaehl = new Map<string, number>()
      for (const c of model.components3D) if (c.levelId && lagenIds.has(c.levelId) && c.articleNumber) zaehl.set(c.articleNumber, (zaehl.get(c.articleNumber) ?? 0) + 1)
      return [...zaehl.entries()].map(([nr, n]) => ({ nr, n, name: materials.find((m) => m.articleNumber === nr)?.name ?? null })).filter((t) => t.name)
    })
  }, [model, schritte, materials])

  const feld = 'w-full border rounded-lg px-3 py-2 bg-white text-sm'
  const bildUrl = (nr: string) => { const z = zuordnung[nr]; const d = z ? bildIndex[z.bildNr] : undefined; return d ? { url: `/artikelbilder/${d}`, symbol: z.symbol } : null }

  const hatFotos = materials.some((m) => !!bildUrl(m.articleNumber))

  return (
    <main className='max-w-7xl mx-auto p-4 md:p-6'>
      <h1 className='text-2xl font-semibold text-[#1d1d1f]'>Gerüst-Maker</h1>
      <p className='text-sm text-[#6e6e73] mt-1'>Maße eingeben, Seiten wählen – das einfache Gerüst wird in 3D gebaut, mit Teileliste, Gewicht und Aufbauanleitung. Schematisch, kein Standsicherheitsnachweis.</p>

      <div className='mt-4 grid gap-4 lg:grid-cols-[340px_1fr]'>
        <section className='bg-white border rounded-2xl p-4 space-y-4 self-start' aria-label='Eingaben'>
          <div>
            <h2 className='text-xs font-semibold uppercase tracking-wide text-[#424245]'>1 · Hersteller und System</h2>
            <div className='mt-2 grid gap-2'>
              <select aria-label='Hersteller' className={feld} value={system?.hersteller ?? ''} onChange={(e) => { const s = GERUEST_SYSTEME.find((x) => x.hersteller === e.target.value); if (s) waehleSystem(s.id) }}>
                {hersteller.map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
              <select aria-label='System' className={feld} value={systemId} onChange={(e) => waehleSystem(e.target.value)}>
                {GERUEST_SYSTEME.filter((s) => s.hersteller === system?.hersteller).map((s) => <option key={s.id} value={s.id}>{s.systemName}</option>)}
              </select>
            </div>
          </div>
          <div>
            <h2 className='text-xs font-semibold uppercase tracking-wide text-[#424245]'>2 · Seiten</h2>
            <div className='mt-2 grid grid-cols-2 gap-2'>
              {SEITEN.map((s) => (
                <label key={s.id} className={`flex items-center gap-2 border rounded-lg px-3 py-2 text-sm cursor-pointer ${seiten.includes(s.id) ? 'bg-slate-800 text-white border-slate-800' : 'bg-white'}`}>
                  <input type='checkbox' className='sr-only' checked={seiten.includes(s.id)} onChange={() => schalteSeite(s.id)} />{s.label}
                </label>
              ))}
            </div>
          </div>
          <div>
            <h2 className='text-xs font-semibold uppercase tracking-wide text-[#424245]'>3 · Länge und Höhe</h2>
            <div className='mt-2 grid grid-cols-3 gap-2'>
              <label className='text-xs text-[#6e6e73]'>Länge (m)<input inputMode='decimal' aria-label='Länge in Metern' className={feld} value={laenge} onChange={(e) => setLaenge(e.target.value)} /></label>
              <label className='text-xs text-[#6e6e73]'>Tiefe (m)<input inputMode='decimal' aria-label='Tiefe in Metern' className={feld} value={tiefe} onChange={(e) => setTiefe(e.target.value)} /></label>
              <label className='text-xs text-[#6e6e73]'>Höhe (m)<input inputMode='decimal' aria-label='Höhe in Metern' className={feld} value={hoehe} onChange={(e) => setHoehe(e.target.value)} /></label>
            </div>
            <p className='text-[11px] text-[#86868b] mt-1'>Das Gebäude ist ein einfacher Quader mit Flachdach. Die Tiefe wird für die Seiten links und rechts gebraucht.</p>
          </div>
          <div>
            <h2 className='text-xs font-semibold uppercase tracking-wide text-[#424245]'>4 · Breite und Treppe</h2>
            <select aria-label='Gerüstbreite' className={`${feld} mt-2`} value={breiteGueltig} onChange={(e) => setBreite(Number(e.target.value))}>
              {breiten.map((b) => <option key={b} value={b}>{de(b, 2)} m</option>)}
            </select>
            <label className='mt-2 flex items-center gap-2 text-sm'><input type='checkbox' checked={treppe} onChange={(e) => setTreppe(e.target.checked)} />Treppe einbauen</label>
          </div>
          {meldungen.length > 0 && <ul role='alert' className='text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 list-disc pl-6'>{meldungen.map((m) => <li key={m}>{m}</li>)}</ul>}
          {fehler && <p role='alert' className='text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg p-3'>{fehler}</p>}
        </section>

        <section className='space-y-4 min-w-0'>
          <div className='relative bg-white border rounded-2xl overflow-hidden h-[460px]' data-testid='maker-3d'>
            {model
              ? <Scaffold3D model={model} showBuilding showScaffold showDimensions={false} selectedComponent={null} onSelectComponent={() => {}} visibleTypes={SICHTBAR} viewMode='perspective' hiddenLevels={hiddenLevels} onCanvasReady={(c) => { canvasRef.current = c }} systemId={systemId} />
              : <div className='h-full flex items-center justify-center text-sm text-[#86868b] p-6 text-center'>Sobald die Eingaben stimmen, wird das Gerüst hier gebaut.</div>}
          </div>

          {model && (
            <div className='bg-white border rounded-2xl p-4'>
              <div className='flex flex-wrap gap-2 items-center'>
                <div role='tablist' className='flex gap-1'>
                  {(['teile', 'anleitung'] as const).map((r) => (
                    <button key={r} role='tab' aria-selected={reiter === r} onClick={() => setReiter(r)} className={`px-3 py-1.5 rounded-lg text-sm ${reiter === r ? 'bg-slate-800 text-white' : 'border'}`}>{r === 'teile' ? 'Teile und Gewicht' : 'Aufbauanleitung'}</button>
                  ))}
                </div>
                <div className='ml-auto text-sm text-[#424245]' data-testid='maker-summe'>
                  {de(materials.reduce((a, m) => a + m.quantity, 0))} Teile · {materials.length} Positionen · {de(gewicht.kg)} kg
                </div>
              </div>
              {gewicht.ohneGewicht > 0 && <p className='text-xs text-amber-800 mt-2'>{gewicht.ohneGewicht} Position(en) ohne hinterlegtes Gewicht: sie fehlen in der Gewichtssumme.</p>}

              {reiter === 'teile' && (
                <ul className='mt-3 divide-y' aria-label='Teileliste'>
                  {materials.map((m) => { const b = bildUrl(m.articleNumber); return (
                    <li key={m.articleNumber + m.name} className='flex items-center gap-3 py-2'>
                      {b ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={b.url} alt={m.name} className='w-14 h-14 object-contain rounded border bg-white shrink-0' loading='lazy' /> : hatFotos ? <div className='w-14 h-14 rounded border bg-slate-50 shrink-0' aria-hidden /> : null}
                      <div className='min-w-0 flex-1'>
                        <div className='text-sm font-medium text-[#1d1d1f] truncate'>{m.name}</div>
                        <div className='text-[11px] text-[#86868b]'>{m.articleNumber}{b?.symbol ? ' · Symbolbild' : ''}{m.weightKg > 0 ? ` · ${de(m.weightKg, 1)} kg/Stk` : ' · Gewicht fehlt'}</div>
                      </div>
                      <div className='text-sm tabular-nums'>{de(m.quantity)} {m.unit}</div>
                    </li>
                  ) })}
                </ul>
              )}

              {reiter === 'anleitung' && (
                <div className='mt-3'>
                  <div className='flex flex-wrap gap-2 items-center'>
                    <button type='button' onClick={() => void erzeugeAnleitung()} disabled={laeuft || schritte.length === 0} className='px-4 py-2 rounded-lg bg-slate-800 text-white text-sm disabled:opacity-40'>{laeuft ? 'Bilder werden erstellt …' : erzeugt ? 'Bilder neu erstellen' : 'Anleitung mit Bildern erstellen'}</button>
                    <button type='button' onClick={() => void pdf()} disabled={!erzeugt || laeuft} className='px-4 py-2 rounded-lg border text-sm disabled:opacity-40'>Als PDF speichern</button>
                  </div>
                  <p className='text-xs text-[#6e6e73] mt-2'>Schematische Reihenfolge nach dem berechneten Modell. Maßgeblich sind die Aufbau- und Verwendungsanleitung des Herstellers; Aufbau nur durch eingewiesene Fachkräfte, Freigabe durch die befähigte Person.</p>
                  <ol className='mt-3 space-y-4'>
                    {schritte.map((s, i) => (
                      <li key={s.nr} className='border rounded-xl p-3'>
                        <div className='font-semibold text-sm'>Schritt {s.nr} von {s.von}</div>
                        <div className='mt-2 grid gap-3 md:grid-cols-[minmax(0,320px)_1fr]'>
                          {bilder[i] ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={bilder[i]} alt={`3D-Ansicht Schritt ${s.nr}`} className='w-full rounded-lg border' /> : <div className='h-40 rounded-lg border bg-slate-50 flex items-center justify-center text-xs text-[#86868b] p-2 text-center'>3D-Bild nach „Anleitung mit Bildern erstellen“</div>}
                          <div>
                            <ul className='text-sm list-disc pl-5'>{s.hinweise.map((h) => <li key={h}>{h}</li>)}</ul>
                            <div className='mt-2 flex flex-wrap gap-2'>
                              {(teileJeSchritt[i] ?? []).map((t) => { const b = bildUrl(t.nr); return b ? (
                                <figure key={t.nr} className='w-24 text-center'>
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={b.url} alt={t.name ?? t.nr} className='w-24 h-20 object-contain rounded border bg-white' loading='lazy' />
                                  <figcaption className='text-[10px] leading-tight text-[#424245] mt-0.5'>{t.n}× {t.name}{b.symbol ? ' (Symbolbild)' : ''}</figcaption>
                                </figure>
                              ) : null })}
                            </div>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
