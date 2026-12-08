'use client'

// Aufmaß-Cockpit: Übersicht eines Aufmaßes. Fortschritt, Fassaden, Fläche und der nächste offene Schritt.
// Alle Zahlen kommen aus den gespeicherten Schritten (lib/aufmass-cockpit.ts). Fassaden (Länge, Höhe, Bezeichnung) lassen sich
// hier direkt erfassen; gespeichert wird im Format von Schritt 2 (lib/aufmass-fassaden.ts), alles andere bleibt in den Schritten.
import { use, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, Check, CircleDashed } from 'lucide-react'
import { cockpitAus, mitAbgeleitetenSchritten } from '@/lib/aufmass-cockpit'
import { setzeFassade, neueFassade, entferneFassade, setzeDach, DACHFORMEN, SEITEN_NAMEN, type FassadeEingabe } from '@/lib/aufmass-fassaden'
import { aktualisiereSchrittCache } from '@/lib/aufmass-projekt-session'
import { leseOeffnungen, setzeOeffnung, entferneOeffnung, neueOeffnung, type Oeffnung, type OeffnungArt } from '@/lib/aufmass-oeffnungen'
import FassadenAnsicht from '@/components/aufmaß/FassadenAnsicht'
import { leseDxfUmriss, type DxfLeseErgebnis } from '@/lib/cad/dxf-umriss'
import { planPunkte, uebernimmPlan, hatVorhandeneFassaden, type PlanStatus } from '@/lib/aufmass-planerkennung'
import { aufmassZuCad, CAD_UEBERNAHME_KEY } from '@/lib/cad/aufmass-zu-cad'

const zahl = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const AKZENT = '#e8590c'
const PLAN_NAME: Record<PlanStatus, string> = { erkannt: 'Erkannt', pruefen: 'Prüfen', fehlt: 'Fehlt' }
const PLAN_FARBE: Record<PlanStatus, string> = { erkannt: 'bg-green-50 text-green-800', pruefen: 'bg-amber-50 text-amber-800', fehlt: 'bg-black/[0.06] text-[#424245]' }

