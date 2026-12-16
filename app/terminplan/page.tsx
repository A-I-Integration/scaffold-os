'use client'

import { useEffect, useMemo, useState } from 'react'
import { FELD, KNOPF, KNOPF_HAUPT, LABEL, Seitenkopf } from '@/components/fachtabelle/dicht'
import { monatsRaster } from '@/lib/rwe-terminplan'
import { tageVon, zeitText, type KalenderTermin, type TerminArt } from '@/lib/terminplan'

// ============================================================
// SCAFFOLD OS – Terminplan: Meine Termine · Alle Termine (Büro) · Betrieblich · Baustellen
// Regeln (wer sieht/ändert was): lib/terminplan.ts · Daten: /api/terminplan
// ============================================================

interface Person { id: string; name: string; rolle: string }
interface Baustelle { id: string; name: string; adresse: string | null; phase: string | null; naechster: string | null }
interface Einsatz { id: string; project_id: string; datum: string; art: string; start_zeit: string | null; ende_zeit: string | null; titel?: string }
type Bereich = 'meine' | 'alle' | 'betrieblich' | 'baustellen'
interface Entwurf { id?: string; titel: string; von: string; bis: string; ganztaegig: boolean; von_zeit: string; bis_zeit: string; art: TerminArt; ort: string; beschreibung: string; project_id: string; teilnehmer: string[] }

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const deDatum = (iso: string | null | undefined) => (iso ? iso.split('-').reverse().join('.') : '')
const heuteIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const leer = (datum: string): Entwurf => ({ titel: '', von: datum, bis: datum, ganztaegig: true, von_zeit: '08:00', bis_zeit: '09:00', art: 'persoenlich', ort: '', beschreibung: '', project_id: '', teilnehmer: [] })
const FARBE = { persoenlich: '#cfe4ff', betrieblich: '#ffd9bf', einsatz: '#e3e7ec' } as const

