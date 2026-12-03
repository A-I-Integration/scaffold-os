'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { generateCADModel, generateBillOfMaterials, calculateLogistics, type CADModel } from '@/lib/calculations/cad-engine'
import { wendeLagerAn, type LagerZeile } from '@/lib/calculations/cad-lager'
import MakerAngebot from '@/components/cad/MakerAngebot'
import { ansichtVerkleinern } from '@/lib/cad/ansicht-verkleinern'
import type { GeladenesBild } from '@/lib/angebot-3d-ansicht'
import { GERUEST_SYSTEME, findeSystem, STANDARD_SYSTEM_ID } from '@/lib/calculations/geruest-systeme'
import { erzeugeAufbauSchritte } from '@/lib/geruest/aufbau-schritte'
import { makerFormGrundriss, makerGewicht, makerGrundriss, makerVorlage, makerZuGebaeude, pruefeMakerEingabe, MAKER_MAX_WAENDE, MAKER_VORLAGEN, type MakerEingabe, type MakerForm, type MakerVorlageId } from '@/lib/geruest/maker'
import { pruefeMakerBeschreibung, pruefeMakerSkizze } from '@/lib/geruest/maker-text'
import { rundKantenLaengeM, vornRundKantenLaengeM } from '@/lib/calculations/cad-umriss'
import { bildZuordnung, ladeBildIndex } from '@/lib/export/artikelbilder'

const Scaffold3D = dynamic(() => import('@/components/cad/Scaffold3D'), { ssr: false, loading: () => <div className='w-full h-full flex items-center justify-center text-sm text-[#86868b]'>3D wird geladen…</div> })

// ============================================================
// SCAFFOLD OS – Gerüst-Maker: wenige Eingaben → einfaches Gerüst in 3D, Teileliste mit Gewicht, Aufbauanleitung mit Bildern.
// Rechnet über dieselbe CAD-Berechnung wie /cad. Schematisch, kein Standsicherheitsnachweis.
// ============================================================

const SICHTBAR: Record<string, boolean> = {
  frame: true, deck: true, railing: true, diagonal: true, footplate: true, coupling: true, anchor: true, console: true, stair: true,
  net: true, board: true, protection_roof: true, safety_net: true, load_plate: true, corner_brace: true, ladder: true,
}
interface ZeileWand { laenge: string; ecke: 'aussen' | 'innen'; geruest: boolean; folge?: number[]; folgeEnde?: number[] }
const zeilenAus = (w: { laengeM: number; ecke: 'aussen' | 'innen'; geruest: boolean; feldfolgeM?: number[]; feldfolgeEndeM?: number[] }[]): ZeileWand[] => w.map((x) => ({ laenge: String(x.laengeM).replace('.', ','), ecke: x.ecke, geruest: x.geruest, ...(x.feldfolgeM && x.feldfolgeM.length ? { folge: x.feldfolgeM } : {}), ...(x.feldfolgeEndeM && x.feldfolgeEndeM.length ? { folgeEnde: x.feldfolgeEndeM } : {}) }))
const de = (n: number, d = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })
const zahl = (t: string) => { const n = Number(t.replace(',', '.')); return t.trim() === '' ? NaN : n }

/** Foto auf höchstens 1600 px verkleinern und als JPEG-Datenadresse liefern (kleine Anfrage, schnelle Auswertung). */
async function bildVerkleinern(datei: File): Promise<string> {
  const url = URL.createObjectURL(datei)
  try {
    const img = await new Promise<HTMLImageElement>((ok, fehler) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fehler(new Error('Bild')); i.src = url })
    const f = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f))
    const g = c.getContext('2d'); if (!g) throw new Error('Bild')
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.85)
  } finally { URL.revokeObjectURL(url) }
}