export default function AufmassCockpitSeite({ params }: { params: Promise<{ projektId: string }> }) {
  const { projektId } = use(params)
  const [projekt, setProjekt] = useState<{ name?: unknown; adresse?: unknown; data?: Record<string, unknown> | null } | null>(null)
  const cockpit = useMemo(() => (projekt ? cockpitAus(projekt) : null), [projekt])
  const [fehler, setFehler] = useState('')
  // Fassade bearbeiten: Index (0 = Hauptfassade) und die Eingabe in großen Feldern
  const [offen, setOffen] = useState<number | null>(null)
  const [eingabe, setEingabe] = useState<FassadeEingabe>({ bezeichnung: '', laenge: '', hoehe: '' })
  const [meldung, setMeldung] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [entfernenFrage, setEntfernenFrage] = useState(false)
  // Fassadenansicht: gewählte Öffnung und ihre Eingabe (Texte wie im Formular)
  const [oeffnungId, setOeffnungId] = useState<string | null>(null)
  const [oe, setOe] = useState({ breite: '', hoehe: '', abstand: '', bruestung: '' })
  const feldLaenge = useRef<HTMLInputElement>(null), feldHoehe = useRef<HTMLInputElement>(null)
  // Planerkennung: gelesene DXF-Zeichnung (bleibt im Browser) und Rückfrage vor dem Ersetzen vorhandener Fassaden
  const [plan, setPlan] = useState<{ name: string; ergebnis: DxfLeseErgebnis } | null>(null)
  const [planFrage, setPlanFrage] = useState(false)
  const [planMeldung, setPlanMeldung] = useState('')
  // Dach: Eingabe folgt dem gespeicherten Stand, bis sie geändert wird (null = unverändert)
  const [dach, setDach] = useState<{ dachform: string; firsthoehe: string } | null>(null)
  const [dachMeldung, setDachMeldung] = useState('')
  // 3D-Ansicht im CAD: nur für Rollen, die das CAD öffnen dürfen
  const router = useRouter()
  const [rolle, setRolle] = useState('')
  const [cadMeldung, setCadMeldung] = useState('')
  useEffect(() => { fetch('/api/me', { cache: 'no-store' }).then((r) => r.json()).then((j) => setRolle(typeof j?.role === 'string' ? j.role : '')).catch(() => {}) }, [])
  const darfCad = rolle === 'admin' || rolle === 'disponent' || rolle === 'bauleiter'

  useEffect(() => {
    fetch(`/api/projects?id=${encodeURIComponent(projektId)}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!j?.success) throw new Error(j?.error || 'Das Aufmaß konnte nicht geladen werden.')
      setProjekt(j.project); setFehler('')
    }).catch((e: unknown) => setFehler(e instanceof Error ? e.message : 'Das Aufmaß konnte nicht geladen werden.'))
  }, [projektId])

  // wie im Assistenten: fehlt Schritt 2, gilt das aus dem CAD-Gebäude abgeleitete (siehe mitAbgeleitetenSchritten)
  const step2 = mitAbgeleitetenSchritten(projekt?.data).step2
  async function speichere(neu: Record<string, unknown>, danachOffen: number | null) {
    setLaeuft(true); setMeldung('')
    try {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, autosave: true, data: { step2: neu } }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || j?.success === false) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setProjekt((p) => (p ? { ...p, data: { ...(p.data ?? {}), step2: neu } } : p))
      aktualisiereSchrittCache(2, projektId, neu)
      setOffen(danachOffen); setEntfernenFrage(false)
      return true
    } catch (e: unknown) { setMeldung(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.'); return false }
    finally { setLaeuft(false) }
  }
  function oeffne(i: number) {
    const f = cockpit?.fassaden[i]
    if (!f || cockpit?.art === 'bruecke') return
    const roh = i === 0 ? (step2 as Record<string, unknown> | undefined) : ((step2 as { abschnitte?: Record<string, unknown>[] } | undefined)?.abschnitte ?? [])[i - 1]
    const t = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v).replace('.', ',') : '')
    setEingabe({ bezeichnung: i === 0 ? '' : t(roh?.bezeichnung), laenge: t(roh?.laenge), hoehe: t(roh?.hoehe) })
    setOffen(i); setMeldung(''); setEntfernenFrage(false); setOeffnungId(null)
  }
  // ── Fenster und Türen der geöffneten Fassade ──
  const offeneFassade = offen !== null ? cockpit?.fassaden[offen] : undefined
  const oeffnungen = offen !== null ? leseOeffnungen(step2, offen) : []
  const k2 = (v: number) => v.toFixed(2).replace('.', ',')
  function waehleOeffnung(id: string | null) {
    setOeffnungId(id); setMeldung('')
    const o = oeffnungen.find((x) => x.id === id)
    if (o) setOe({ breite: k2(o.breiteM), hoehe: k2(o.hoeheM), abstand: k2(o.abstandM), bruestung: k2(o.bruestungM) })
  }
  async function sichereOeffnung(o: Oeffnung) {
    if (offen === null || !offeneFassade?.erfasst) return
    const r = setzeOeffnung(step2, offen, o, offeneFassade.laengeM as number, offeneFassade.hoeheM as number)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    if (await speichere(r.step2, offen)) { setOeffnungId(o.id); setOe({ breite: k2(o.breiteM), hoehe: k2(o.hoeheM), abstand: k2(o.abstandM), bruestung: k2(o.bruestungM) }) }
  }
  function neu(art: OeffnungArt) {
    if (!offeneFassade?.erfasst) return
    const o = neueOeffnung(oeffnungen, art, offeneFassade.laengeM as number, offeneFassade.hoeheM as number, crypto.randomUUID())
    if (!o) { setMeldung(`Für ${art === 'tuer' ? 'eine weitere Tür' : 'ein weiteres Fenster'} ist rechts kein Platz mehr – bitte eine vorhandene Öffnung verschieben oder verkleinern.`); return }
    void sichereOeffnung(o)
  }
  function uebernehmeOeffnung() {
    const alt = oeffnungen.find((x) => x.id === oeffnungId)
    if (!alt) return
    const z = (t: string) => { const v = Number(t.trim().replace(',', '.')); return t.trim() !== '' && Number.isFinite(v) ? v : NaN }
    const o: Oeffnung = { ...alt, breiteM: z(oe.breite), hoeheM: z(oe.hoehe), abstandM: z(oe.abstand), bruestungM: z(oe.bruestung) }
    if ([o.breiteM, o.hoeheM, o.abstandM, o.bruestungM].some((v) => Number.isNaN(v))) { setMeldung('Bitte Breite, Höhe, Abstand und Brüstung als Zahl in Metern eintragen, z. B. 1,20.'); return }
    void sichereOeffnung(o)
  }
  async function loescheOeffnung() {
    if (offen === null || !oeffnungId) return
    const r = entferneOeffnung(step2, offen, oeffnungId)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    if (await speichere(r.step2, offen)) setOeffnungId(null)
  }
  function uebernehmen() {
    if (offen === null) return
    const r = setzeFassade(step2, offen, eingabe)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    void speichere(r.step2, offen)   // offen lassen: nach dem Speichern erscheint die Ansicht der Fassade
  }
  async function anlegen(name: string) {
    const r = neueFassade(step2, name)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    if (await speichere(r.step2, r.index)) { setEingabe({ bezeichnung: name, laenge: '', hoehe: '' }) }
  }
  function entfernen() {
    if (offen === null) return
    const r = entferneFassade(step2, offen)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    void speichere(r.step2, null)
  }

  async function planLesen(datei: File) {
    setPlanMeldung(''); setPlanFrage(false)
    if (!/\.dxf$/i.test(datei.name)) { setPlan(null); setPlanMeldung('Hier werden DXF-Zeichnungen gelesen. PDF, Foto oder Scan bitte in Schritt 2 auswerten.'); return }
    try { setPlan({ name: datei.name, ergebnis: leseDxfUmriss(await datei.text()) }) }
    catch { setPlan(null); setPlanMeldung('Die Datei konnte nicht gelesen werden.') }
  }
  async function planUebernehmen() {
    if (!plan || !plan.ergebnis.ok) return
    if (hatVorhandeneFassaden(step2) && !planFrage) { setPlanFrage(true); return }
    const r = uebernimmPlan(step2, plan.ergebnis, () => crypto.randomUUID())
    if (await speichere(r.step2, null)) {
      setPlanMeldung(`${r.fassaden} Fassaden und ${r.oeffnungen} Öffnungen aus „${plan.name}“ übernommen. Orange markierte Fassaden bitte ansehen und speichern, damit sie als geprüft gelten.`)
      setPlan(null); setPlanFrage(false)
    }
  }

  const s2Obj = (step2 ?? {}) as Record<string, unknown>
  const txt = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v).replace('.', ',') : '')
  const dachGespeichert = { dachform: (DACHFORMEN as readonly string[]).includes(txt(s2Obj.dachform)) ? txt(s2Obj.dachform) : '', firsthoehe: txt(s2Obj.firsthoehe) }
  const dachEingabe = dach ?? dachGespeichert
  async function dachSpeichern() {
    const r = setzeDach(step2, dachEingabe)
    if ('fehler' in r) { setDachMeldung(r.fehler); return }
    setDachMeldung('')
    if (await speichere(r.step2, offen)) setDach(null)
  }
  function imCadOeffnen() {
    const d = mitAbgeleitetenSchritten(projekt?.data)
    const r = aufmassZuCad({ step2: d.step2 as Record<string, unknown> | undefined, step3: d.step3 as Record<string, unknown> | undefined, kiResult: (d.kiResult as object | undefined) ?? null })
    if (!r.ok || !r.building) { setCadMeldung(`Für die 3D-Ansicht fehlen noch: ${r.fehlend.join(', ')}. Tipp: linke oder rechte Seite mit Maß erfassen, dann ist die Gebäudebreite bekannt.`); return }
    try {
      sessionStorage.setItem(CAD_UEBERNAHME_KEY, JSON.stringify({ building: r.building, systemId: r.systemId, hinweise: r.hinweise, projektName: cockpit?.projekt, baustelle: cockpit?.adresse }))
    } catch { setCadMeldung('Die Daten konnten nicht für das CAD zwischengespeichert werden (Browser-Speicher gesperrt).'); return }
    router.push('/cad?aus=aufmass')
  }

  if (fehler) return <main className='mx-auto max-w-5xl p-6'><p role='alert' className='rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800'>{fehler}</p></main>
  if (!cockpit) return <main className='mx-auto max-w-5xl p-6 text-sm text-[#86868b]'>Aufmaß wird geladen …</main>

  const c = cockpit
  const schrittLink = (nr: number) => `/aufmass/schritt${nr}?id=${projektId}`
  const kachel = 'rounded-2xl border border-black/10 bg-white p-5'
  const klein = 'text-[11px] font-semibold uppercase tracking-wider text-[#86868b]'
  const teile = c.art === 'bruecke' ? 'Felder' : 'Fassaden'
  const feld = 'mt-1 h-12 w-full rounded-xl border border-black/15 bg-white px-3 text-[16px]'
  const fehlendeSeiten = SEITEN_NAMEN.filter((n) => !c.fassaden.some((f) => f.name.trim().toLowerCase() === n.toLowerCase()))

  return (
    <main className='mx-auto max-w-5xl space-y-5 p-4 sm:p-6' data-testid='aufmass-cockpit'>
      <header>
        <p className={klein}>Aufmaß</p>
        <h1 className='text-2xl font-semibold text-[#1d1d1f]' data-testid='cockpit-projekt'>{c.projekt || 'Aufmaß ohne Namen'}</h1>
        <p className='text-sm text-[#424245]'>{c.adresse || 'Adresse fehlt'}</p>
      </header>

      <section className='grid gap-3 sm:grid-cols-3' aria-label='Kennzahlen'>
        <div className={kachel}>
          <p className={klein}>Fortschritt</p>
          <p className='mt-1 text-3xl font-semibold text-[#1d1d1f]' data-testid='cockpit-fortschritt'>{c.fertig} von {c.schritte.length} <span className='text-base font-normal text-[#86868b]'>Schritten</span></p>
          <div className='mt-3 h-2 overflow-hidden rounded-full bg-black/10' role='progressbar' aria-valuemin={0} aria-valuemax={c.schritte.length} aria-valuenow={c.fertig}>
            <div className='h-full rounded-full' style={{ width: `${(c.fertig / c.schritte.length) * 100}%`, background: AKZENT }} />
          </div>
        </div>
        <div className={kachel}>
          <p className={klein}>{c.art === 'bruecke' ? 'Fläche der Felder' : 'Fassadenfläche'}</p>
          <p className='mt-1 text-3xl font-semibold text-[#1d1d1f]' data-testid='cockpit-flaeche'>{c.flaecheM2 !== null ? <>{zahl(c.flaecheM2)} <span className='text-base font-normal text-[#86868b]'>m²</span></> : <span className='text-xl text-[#86868b]'>noch offen</span>}</p>
          <p className='mt-1 text-xs text-[#86868b]'>Länge × Höhe der erfassten {teile}</p>
        </div>
        <div className={kachel}>
          <p className={klein}>Erfasste {teile}</p>
          <p className='mt-1 text-3xl font-semibold text-[#1d1d1f]' data-testid='cockpit-erfasst'>{c.erfasst} / {c.fassaden.length}</p>
          <p className='mt-1 text-xs text-[#86868b]'>{c.erfasst === c.fassaden.length ? 'Alle Maße eingetragen' : `${c.fassaden.length - c.erfasst} ohne Maß`}</p>
        </div>
      </section>

      {c.naechster ? (
        <Link href={schrittLink(c.naechster.nr)} className='flex items-center justify-between gap-4 rounded-2xl p-5 text-white' style={{ background: AKZENT }} data-testid='cockpit-naechster'>
          <span>
            <span className='block text-[11px] font-semibold uppercase tracking-wider opacity-90'>Nächster Schritt</span>
            <span className='block text-xl font-semibold'>{c.naechster.nr}. {c.naechster.name}</span>
            <span className='block text-sm opacity-95'>{c.naechster.stand}</span>
          </span>
          <ArrowRight className='h-7 w-7 shrink-0' aria-hidden='true' />
        </Link>
      ) : (
        <p className='rounded-2xl border border-green-200 bg-green-50 p-5 text-sm font-medium text-green-800' data-testid='cockpit-fertig'>Alle sechs Schritte sind erledigt.</p>
      )}

      <section aria-label={teile}>
        <div className='mb-2 flex items-center justify-between'>
          <h2 className='text-base font-semibold text-[#1d1d1f]'>{teile}</h2>
          <span className='flex items-center gap-4'>
            {darfCad && c.art !== 'bruecke' && <button type='button' onClick={imCadOeffnen} className='text-sm font-semibold hover:underline' style={{ color: AKZENT }} data-testid='cockpit-cad'>In 3D ansehen (CAD)</button>}
            <Link href={schrittLink(2)} className='text-sm font-semibold hover:underline' style={{ color: AKZENT }}>{c.art === 'bruecke' ? 'Maße bearbeiten' : 'Alle Angaben in Schritt 2'}</Link>
          </span>
        </div>
        {cadMeldung && <p role='alert' className='mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900' data-testid='cockpit-cad-meldung'>{cadMeldung}</p>}
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          {c.fassaden.map((f, i) => (
            <button key={i} type='button' onClick={() => (c.art === 'bruecke' ? undefined : oeffne(i))} aria-pressed={offen === i} className={`${kachel} block text-left hover:border-black/25`} style={offen === i ? { borderColor: AKZENT, boxShadow: `0 0 0 1px ${AKZENT}` } : undefined} data-testid='cockpit-fassade'>
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${f.erfasst && !f.ausPlan ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>
                {f.erfasst && !f.ausPlan ? <Check className='h-3 w-3' aria-hidden='true' /> : <CircleDashed className='h-3 w-3' aria-hidden='true' />}{f.ausPlan ? 'Aus Plan – prüfen' : f.erfasst ? 'Erfasst' : 'Offen'}
              </span>
              <p className='mt-2 truncate font-semibold text-[#1d1d1f]'>{f.name}{i === 0 && c.art !== 'bruecke' ? <span className='font-normal text-[#86868b]'> · Vorderseite</span> : null}</p>
              {f.erfasst ? (
                <>
                  <p className='text-2xl font-semibold text-[#1d1d1f]'>{zahl(f.laengeM as number)} m</p>
                  <p className='text-xs text-[#86868b]'>{c.art === 'bruecke' ? 'Breite' : 'Höhe'} {zahl(f.hoeheM as number)} m · {zahl(f.flaecheM2 as number)} m²</p>
                </>
              ) : (
                <>
                  <p className='text-lg font-semibold text-[#86868b]'>Noch offen</p>
                  <p className='text-xs text-amber-800'>{f.fehlt}</p>
                </>
              )}
            </button>
          ))}
        </div>
        {c.art !== 'bruecke' && (
          <div className='mt-3 flex flex-wrap items-center gap-2' data-testid='cockpit-fassade-neu'>
            {fehlendeSeiten.map((n) => <button key={n} type='button' disabled={laeuft} onClick={() => void anlegen(n)} className='h-11 rounded-xl border border-black/15 bg-white px-4 text-sm font-medium hover:bg-black/[0.03] disabled:opacity-50'>+ {n}</button>)}
            <button type='button' disabled={laeuft} onClick={() => void anlegen('')} className='h-11 rounded-xl border border-black/15 bg-white px-4 text-sm font-medium hover:bg-black/[0.03] disabled:opacity-50'>+ Weitere Fassade</button>
          </div>
        )}
        {meldung && offen === null && <p role='alert' className='mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800'>{meldung}</p>}
        {c.art !== 'bruecke' && (
          <form className='mt-3 grid gap-3 rounded-2xl border border-black/10 bg-white p-5 sm:grid-cols-4' onSubmit={(e) => { e.preventDefault(); void dachSpeichern() }} data-testid='cockpit-dach'>
            <div className='sm:col-span-4'><h3 className='text-base font-semibold text-[#1d1d1f]'>Dach</h3><p className='text-xs text-[#86868b]'>Für die 3D-Ansicht im CAD. Die Fassadenhöhe bleibt die Wandhöhe, aus ihr rechnet sich die Gerüstfläche.</p></div>
            <label className='text-sm font-medium text-[#424245] sm:col-span-2'>Dachform
              <select className={feld} value={dachEingabe.dachform} onChange={(e) => setDach({ ...dachEingabe, dachform: e.target.value })} data-testid='cockpit-dachform'>
                <option value=''>nicht angegeben</option>
                {DACHFORMEN.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <label className='text-sm font-medium text-[#424245]'>Firsthöhe (m)<input className={feld} inputMode='decimal' value={dachEingabe.firsthoehe} onChange={(e) => setDach({ ...dachEingabe, firsthoehe: e.target.value })} placeholder='z. B. 9,40' data-testid='cockpit-firsthoehe' /></label>
            <div className='flex items-end'><button type='submit' disabled={laeuft || dach === null} className='h-12 w-full rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-40' style={{ background: AKZENT }} data-testid='cockpit-dach-speichern'>Dach speichern</button></div>
            {dachMeldung && <p role='alert' className='rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 sm:col-span-4'>{dachMeldung}</p>}
          </form>
        )}
        {offen !== null && c.fassaden[offen] && (
          <form className='mt-3 rounded-2xl border bg-white p-5' style={{ borderColor: AKZENT }} onSubmit={(e) => { e.preventDefault(); uebernehmen() }} data-testid='cockpit-fassade-bearbeiten'>
            <h3 className='text-base font-semibold text-[#1d1d1f]'>{offen === 0 ? 'Hauptfassade (Vorderseite)' : c.fassaden[offen].name || 'Fassade'} erfassen</h3>
            {c.fassaden[offen].erfasst ? (
              <div className='mt-3 space-y-3' data-testid='cockpit-ansicht'>
                <FassadenAnsicht laengeM={c.fassaden[offen].laengeM as number} hoeheM={c.fassaden[offen].hoeheM as number} oeffnungen={oeffnungen} gewaehlt={oeffnungId}
                  onWaehlen={waehleOeffnung} onVerschieben={(id, abstandM) => { const o = oeffnungen.find((x) => x.id === id); if (o) void sichereOeffnung({ ...o, abstandM }) }}
                  onLaenge={() => { feldLaenge.current?.focus(); feldLaenge.current?.select() }} onHoehe={() => { feldHoehe.current?.focus(); feldHoehe.current?.select() }} />
                <div className='flex flex-wrap items-center gap-2'>
                  <button type='button' disabled={laeuft} onClick={() => neu('fenster')} className='h-11 rounded-xl border border-black/15 bg-white px-4 text-sm font-medium hover:bg-black/[0.03] disabled:opacity-50' data-testid='cockpit-fenster-neu'>+ Fenster</button>
                  <button type='button' disabled={laeuft} onClick={() => neu('tuer')} className='h-11 rounded-xl border border-black/15 bg-white px-4 text-sm font-medium hover:bg-black/[0.03] disabled:opacity-50' data-testid='cockpit-tuer-neu'>+ Tür</button>
                  <span className='text-xs text-[#86868b]'>Öffnung antippen zum Ändern, ziehen zum Verschieben. Maß in Rot antippen, um Länge oder Höhe zu ändern.</span>
                </div>
                {oeffnungId && oeffnungen.some((x) => x.id === oeffnungId) && (
                  <div className='grid gap-3 rounded-xl bg-black/[0.03] p-3 sm:grid-cols-5' data-testid='cockpit-oeffnung'>
                    {([['breite', 'Breite (m)'], ['hoehe', 'Höhe (m)'], ['abstand', 'Abstand von links (m)'], ['bruestung', 'Brüstung (m)']] as const).map(([k, name]) => (
                      <label key={k} className='text-sm font-medium text-[#424245]'>{name}<input className={feld} inputMode='decimal' value={oe[k]} onChange={(e) => setOe({ ...oe, [k]: e.target.value })} data-testid={`cockpit-oeffnung-${k}`} /></label>
                    ))}
                    <div className='flex items-end gap-2'>
                      <button type='button' disabled={laeuft} onClick={uebernehmeOeffnung} className='h-12 flex-1 rounded-xl px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-oeffnung-uebernehmen'>Übernehmen</button>
                      <button type='button' disabled={laeuft} onClick={() => void loescheOeffnung()} className='h-12 rounded-xl border border-red-200 px-3 text-sm font-medium text-red-700' data-testid='cockpit-oeffnung-entfernen'>Entfernen</button>
                    </div>
                  </div>
                )}
              </div>
            ) : <p className='mt-2 text-sm text-[#86868b]'>Länge und Höhe eintragen und speichern – dann erscheint hier die Ansicht der Fassade mit Fenstern, Türen und Maßketten.</p>}
            <div className='mt-3 grid gap-3 sm:grid-cols-3'>
              {offen > 0 && <label className='text-sm font-medium text-[#424245] sm:col-span-3'>Bezeichnung<input className={feld} value={eingabe.bezeichnung} onChange={(e) => setEingabe({ ...eingabe, bezeichnung: e.target.value })} placeholder='z. B. Rückseite, Anbau, Giebel Ost' data-testid='cockpit-eingabe-bezeichnung' /></label>}
              <label className='text-sm font-medium text-[#424245]'>Länge (m)<input className={feld} inputMode='decimal' value={eingabe.laenge} onChange={(e) => setEingabe({ ...eingabe, laenge: e.target.value })} placeholder='z. B. 18,40' ref={feldLaenge} data-testid='cockpit-eingabe-laenge' /></label>
              <label className='text-sm font-medium text-[#424245]'>Höhe (m)<input className={feld} inputMode='decimal' value={eingabe.hoehe} onChange={(e) => setEingabe({ ...eingabe, hoehe: e.target.value })} placeholder='z. B. 6,50' ref={feldHoehe} data-testid='cockpit-eingabe-hoehe' /></label>
              <div className='flex items-end gap-2'>
                <button type='submit' disabled={laeuft} className='h-12 flex-1 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-eingabe-speichern'>{laeuft ? 'Speichert …' : 'Speichern'}</button>
                <button type='button' disabled={laeuft} onClick={() => { setOffen(null); setMeldung(''); setEntfernenFrage(false) }} className='h-12 rounded-xl border border-black/15 px-4 text-sm font-medium'>Schließen</button>
              </div>
            </div>
            {meldung && <p role='alert' className='mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800'>{meldung}</p>}
            {offen > 0 && (
              <div className='mt-4 border-t border-black/5 pt-3 text-sm'>
                {entfernenFrage
                  ? <span className='flex flex-wrap items-center gap-2 text-red-800'>Diese Fassade mit ihren Maßen und Balkonen entfernen?<button type='button' disabled={laeuft} onClick={entfernen} className='h-10 rounded-xl bg-red-600 px-4 font-semibold text-white disabled:opacity-50' data-testid='cockpit-eingabe-entfernen-ja'>Ja, entfernen</button><button type='button' onClick={() => setEntfernenFrage(false)} className='h-10 rounded-xl border border-black/15 px-4'>Nein</button></span>
                  : <button type='button' onClick={() => setEntfernenFrage(true)} className='text-red-700 hover:underline' data-testid='cockpit-eingabe-entfernen'>Fassade entfernen</button>}
              </div>
            )}
          </form>
        )}
      </section>

      {c.art !== 'bruecke' && (
        <details className='rounded-2xl border border-black/10 bg-white' data-testid='cockpit-plan'>
          <summary className='cursor-pointer select-none px-5 py-4 text-base font-semibold text-[#1d1d1f]'>Planerkennung <span className='text-sm font-normal text-[#86868b]'>· DXF-Zeichnung lesen und Fassaden übernehmen</span></summary>
          <div className='space-y-3 border-t border-black/5 p-5'>
            <p className='text-sm text-[#424245]'>Die Zeichnung wird in diesem Browser gelesen und nicht hochgeladen. Erkannt werden Umriss, Einheit, Wandhöhe, Dach sowie Fenster und Türen aus den Ansichten. PDF, Foto und Scan werden in Schritt 2 ausgewertet.</p>
            <label className='flex h-12 w-full cursor-pointer items-center justify-center rounded-xl border border-dashed border-black/25 text-sm font-medium hover:bg-black/[0.03] sm:w-auto sm:px-6'>
              DXF-Datei wählen
              <input type='file' accept='.dxf' className='hidden' onChange={(e) => { const f = e.target.files?.[0]; if (f) void planLesen(f); e.target.value = '' }} data-testid='cockpit-plan-datei' />
            </label>
            {planMeldung && <p role='status' className='rounded-xl bg-black/[0.04] p-3 text-sm text-[#1d1d1f]' data-testid='cockpit-plan-meldung'>{planMeldung}</p>}
            {plan && (
              <div className='space-y-3' data-testid='cockpit-plan-ergebnis'>
                <p className='text-sm font-semibold text-[#1d1d1f]'>{plan.name}</p>
                <ul className='divide-y divide-black/5 rounded-xl border border-black/10'>
                  {planPunkte(plan.ergebnis).map((pkt) => (
                    <li key={pkt.id} className='flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm' data-testid='cockpit-plan-punkt'>
                      <span className={`inline-flex w-[92px] shrink-0 justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${PLAN_FARBE[pkt.status]}`}>{PLAN_NAME[pkt.status]}</span>
                      <span className='w-[150px] shrink-0 font-medium text-[#1d1d1f]'>{pkt.name}</span>
                      <span className='min-w-0 flex-1 text-[#424245]'>{pkt.text}</span>
                    </li>
                  ))}
                </ul>
                {plan.ergebnis.ok && (
                  planFrage
                    ? <div className='flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900'>Die vorhandenen Fassaden mit ihren Maßen und Öffnungen werden ersetzt. Fortfahren?<button type='button' disabled={laeuft} onClick={() => void planUebernehmen()} className='h-10 rounded-xl px-4 font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-plan-ersetzen'>Ja, ersetzen</button><button type='button' onClick={() => setPlanFrage(false)} className='h-10 rounded-xl border border-black/15 bg-white px-4'>Nein</button></div>
                    : <button type='button' disabled={laeuft} onClick={() => void planUebernehmen()} className='h-12 rounded-xl px-5 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-plan-uebernehmen'>Erkannte Gebäudedaten übernehmen</button>
                )}
                {meldung && offen === null && <p role='alert' className='rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800'>{meldung}</p>}
              </div>
            )}
          </div>
        </details>
      )}

      <section aria-label='Schritte'>
        <h2 className='mb-2 text-base font-semibold text-[#1d1d1f]'>Schritte</h2>
        <ol className='divide-y divide-black/5 overflow-hidden rounded-2xl border border-black/10 bg-white'>
          {c.schritte.map((s) => (
            <li key={s.nr}>
              <Link href={schrittLink(s.nr)} className='flex min-h-[56px] items-center gap-3 px-4 py-2 hover:bg-black/[0.03]' data-testid='cockpit-schritt'>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.fertig ? 'text-white' : 'border border-black/15 text-[#86868b]'}`} style={s.fertig ? { background: AKZENT } : undefined}>
                  {s.fertig ? <Check className='h-4 w-4' aria-label='erledigt' /> : s.nr}
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block font-medium text-[#1d1d1f]'>{s.name}</span>
                  <span className='block truncate text-xs text-[#86868b]'>{s.stand}</span>
                </span>
                <ArrowRight className='h-4 w-4 shrink-0 text-[#86868b]' aria-hidden='true' />
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </main>
  )
}