export default function TerminplanSeite() {
  const jetzt = new Date()
  const [bereich, setBereich] = useState<Bereich>('meine')
  const [jahr, setJahr] = useState(jetzt.getFullYear()); const [monat, setMonat] = useState(jetzt.getMonth() + 1)
  const [termine, setTermine] = useState<KalenderTermin[]>([])
  const [personen, setPersonen] = useState<Person[]>([])
  const [baustellen, setBaustellen] = useState<Baustelle[]>([])
  const [einsaetze, setEinsaetze] = useState<Einsatz[]>([])
  const [ich, setIch] = useState<{ userId: string; rolle: string } | null>(null)
  const [fehler, setFehler] = useState(''); const [meldung, setMeldung] = useState('')
  const [stand, setStand] = useState(0)
  const [entwurf, setEntwurf] = useState<Entwurf | null>(null)
  const [suche, setSuche] = useState('')
  const [besuchDatum, setBesuchDatum] = useState(heuteIso())
  const [arbeitet, setArbeitet] = useState(false)

  const raster = useMemo(() => monatsRaster(jahr, monat), [jahr, monat])
  const von = raster[0][0].datum, bis = raster[raster.length - 1][6].datum
  const buero = ich ? ['admin', 'disponent'].includes(ich.rolle) : false
  const bau = ich ? ['admin', 'disponent', 'bauleiter'].includes(ich.rolle) : false

  useEffect(() => {
    let aktiv = true
    fetch(`/api/terminplan?von=${von}&bis=${bis}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!aktiv) return
      if (!j.success) { setFehler(j.error || 'Der Terminplan konnte nicht geladen werden.'); return }
      setFehler(''); setTermine(j.termine); setPersonen(j.personen); setBaustellen(j.baustellen); setEinsaetze(j.einsaetze); setIch(j.ich)
    }).catch(() => { if (aktiv) setFehler('Der Terminplan konnte nicht geladen werden.') })
    return () => { aktiv = false }
  }, [von, bis, stand])

  const name = (id: string) => personen.find((p) => p.id === id)?.name ?? 'Unbekannt'
  const bauName = (id: string | null) => baustellen.find((b) => b.id === id)?.name
  const sichtbar = useMemo(() => {
    if (!ich) return []
    if (bereich === 'alle') return termine
    if (bereich === 'betrieblich') return termine.filter((t) => t.art === 'betrieblich')
    return termine.filter((t) => t.erstellt_von === ich.userId || t.teilnehmer.includes(ich.userId))
  }, [termine, bereich, ich])
  const proTag = useMemo(() => {
    const m = new Map<string, { id: string; titel: string; art: 'persoenlich' | 'betrieblich' | 'einsatz'; zeit: string; termin?: KalenderTermin }[]>()
    const add = (tag: string, x: { id: string; titel: string; art: 'persoenlich' | 'betrieblich' | 'einsatz'; zeit: string; termin?: KalenderTermin }) => m.set(tag, [...(m.get(tag) || []), x])
    for (const t of sichtbar) for (const tag of tageVon(t)) add(tag, { id: t.id, titel: t.titel, art: t.art, zeit: zeitText(t), termin: t })
    if (bereich === 'alle') for (const e of einsaetze) add(e.datum, { id: e.id, titel: `${e.titel ?? 'Baustelle'} (${e.art})`, art: 'einsatz', zeit: e.start_zeit ? e.start_zeit.slice(0, 5) : '' })
    return m
  }, [sichtbar, einsaetze, bereich])

  const blaettern = (d: number) => { const n = monat + d; if (n < 1) { setMonat(12); setJahr(jahr - 1) } else if (n > 12) { setMonat(1); setJahr(jahr + 1) } else setMonat(n) }
  const bearbeiten = (t: KalenderTermin) => setEntwurf({ id: t.id, titel: t.titel, von: t.von, bis: t.bis, ganztaegig: t.ganztaegig, von_zeit: t.von_zeit?.slice(0, 5) || '08:00', bis_zeit: t.bis_zeit?.slice(0, 5) || '', art: t.art, ort: t.ort || '', beschreibung: t.beschreibung || '', project_id: t.project_id || '', teilnehmer: t.teilnehmer })
  const darfAendern = (t: KalenderTermin) => !!ich && (buero || t.erstellt_von === ich.userId)

  const post = async (body: Record<string, unknown>, ok: string) => {
    setArbeitet(true); setFehler(''); setMeldung('')
    try {
      const r = await fetch('/api/terminplan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!j.success) { setFehler(j.error || 'Das hat nicht geklappt.'); return false }
      setMeldung(ok); setEntwurf(null); setStand((s) => s + 1); return true
    } finally { setArbeitet(false) }
  }
  const speichern = () => entwurf && post({ aktion: 'speichern', ...entwurf, project_id: entwurf.project_id || null }, 'Termin gespeichert.')
  const loeschen = async () => { if (entwurf?.id && window.confirm('Diesen Termin löschen?')) await post({ aktion: 'loeschen', id: entwurf.id }, 'Termin gelöscht.') }

  const tabs: [Bereich, string][] = [['meine', 'Meine Termine'], ...(buero ? [['alle', 'Alle Termine'] as [Bereich, string]] : []), ['betrieblich', 'Betrieblich'], ...(bau ? [['baustellen', 'Baustellen'] as [Bereich, string]] : [])]
  const gefilterte = personen.filter((p) => p.id !== ich?.userId && p.name.toLowerCase().includes(suche.toLowerCase()))

  return (
    <div className="p-4 space-y-3 text-[12.5px]" data-testid="terminplan-seite">
      <Seitenkopf titel="Terminplan" hinweis="Eigene Termine, alle Termine im Betrieb und betriebliche Termine mit Teilnehmern. Laufende Baustellen lassen sich direkt eintragen." />
      {fehler && <div className="border border-red-300 bg-red-50 px-3 py-2" data-testid="terminplan-fehler">{fehler}</div>}
      {meldung && <div className="border border-green-300 bg-green-50 px-3 py-2">{meldung}</div>}
      <div className="flex flex-wrap gap-2 items-center">
        {tabs.map(([k, l]) => <button key={k} className={`${KNOPF} ${bereich === k ? 'font-semibold bg-[#e9ecef]' : ''}`} onClick={() => setBereich(k)} data-testid={`terminplan-tab-${k}`}>{l}</button>)}
        {bereich !== 'baustellen' && <button className={KNOPF_HAUPT} style={{ background: '#d9622b' }} onClick={() => setEntwurf({ ...leer(heuteIso()), art: bereich === 'betrieblich' && buero ? 'betrieblich' : 'persoenlich' })} data-testid="terminplan-neu">+ Neuer Termin</button>}
      </div>

      {bereich === 'baustellen' && (
        <div className="border bg-white p-3 space-y-2" data-testid="terminplan-baustellen">
          <div className="flex flex-wrap items-center gap-2">
            <label className={LABEL}>Datum für den Besuch<input type="date" className={FELD} value={besuchDatum} onChange={(e) => setBesuchDatum(e.target.value)} data-testid="terminplan-besuchdatum" /></label>
            <span className="text-gray-600 text-[12px] self-end pb-1">Angenommene und laufende Baustellen: {baustellen.length}</span>
          </div>
          {baustellen.length === 0 && <div className="text-gray-600">Keine laufenden Baustellen.</div>}
          <table className="w-full border-collapse"><tbody>
            {baustellen.map((b) => (
              <tr key={b.id} className="border-t">
                <td className="p-1"><b>{b.name}</b><div className="text-[11.5px] text-gray-600">{b.adresse || ''}</div></td>
                <td className="p-1 text-gray-600">{b.naechster ? `nächster Einsatz ${deDatum(b.naechster)}` : 'kein Einsatz geplant'}</td>
                <td className="p-1 text-right"><button className={KNOPF} disabled={!besuchDatum} onClick={() => setEntwurf({ ...leer(besuchDatum), titel: `Baustellenbesuch ${b.name}`, ort: b.adresse || '', project_id: b.id })} data-testid={`terminplan-besuch-${b.id}`}>Eintragen am {deDatum(besuchDatum)}</button></td>
              </tr>))}
          </tbody></table>
        </div>
      )}

      {bereich !== 'baustellen' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <button className={KNOPF} onClick={() => blaettern(-1)} aria-label="Vorheriger Monat">‹</button>
            <div className="font-semibold w-36 text-center" data-testid="terminplan-monat">{MONATE[monat - 1]} {jahr}</div>
            <button className={KNOPF} onClick={() => blaettern(1)} aria-label="Nächster Monat">›</button>
            <button className={KNOPF} onClick={() => { setJahr(jetzt.getFullYear()); setMonat(jetzt.getMonth() + 1) }}>Heute</button>
            <div className="ml-auto flex gap-3 text-[11.5px]">
              <span><i className="inline-block w-3 h-3 border mr-1" style={{ background: FARBE.persoenlich }} />Persönlich</span>
              <span><i className="inline-block w-3 h-3 border mr-1" style={{ background: FARBE.betrieblich }} />Betrieblich</span>
              {bereich === 'alle' && <span><i className="inline-block w-3 h-3 border mr-1" style={{ background: FARBE.einsatz }} />Einsatz (Disposition)</span>}
            </div>
          </div>
          <div className="grid grid-cols-7 border-l border-t bg-white" data-testid="terminplan-kalender">
            {WOCHENTAGE.map((w) => <div key={w} className="border-r border-b px-1 py-0.5 text-center font-semibold bg-[#f3f5f7]">{w}</div>)}
            {raster.flat().map((tag) => {
              const liste = proTag.get(tag.datum) || []
              return (
                <div key={tag.datum} className={`border-r border-b min-h-[84px] p-0.5 ${tag.imMonat ? '' : 'bg-[#f7f8f9] text-gray-400'} ${tag.datum === heuteIso() ? 'outline outline-2 outline-[#d9622b] -outline-offset-2' : ''}`} data-testid={`terminplan-tag-${tag.datum}`}>
                  <button className="block w-full text-right text-[11px] hover:underline" onClick={() => setEntwurf({ ...leer(tag.datum), art: bereich === 'betrieblich' && buero ? 'betrieblich' : 'persoenlich' })} title="Termin an diesem Tag eintragen">{Number(tag.datum.slice(8))}</button>
                  {liste.slice(0, 4).map((x) => x.termin
                    ? <button key={x.id + tag.datum} onClick={() => bearbeiten(x.termin!)} className="block w-full text-left truncate text-[11px] leading-tight px-1 mb-0.5 border border-black/10" style={{ background: FARBE[x.art] }} title={`${x.titel} · ${x.zeit}`}>{x.zeit !== 'ganztägig' ? `${x.zeit.slice(0, 5)} ` : ''}{x.titel}</button>
                    : <div key={x.id} className="truncate text-[11px] leading-tight px-1 mb-0.5 border border-black/10" style={{ background: FARBE.einsatz }} title={x.titel}>{x.titel}</div>)}
                  {liste.length > 4 && <div className="text-[11px] text-gray-600">+{liste.length - 4} weitere</div>}
                </div>)
            })}
          </div>
        </div>
      )}

      {entwurf && (
        <div className="border bg-white p-3 space-y-2" data-testid="terminplan-formular">
          <div className="font-semibold">{entwurf.id ? 'Termin bearbeiten' : 'Neuer Termin'}</div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <label className={`${LABEL} col-span-2 md:col-span-4`}>Titel<input className={FELD} value={entwurf.titel} onChange={(e) => setEntwurf({ ...entwurf, titel: e.target.value })} data-testid="terminplan-titel" /></label>
            <label className={LABEL}>Von<input type="date" className={FELD} value={entwurf.von} onChange={(e) => setEntwurf({ ...entwurf, von: e.target.value, bis: entwurf.bis < e.target.value ? e.target.value : entwurf.bis })} /></label>
            <label className={LABEL}>Bis<input type="date" className={FELD} value={entwurf.bis} min={entwurf.von} onChange={(e) => setEntwurf({ ...entwurf, bis: e.target.value })} /></label>
            <label className={`${LABEL} justify-end`}><span><input type="checkbox" checked={entwurf.ganztaegig} onChange={(e) => setEntwurf({ ...entwurf, ganztaegig: e.target.checked })} /> ganztägig</span></label>
            {!entwurf.ganztaegig && <>
              <label className={LABEL}>Beginn<input type="time" className={FELD} value={entwurf.von_zeit} onChange={(e) => setEntwurf({ ...entwurf, von_zeit: e.target.value })} /></label>
              <label className={LABEL}>Ende<input type="time" className={FELD} value={entwurf.bis_zeit} onChange={(e) => setEntwurf({ ...entwurf, bis_zeit: e.target.value })} /></label>
            </>}
            <label className={`${LABEL} col-span-2`}>Ort<input className={FELD} value={entwurf.ort} onChange={(e) => setEntwurf({ ...entwurf, ort: e.target.value })} /></label>
            {bau && <label className={`${LABEL} col-span-2`}>Baustelle (optional)<select className={FELD} value={entwurf.project_id} onChange={(e) => setEntwurf({ ...entwurf, project_id: e.target.value })}><option value="">Keine</option>{baustellen.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
            {buero && <label className={LABEL}>Art<select className={FELD} value={entwurf.art} onChange={(e) => setEntwurf({ ...entwurf, art: e.target.value as TerminArt })} data-testid="terminplan-art"><option value="persoenlich">Persönlich</option><option value="betrieblich">Betrieblich</option></select></label>}
            <label className={`${LABEL} col-span-2 md:col-span-4`}>Beschreibung<textarea className={`${FELD} h-[56px] py-1`} value={entwurf.beschreibung} onChange={(e) => setEntwurf({ ...entwurf, beschreibung: e.target.value })} /></label>
          </div>
          {buero && entwurf.art === 'betrieblich' && (
            <div className="space-y-1" data-testid="terminplan-teilnehmer">
              <div className="font-semibold text-[12px]">Teilnehmer hinzufügen</div>
              <div className="flex flex-wrap gap-1">{entwurf.teilnehmer.map((id) => <button key={id} className="px-1.5 border bg-[#ffe9d9]" onClick={() => setEntwurf({ ...entwurf, teilnehmer: entwurf.teilnehmer.filter((x) => x !== id) })} title="Entfernen">{name(id)} ✕</button>)}{entwurf.teilnehmer.length === 0 && <span className="text-gray-600">Noch niemand hinzugefügt.</span>}</div>
              <input className={FELD} placeholder="Person suchen" value={suche} onChange={(e) => setSuche(e.target.value)} />
              <div className="flex flex-wrap gap-1 max-h-[96px] overflow-y-auto">{gefilterte.filter((p) => !entwurf.teilnehmer.includes(p.id)).map((p) => <button key={p.id} className={KNOPF} onClick={() => setEntwurf({ ...entwurf, teilnehmer: [...entwurf.teilnehmer, p.id] })}>+ {p.name}</button>)}</div>
            </div>
          )}
          {entwurf.id && <div className="text-[11.5px] text-gray-600">{bauName(entwurf.project_id || null) ? `Baustelle: ${bauName(entwurf.project_id)} · ` : ''}Angelegt von {name(termine.find((t) => t.id === entwurf.id)?.erstellt_von || '')}</div>}
          <div className="flex gap-2">
            <button className={KNOPF_HAUPT} style={{ background: '#d9622b' }} disabled={arbeitet || (!!entwurf.id && !termine.some((t) => t.id === entwurf.id && darfAendern(t)))} onClick={speichern} data-testid="terminplan-speichern">Speichern</button>
            <button className={KNOPF} onClick={() => setEntwurf(null)}>Abbrechen</button>
            {entwurf.id && termine.some((t) => t.id === entwurf.id && darfAendern(t)) && <button className={`${KNOPF} ml-auto`} onClick={loeschen}>Löschen</button>}
          </div>
        </div>
      )}
    </div>
  )
}