export default function GeruestMakerSeite() {
  const [systemId, setSystemId] = useState(STANDARD_SYSTEM_ID)
  const [waende, setWaende] = useState<ZeileWand[]>(() => zeilenAus(makerVorlage('rechteck')))
  const [form, setForm] = useState<MakerForm>('eckig')
  const [rundD, setRundD] = useState('10')
  const [rundK, setRundK] = useState('12')
  const [vornB, setVornB] = useState('8')
  const [vornG, setVornG] = useState('6')
  const [vornK, setVornK] = useState('8')
  const [vornGeruest, setVornGeruest] = useState({ bogen: true, rueck: true, links: true, rechts: true })
  const [hoehe, setHoehe] = useState('6')
  const [breite, setBreite] = useState<number>(findeSystem(STANDARD_SYSTEM_ID)?.rahmenBreitenM[0] ?? 0.73)
  const [treppe, setTreppe] = useState(true)
  const [eckAnker, setEckAnker] = useState(false)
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
    systemId, form, waende: waende.map((x) => ({ laengeM: zahl(x.laenge), ecke: x.ecke, geruest: x.geruest, ...(x.folge && x.folge.length ? { feldfolgeM: x.folge } : {}), ...(x.folgeEnde && x.folgeEnde.length ? { feldfolgeEndeM: x.folgeEnde } : {}) })), hoeheM: zahl(hoehe), breiteM: breiteGueltig, treppe, ...(eckAnker && form === 'eckig' ? { eckAnker: true } : {}),
    rund: { durchmesserM: zahl(rundD), kanten: zahl(rundK) },
    vornrund: { breiteM: zahl(vornB), geradeM: zahl(vornG), kanten: zahl(vornK), geruest: vornGeruest },
  }), [systemId, form, waende, rundD, rundK, vornB, vornG, vornK, vornGeruest, hoehe, breiteGueltig, treppe, eckAnker])
  const meldungen = useMemo(() => pruefeMakerEingabe(eingabe), [eingabe])

  // Beschreibung in Worten → Eingabefelder (Vorschau, dann Übernehmen)
  const [beschr, setBeschr] = useState('')
  const [beschrLaedt, setBeschrLaedt] = useState(false)
  const [beschrVorschau, setBeschrVorschau] = useState<{ eingabe: MakerEingabe; zeilen: string[] } | null>(null)
  const [beschrMeldung, setBeschrMeldung] = useState<string | null>(null)
  const beschreibungLesen = async () => {
    const t = beschr.trim()
    if (t.length < 5 || beschrLaedt) return
    setBeschrLaedt(true); setBeschrVorschau(null); setBeschrMeldung(null)
    try {
      const r = await fetch('/api/ki-maker-beschreibung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: t }) })
      const j = await r.json().catch(() => ({}))
      if (!j.success) { setBeschrMeldung(j.grund || j.error || 'Die Beschreibung konnte nicht gelesen werden.'); return }
      const p = pruefeMakerBeschreibung(j.roh, eingabe)
      if (!p.ok) { setBeschrMeldung(p.grund); return }
      setBeschrVorschau({ eingabe: p.eingabe, zeilen: p.zeilen })
    } catch { setBeschrMeldung('Keine Verbindung. Bitte noch einmal versuchen.') }
    finally { setBeschrLaedt(false) }
  }
  // Skizze oder Foto → Eingabefelder (Zahlen nur, wenn sie als Beschriftung auf dem Bild stehen; Vorschau, dann Übernehmen)
  const skizzeLesen = async (datei: File | undefined) => {
    if (!datei || beschrLaedt) return
    setBeschrLaedt(true); setBeschrVorschau(null); setBeschrMeldung(null)
    try {
      const bild = await bildVerkleinern(datei)
      const r = await fetch('/api/ki-maker-skizze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bild }) })
      const j = await r.json().catch(() => ({}))
      if (!j.success) { setBeschrMeldung(j.grund || j.error || 'Das Bild konnte nicht gelesen werden.'); return }
      const p = pruefeMakerSkizze(j.roh, eingabe)
      if (!p.ok) { setBeschrMeldung(p.grund); return }
      setBeschrVorschau({ eingabe: p.eingabe, zeilen: [...p.zeilen, ...(p.belege?.length ? [`Gelesene Beschriftungen: ${p.belege.join(' · ')}`] : [])] })
    } catch { setBeschrMeldung('Das Bild konnte nicht gelesen werden. Bitte ein anderes Foto versuchen.') }
    finally { setBeschrLaedt(false) }
  }
  const beschreibungUebernehmen = () => {
    const e = beschrVorschau?.eingabe
    if (!e) return
    setSystemId(e.systemId); setBreite(e.breiteM); setHoehe(String(e.hoeheM).replace('.', ',')); setTreppe(e.treppe); setEckAnker(!!e.eckAnker)
    setForm(e.form ?? 'eckig')
    if ((e.form ?? 'eckig') === 'eckig') setWaende(zeilenAus(e.waende))
    if (e.form === 'rund' && e.rund) { setRundD(String(e.rund.durchmesserM).replace('.', ',')); setRundK(String(e.rund.kanten)) }
    setBeschrVorschau(null); setBeschrMeldung('Übernommen. Die Werte stehen unten in den Eingaben und lassen sich dort noch ändern.')
  }

  const { model, fehler } = useMemo((): { model: CADModel | null; fehler: string | null } => {
    if (meldungen.length > 0) return { model: null, fehler: null }
    try { return { model: generateCADModel(makerZuGebaeude(eingabe), eingabe.systemId, eingabe.breiteM), fehler: null } }
    catch (e) { return { model: null, fehler: e instanceof Error ? e.message : 'Die Berechnung ist fehlgeschlagen.' } }
  }, [eingabe, meldungen])

  const [lager, setLager] = useState<LagerZeile[] | null>(null)
  const [firma, setFirma] = useState<any>(null)
  useEffect(() => {
    fetch('/api/inventory').then((r) => r.json()).then((j) => { if (j.success && Array.isArray(j.items)) setLager(j.items) }).catch(() => undefined)
    fetch('/api/company').then((r) => r.json()).then((j) => setFirma(j.company || null)).catch(() => undefined)
  }, [])
  // Preise, Gewichte und Namen der Firma aus dem Lager (wie im CAD)
  const materials = useMemo(() => wendeLagerAn(model ? generateBillOfMaterials(model) : [], lager).materials, [model, lager])
  const gebaeude = useMemo(() => (model ? makerZuGebaeude(eingabe) : null), [model, eingabe])
  const aufbauStunden = useMemo(() => {
    if (!model) return 0
    const h = Number(firma?.calc_hours_per_sqm)
    return calculateLogistics(model, materials, h > 0 ? h : 2.0, null).aufbauStunden
  }, [model, materials, firma])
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
  const aendereWand = (i: number, teil: Partial<ZeileWand>) => setWaende((cur) => cur.map((x, j) => (j === i ? { ...x, ...teil } : x)))
  const neueWand = () => setWaende((cur) => (cur.length >= MAKER_MAX_WAENDE ? cur : [...cur, { laenge: '3', ecke: 'aussen', geruest: true }]))
  const entferneWand = (i: number) => setWaende((cur) => (cur.length <= 4 ? cur : cur.filter((_, j) => j !== i)))
  const nimmVorlage = (id: MakerVorlageId) => setWaende(zeilenAus(makerVorlage(id)))
  const grundriss = useMemo(() => {
    if (form !== 'eckig') {
      const fg = meldungen.length === 0 ? makerFormGrundriss(eingabe) : null
      return { punkte: fg?.punkte ?? [], ende: fg?.punkte[0] ?? { x: 0, z: 0 }, flags: fg?.geruest ?? [] }
    }
    const g = makerGrundriss(eingabe.waende.map((x) => ({ ...x, laengeM: Number.isFinite(x.laengeM) ? x.laengeM : 0 })))
    return { punkte: g.punkte, ende: g.ende, flags: eingabe.waende.map((x) => x.geruest) }
  }, [eingabe, form, meldungen])

  // 3D-Ansicht (ganzes Gerüst) für das Angebots-PDF, verkleinert auf höchstens 1400 px Breite
  const holeAnsicht = useCallback((): GeladenesBild | null => {
    const c = canvasRef.current
    if (!c || c.width < 10 || c.height < 10) return null
    try { return ansichtVerkleinern(c, 1400) } catch { return null }
  }, [])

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
    const daten = erzeugeAufbauplanPdf(schritte, bilder, { projektName: `Gerüst ${form === 'rund' ? 'rund' : form === 'vornrund' ? 'vorn rund' : `${eingabe.waende.length} Seiten`}, ${de(eingabe.hoeheM, 1)} m hoch`, datum: new Date().toLocaleDateString('de-DE') })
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

      <section className='mt-4 bg-white border rounded-2xl p-4 space-y-2' aria-label='Beschreibung in Worten' data-testid='maker-beschreibung'>
        <h2 className='text-xs font-semibold uppercase tracking-wide text-[#424245]'>Beschreiben, was du brauchst</h2>
        <div className='flex flex-wrap gap-2'>
          <input className='min-w-[260px] flex-1 border rounded-lg px-3 py-2 bg-white text-sm' value={beschr} maxLength={600} onChange={(e) => { setBeschr(e.target.value); setBeschrVorschau(null) }}
            onKeyDown={(e) => { if (e.key === 'Enter') void beschreibungLesen() }} aria-label='Gerüst beschreiben'
            placeholder='z. B. „Haus 12 × 8 m, Höhe 9 m, MJ Uni-Connect, mit Treppe“' data-testid='maker-beschreibung-text' />
          <button type='button' className='px-3 py-2 rounded-lg bg-slate-800 text-white text-sm disabled:opacity-50' disabled={beschrLaedt || beschr.trim().length < 5} onClick={() => void beschreibungLesen()}>{beschrLaedt ? 'Liest …' : 'Vorschau'}</button>
          <label className={`px-3 py-2 rounded-lg border text-sm cursor-pointer ${beschrLaedt ? 'opacity-50 pointer-events-none' : ''}`}>
            Skizze / Foto lesen
            <input type='file' accept='image/jpeg,image/png,image/webp' className='sr-only' data-testid='maker-skizze-datei' aria-label='Skizze oder Foto auswählen'
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void skizzeLesen(f) }} />
          </label>
        </div>
        {beschrVorschau && (
          <div className='rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm' data-testid='maker-beschreibung-vorschau'>
            <p className='font-medium'>Das würde eingetragen:</p>
            <ul className='mt-1 list-disc pl-5'>{beschrVorschau.zeilen.map((z) => <li key={z}>{z}</li>)}</ul>
            <div className='mt-2 flex gap-2'>
              <button type='button' className='px-3 py-1.5 rounded-lg bg-[#e8590c] text-white' onClick={beschreibungUebernehmen} data-testid='maker-beschreibung-uebernehmen'>Übernehmen</button>
              <button type='button' className='px-3 py-1.5 rounded-lg border' onClick={() => setBeschrVorschau(null)}>Abbrechen</button>
            </div>
          </div>
        )}
        {beschrMeldung && <p className='text-sm text-amber-900' data-testid='maker-beschreibung-meldung'>{beschrMeldung}</p>}
        {(model?.warnings ?? []).filter((w) => w.code.startsWith('FELDFOLGE')).map((w) => <p key={w.message} className='text-sm text-amber-900' data-testid='maker-feldfolge-hinweis'>{w.message}</p>)}
        <p className='text-[11px] text-[#6e6e73]'>Die KI liest nur System, Grundriss (Rechteck, Seiten oder rund), Höhe, Breite und Treppe aus dem Text. Bei einer Skizze oder einem Foto werden nur Zahlen übernommen, die als Beschriftung auf dem Bild stehen. Es wird erst nach „Übernehmen“ eingetragen; das Gerüst rechnet danach wie immer der Maker.</p>
      </section>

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
            <h2 className='text-xs font-semibold uppercase tracking-wide text-[#424245]'>2 · Grundriss und Seiten</h2>
            <div className='mt-2 flex gap-1' role='group' aria-label='Grundform'>
              {([['eckig', 'Eckig'], ['rund', 'Rund'], ['vornrund', 'Vorn rund']] as [MakerForm, string][]).map(([id, l]) => (
                <button key={id} type='button' aria-pressed={form === id} onClick={() => setForm(id)} className={`px-3 py-1.5 rounded-lg text-sm ${form === id ? 'bg-slate-800 text-white' : 'border'}`}>{l}</button>
              ))}
            </div>
            <Skizze punkte={grundriss.punkte} ende={grundriss.ende} waende={grundriss.flags.map((geruest) => ({ geruest }))} />
            {form === 'eckig' && (
              <>
            <div className='mt-2 flex flex-wrap gap-1.5' role='group' aria-label='Grundriss-Vorlage'>
              {MAKER_VORLAGEN.map((v) => <button key={v.id} type='button' onClick={() => nimmVorlage(v.id)} className='px-2.5 py-1 rounded-lg border text-xs hover:bg-slate-50'>{v.label}</button>)}
            </div>
            <ul className='mt-2 space-y-1.5' aria-label='Seiten'>
              {waende.map((x, i) => (
                <li key={i} className='grid grid-cols-[auto_1fr_auto_auto_auto] items-center gap-1.5 text-xs'>
                  <span className='w-12 text-[#424245]'>Seite {i + 1}</span>
                  <input inputMode='decimal' aria-label={`Länge Seite ${i + 1} in Metern`} className='w-full border rounded-lg px-2 py-1.5 bg-white text-sm' value={x.laenge} onChange={(e) => aendereWand(i, { laenge: e.target.value })} />
                  <select aria-label={`Ecke nach Seite ${i + 1}`} className='border rounded-lg px-1.5 py-1.5 bg-white' value={x.ecke} onChange={(e) => aendereWand(i, { ecke: e.target.value as 'aussen' | 'innen' })}>
                    <option value='aussen'>Ecke außen</option><option value='innen'>Ecke innen</option>
                  </select>
                  <label className='flex items-center gap-1 cursor-pointer'><input type='checkbox' checked={x.geruest} onChange={(e) => aendereWand(i, { geruest: e.target.checked })} />Gerüst</label>
                  <button type='button' aria-label={`Seite ${i + 1} entfernen`} disabled={waende.length <= 4} onClick={() => entferneWand(i)} className='px-1.5 py-1 rounded border disabled:opacity-30'>✕</button>
                </li>
              ))}
            </ul>
            {waende.some((x) => (x.folge && x.folge.length > 0) || (x.folgeEnde && x.folgeEnde.length > 0)) && (
              <ul className='mt-2 space-y-1 text-xs' aria-label='Feldfolgen'>
                {waende.map((x, i) => ((x.folge && x.folge.length > 0) || (x.folgeEnde && x.folgeEnde.length > 0) ? (
                  <li key={i} className='flex items-center gap-2'><span>Seite {i + 1}: Felder {(x.folge ?? []).map((l) => de(l, 2)).join(' + ')}{x.folgeEnde && x.folgeEnde.length > 0 ? `${x.folge && x.folge.length > 0 ? ' … ' : ''}am Ende ${x.folgeEnde.map((l) => de(l, 2)).join(' + ')}` : ''} m</span>
                    <button type='button' className='underline' onClick={() => aendereWand(i, { folge: undefined, folgeEnde: undefined })}>entfernen</button></li>
                ) : null))}
              </ul>
            )}
            <label className='mt-2 flex items-center gap-2 text-xs cursor-pointer'><input type='checkbox' checked={eckAnker} onChange={(e) => setEckAnker(e.target.checked)} data-testid='maker-eckanker' /> Eckanker (ein Anker pro Ecke, in jeder 2. Lage)</label>
            <button type='button' onClick={neueWand} disabled={waende.length >= MAKER_MAX_WAENDE} className='mt-2 px-3 py-1.5 rounded-lg border text-sm disabled:opacity-40'>+ Seite hinzufügen</button>
            <p className='text-[11px] text-[#86868b] mt-1'>Jede Seite biegt am Ende rechtwinklig ab. „Ecke innen“ ist eine einspringende Ecke (L-, U-, T-Form). Der Grundriss muss sich schließen; sonst nennt die Meldung unten, welche Länge passt.</p>
                        </>
            )}
            {form === 'rund' && (
              <div className='mt-2 space-y-2'>
                <div className='grid grid-cols-2 gap-2'>
                  <label className='text-xs text-[#6e6e73]'>Durchmesser (m)<input inputMode='decimal' aria-label='Durchmesser in Metern' className={feld} value={rundD} onChange={(e) => setRundD(e.target.value)} /></label>
                  <label className='text-xs text-[#6e6e73]'>Kanten (6–60)<input inputMode='numeric' aria-label='Anzahl Kanten' className={feld} value={rundK} onChange={(e) => setRundK(e.target.value)} /></label>
                </div>
                <p className='text-[11px] text-[#86868b]'>Das runde Gebäude wird als Vieleck gerechnet{Number.isFinite(zahl(rundD)) && Number.isFinite(zahl(rundK)) && zahl(rundD) > 0 ? ` (Kantenlänge ca. ${de(rundKantenLaengeM(zahl(rundD), zahl(rundK)), 2)} m)` : ''}. Das Gerüst läuft in geraden Feldern von Kante zu Kante, eine Näherung der Rundung. Bogen-/Winkelverbindungen und Feldlängen nach der Aufbauanleitung deines Systems prüfen.</p>
              </div>
            )}
            {form === 'vornrund' && (
              <div className='mt-2 space-y-2'>
                <div className='grid grid-cols-3 gap-2'>
                  <label className='text-xs text-[#6e6e73]'>Breite (m)<input inputMode='decimal' aria-label='Breite in Metern' className={feld} value={vornB} onChange={(e) => setVornB(e.target.value)} /></label>
                  <label className='text-xs text-[#6e6e73]'>Tiefe gerade (m)<input inputMode='decimal' aria-label='Tiefe des geraden Teils in Metern' className={feld} value={vornG} onChange={(e) => setVornG(e.target.value)} /></label>
                  <label className='text-xs text-[#6e6e73]'>Kanten im Bogen<input inputMode='numeric' aria-label='Kanten im Bogen' className={feld} value={vornK} onChange={(e) => setVornK(e.target.value)} /></label>
                </div>
                <div className='grid grid-cols-2 gap-2 text-sm'>
                  {([['bogen', 'Bogen vorn'], ['rueck', 'Rückseite'], ['links', 'Links'], ['rechts', 'Rechts']] as ['bogen' | 'rueck' | 'links' | 'rechts', string][]).map(([k, l]) => (
                    <label key={k} className={`flex items-center gap-2 border rounded-lg px-3 py-1.5 cursor-pointer ${vornGeruest[k] ? 'bg-slate-800 text-white border-slate-800' : 'bg-white'}`}>
                      <input type='checkbox' className='sr-only' checked={vornGeruest[k]} onChange={() => setVornGeruest((g) => ({ ...g, [k]: !g[k] }))} />{l}
                    </label>
                  ))}
                </div>
                <p className='text-[11px] text-[#86868b]'>Die Vorderseite ist ein Halbkreis aus geraden Kanten{Number.isFinite(zahl(vornB)) && Number.isFinite(zahl(vornK)) && zahl(vornB) > 0 ? ` (Kantenlänge ca. ${de(vornRundKantenLaengeM(zahl(vornB), zahl(vornK)), 2)} m)` : ''}. Das Gerüst läuft in geraden Feldern von Kante zu Kante, eine Näherung der Rundung. Bogen-/Winkelverbindungen und Feldlängen nach der Aufbauanleitung deines Systems prüfen.</p>
              </div>
            )}
          </div>
          <div>
            <h2 className='text-xs font-semibold uppercase tracking-wide text-[#424245]'>3 · Höhe</h2>
            <label className='mt-2 block text-xs text-[#6e6e73]'>Höhe (m)<input inputMode='decimal' aria-label='Höhe in Metern' className={feld} value={hoehe} onChange={(e) => setHoehe(e.target.value)} /></label>
            <p className='text-[11px] text-[#86868b] mt-1'>Das Gebäude hat ein Flachdach.</p>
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
                        <div className='text-[11px] text-[#86868b]'>{m.articleNumber}{b?.symbol ? ' · Symbolbild' : ''}{m.weightKg > 0 ? ` · ${de(m.weightKg, 1)} kg/Stk` : ' · Gewicht fehlt'}{m.unitPrice > 0 ? ` · ${de(m.unitPrice, 2)} €/Stk` : ' · Preis fehlt'}</div>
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
      {model && gebaeude && (
        <div className='mt-4'>
          <MakerAngebot materials={materials} flaecheM2={model.totalAreaM2} aufbauStunden={aufbauStunden} building={gebaeude} systemId={systemId} systemName={`${system?.hersteller ?? ''} ${system?.systemName ?? ''}`.trim()} firma={firma} holeAnsicht={holeAnsicht} />
        </div>
      )}
    </main>
  )
}

/** Kleine Grundrissskizze: dicke Linie = Seite mit Gerüst, graue Linie = Seite ohne Gerüst. Zeigt auch einen noch offenen Grundriss. */
function Skizze({ punkte, ende, waende }: { punkte: { x: number; z: number }[]; ende: { x: number; z: number }; waende: { geruest: boolean }[] }) {
  if (punkte.length < 2) return null
  const alle = [...punkte, ende]
  const xs = alle.map((p) => p.x), zs = alle.map((p) => p.z)
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
  const B = 300, H = 150, rand = 14
  const f = Math.min((B - 2 * rand) / Math.max(x1 - x0, 0.1), (H - 2 * rand) / Math.max(z1 - z0, 0.1))
  const P = (p: { x: number; z: number }) => ({ x: rand + (p.x - x0) * f, y: rand + (p.z - z0) * f })
  return (
    <svg viewBox={`0 0 ${B} ${H}`} className='mt-2 w-full border rounded-lg bg-slate-50' role='img' aria-label='Grundrissskizze'>
      {punkte.map((p, i) => {
        const a = P(p), q = P(i + 1 < punkte.length ? punkte[i + 1] : ende)
        const mx = (a.x + q.x) / 2, my = (a.y + q.y) / 2
        return (
          <g key={i}>
            <line x1={a.x} y1={a.y} x2={q.x} y2={q.y} stroke={waende[i]?.geruest ? '#1e293b' : '#cbd5e1'} strokeWidth={waende[i]?.geruest ? 3 : 2} strokeLinecap='round' />
            <text x={mx} y={my - 4} fontSize='9' fill='#475569' textAnchor='middle'>{i + 1}</text>
          </g>
        )
      })}
    </svg>
  )
}
