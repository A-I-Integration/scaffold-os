'use client'

import { farbeFuerVariante } from '@/lib/auftrag-termin'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FELD, KNOPF, KNOPF_HAUPT, LABEL } from '@/components/fachtabelle/dicht'
import { monatsRaster } from '@/lib/rwe-terminplan'
import { ANTWORT_TEXT, tageVon, zeitText, type Antwort, type AutoEintrag, type KalenderTermin, type TerminArt } from '@/lib/terminplan'

// ============================================================
// SCAFFOLD OS – Tagesplanung / Terminplan im Stil des Outlook-Kalenders (Tag · Woche · Monat)
// Automatisch eingeblendet: Einsätze laufender Baustellen, Aufgaben, Fahrzeugtermine. Dazu eigene Termine und Termine mit anderen.
// Regeln (wer sieht/ändert was): lib/terminplan.ts · Daten: /api/terminplan
// ============================================================

interface Person { id: string; name: string; rolle: string }
interface Baustelle { id: string; name: string; adresse: string | null; phase: string | null; naechster: string | null }
type Ansicht = 'tag' | 'woche' | 'monat'
type Ebene = 'meine' | 'betrieblich' | 'andere' | 'einsatz' | 'aufgabe' | 'fahrzeug' | 'baustelle' | 'rwe'
interface Ev { farbe?: string; abgesagt?: boolean; key: string; ebene: Ebene; titel: string; von: string; bis: string; vz: string | null; bz: string | null; termin?: KalenderTermin; auto?: AutoEintrag }
interface Entwurf { id?: string; privat: boolean; titel: string; von: string; bis: string; ganztaegig: boolean; von_zeit: string; bis_zeit: string; art: TerminArt; ort: string; beschreibung: string; project_id: string; teilnehmer: string[] }

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const WT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const STUNDE0 = 6, STUNDE1 = 21, ZEILE = 44
const EBENEN: { k: Ebene; label: string; farbe: string; nurBuero?: boolean; nurBau?: boolean }[] = [
  { k: 'meine', label: 'Meine Termine', farbe: '#cfe4ff' }, { k: 'betrieblich', label: 'Betrieblich', farbe: '#ffd9bf' },
  { k: 'baustelle', label: 'Baustellen (Zeitraum)', farbe: '#b9dca0', nurBau: true }, { k: 'einsatz', label: 'Einsätze', farbe: '#d5ecc2' }, { k: 'aufgabe', label: 'Aufgaben', farbe: '#fff3a3' },
  { k: 'fahrzeug', label: 'Fahrzeugtermine', farbe: '#f6d0e3' }, { k: 'rwe', label: 'RWE-Termine', farbe: '#bfe3ea', nurBuero: true }, { k: 'andere', label: 'Termine anderer', farbe: '#e4d8fb', nurBuero: true },
]
const farbeVon = (e: Ebene) => EBENEN.find((x) => x.k === e)!.farbe
const iso = (d: Date) => d.toISOString().slice(0, 10)
const heuteIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const addTage = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d) }
const montag = (s: string) => addTage(s, -((new Date(`${s}T00:00:00Z`).getUTCDay() + 6) % 7))
const deDatum = (s: string | null | undefined) => (s ? s.split('-').reverse().join('.') : '')
const minuten = (z: string) => Number(z.slice(0, 2)) * 60 + Number(z.slice(3, 5))
const leer = (datum: string, zeit?: string): Entwurf => ({ privat: false, titel: '', von: datum, bis: datum, ganztaegig: !zeit, von_zeit: zeit ?? '08:00', bis_zeit: zeit ? `${String(Math.min(23, Number(zeit.slice(0, 2)) + 1)).padStart(2, '0')}:00` : '09:00', art: 'persoenlich', ort: '', beschreibung: '', project_id: '', teilnehmer: [] })

export default function TerminplanSeite() {
  const [ansicht, setAnsicht] = useState<Ansicht>('woche')
  const [fokus, setFokus] = useState(heuteIso())
  const [ebenen, setEbenen] = useState<Ebene[]>(['meine', 'betrieblich', 'baustelle', 'einsatz', 'aufgabe', 'fahrzeug', 'rwe'])
  const [termine, setTermine] = useState<KalenderTermin[]>([])
  const [auto, setAuto] = useState<AutoEintrag[]>([])
  const [personen, setPersonen] = useState<Person[]>([])
  const [baustellen, setBaustellen] = useState<Baustelle[]>([])
  const [ich, setIch] = useState<{ userId: string; rolle: string } | null>(null)
  const [fehler, setFehler] = useState(''); const [meldung, setMeldung] = useState('')
  const [stand, setStand] = useState(0)
  const [entwurf, setEntwurf] = useState<Entwurf | null>(null)
  const [wahlAuto, setWahlAuto] = useState<AutoEintrag | null>(null)
  const [suche, setSuche] = useState('')
  const [arbeitet, setArbeitet] = useState(false)
  const [bemerkung, setBemerkung] = useState('')

  const fokusD = new Date(`${fokus}T00:00:00Z`)
  const jahr = fokusD.getUTCFullYear(), monat = fokusD.getUTCMonth() + 1
  const raster = useMemo(() => monatsRaster(jahr, monat), [jahr, monat])
  const von = raster[0][0].datum, bis = raster[raster.length - 1][6].datum
  const buero = ich ? ['admin', 'disponent'].includes(ich.rolle) : false
  const bau = ich ? ['admin', 'disponent', 'bauleiter'].includes(ich.rolle) : false

  useEffect(() => {
    let aktiv = true
    fetch(`/api/terminplan?von=${von}&bis=${bis}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!aktiv) return
      if (!j.success) { setFehler(j.error || 'Der Terminplan konnte nicht geladen werden.'); return }
      setFehler(''); setTermine(j.termine); setAuto(j.automatisch); setPersonen(j.personen); setBaustellen(j.baustellen); setIch(j.ich)
    }).catch(() => { if (aktiv) setFehler('Der Terminplan konnte nicht geladen werden.') })
    return () => { aktiv = false }
  }, [von, bis, stand])

  const name = (id: string) => personen.find((p) => p.id === id)?.name ?? 'Unbekannt'
  const evs = useMemo<Ev[]>(() => {
    if (!ich) return []
    const liste: Ev[] = []
    for (const t of termine) {
      const meine = t.erstellt_von === ich.userId || t.teilnehmer.includes(ich.userId)
      const ebene: Ebene = t.art === 'betrieblich' ? 'betrieblich' : meine ? 'meine' : 'andere'
      const antw = t.erstellt_von !== ich.userId && t.teilnehmer.includes(ich.userId) ? t.antworten?.[ich.userId] ?? null : undefined
      const fremdPrivat = t.privat === true && !(t.erstellt_von === ich.userId || t.teilnehmer.includes(ich.userId))
      liste.push({ key: t.id, farbe: fremdPrivat ? undefined : farbeFuerVariante(t.variante) ?? undefined, ebene: fremdPrivat ? 'andere' : ebene, titel: antw === null ? `Einladung: ${t.titel}` : t.titel, abgesagt: antw === 'abgesagt', von: t.von, bis: t.bis, vz: t.ganztaegig ? null : t.von_zeit?.slice(0, 5) ?? null, bz: t.ganztaegig ? null : t.bis_zeit?.slice(0, 5) ?? null, termin: t })
    }
    for (const a of auto) liste.push({ key: `${a.quelle}-${a.id}`, ebene: a.quelle, titel: a.titel, von: a.von, bis: a.bis, vz: a.von_zeit?.slice(0, 5) ?? null, bz: a.bis_zeit?.slice(0, 5) ?? null, auto: a })
    return liste.filter((e) => ebenen.includes(e.ebene))
  }, [termine, auto, ich, ebenen])

  const tage = ansicht === 'tag' ? [fokus] : ansicht === 'woche' ? Array.from({ length: 7 }, (_, i) => addTage(montag(fokus), i)) : []
  const titel = ansicht === 'monat' ? `${MONATE[monat - 1]} ${jahr}` : ansicht === 'tag' ? deDatum(fokus) : `${deDatum(tage[0])} – ${deDatum(tage[6])}`
  const schritt = (n: number) => setFokus(ansicht === 'monat' ? iso(new Date(Date.UTC(jahr, monat - 1 + n, 1))) : addTage(fokus, n * (ansicht === 'woche' ? 7 : 1)))
  const evsAm = (tag: string) => evs.filter((e) => e.von <= tag && e.bis >= tag)

  const oeffne = (e: Ev) => { if (e.termin) { const t = e.termin; setWahlAuto(null); setEntwurf({ id: t.id, privat: t.privat === true, titel: t.titel, von: t.von, bis: t.bis, ganztaegig: t.ganztaegig, von_zeit: t.von_zeit?.slice(0, 5) || '08:00', bis_zeit: t.bis_zeit?.slice(0, 5) || '', art: t.art, ort: t.ort || '', beschreibung: t.beschreibung || '', project_id: t.project_id || '', teilnehmer: t.teilnehmer }) } else if (e.auto) { setEntwurf(null); setWahlAuto(e.auto) } }
  const neu = (d: Entwurf) => { setWahlAuto(null); setEntwurf(d) }
  const darfAendern = (id?: string) => { const t = termine.find((x) => x.id === id); return !!t && !!ich && (t.privat ? t.erstellt_von === ich.userId : buero || t.erstellt_von === ich.userId) }

  const post = async (body: Record<string, unknown>, ok: string) => {
    setArbeitet(true); setFehler(''); setMeldung('')
    try {
      const r = await fetch('/api/terminplan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!j.success) { setFehler(j.error || 'Das hat nicht geklappt.'); return false }
      setMeldung(ok); setEntwurf(null); setStand((s) => s + 1); return true
    } finally { setArbeitet(false) }
  }
  const antworten = async (id: string, antwort: Antwort) => { if (await post({ aktion: 'antworten', id, antwort, text: bemerkung }, `Rückmeldung gesendet: ${ANTWORT_TEXT[antwort]}.`)) setBemerkung('') }
  const speichern = () => entwurf && post({ aktion: 'speichern', ...entwurf, project_id: entwurf.project_id || null }, 'Termin gespeichert.')
  const loeschen = async () => { if (entwurf?.id && window.confirm('Diesen Termin löschen?')) await post({ aktion: 'loeschen', id: entwurf.id }, 'Termin gelöscht.') }

  const gefiltert = personen.filter((p) => p.id !== ich?.userId && p.name.toLowerCase().includes(suche.toLowerCase()))
  const klickZeit = (tag: string, ev: React.MouseEvent<HTMLDivElement>) => {
    const y = ev.clientY - ev.currentTarget.getBoundingClientRect().top
    const h = Math.min(STUNDE1 - 1, STUNDE0 + Math.floor(y / ZEILE))
    neu(leer(tag, `${String(h).padStart(2, '0')}:00`))
  }
  const chip = (e: Ev, klein = false) => (
    <button key={e.key} onClick={() => oeffne(e)} className={`block w-full text-left truncate leading-tight px-1 border border-black/10 ${e.abgesagt ? 'line-through opacity-60' : ''} ${klein ? 'text-[11px] mb-0.5' : 'text-[12px]'}`} style={{ background: e.farbe ?? farbeVon(e.ebene) }} title={`${e.titel}${e.vz ? ` · ${e.vz}${e.bz ? `–${e.bz}` : ''}` : ''}`}>{e.vz ? `${e.vz} ` : ''}{e.titel}</button>
  )

  // Zeitraster (Tag/Woche): Ereignisse mit Uhrzeit nebeneinander, wenn sie sich überschneiden
  const block = (tag: string) => {
    const mit = evsAm(tag).filter((e) => e.vz).map((e) => { const s = minuten(e.vz!); const en = e.bz && minuten(e.bz) > s ? minuten(e.bz) : s + 60; return { e, s, en, lane: 0, lanes: 1 } }).sort((a, b) => a.s - b.s)
    const enden: number[] = []
    for (const x of mit) { let l = enden.findIndex((en) => en <= x.s); if (l < 0) { l = enden.length; enden.push(0) } enden[l] = x.en; x.lane = l }
    for (const x of mit) x.lanes = Math.max(...mit.filter((y) => y.s < x.en && y.en > x.s).map((y) => y.lane + 1))
    return mit
  }

  return (
    <div className="flex gap-3 p-3 text-[12.5px]" data-testid="terminplan-seite">
      <aside className="w-[210px] shrink-0 space-y-3">
        <button className={`${KNOPF_HAUPT} w-full`} style={{ background: '#d9622b' }} onClick={() => neu(leer(fokus))} data-testid="terminplan-neu">+ Neuer Termin</button>
        <div className="border bg-white p-2" data-testid="terminplan-minimonat">
          <div className="flex items-center justify-between mb-1"><button className={KNOPF} onClick={() => setFokus(iso(new Date(Date.UTC(jahr, monat - 2, 1))))} aria-label="Vorheriger Monat">‹</button><b>{MONATE[monat - 1]} {jahr}</b><button className={KNOPF} onClick={() => setFokus(iso(new Date(Date.UTC(jahr, monat, 1))))} aria-label="Nächster Monat">›</button></div>
          <div className="grid grid-cols-7 text-center text-[11px]">
            {WT.map((w) => <div key={w} className="text-gray-500">{w[0]}</div>)}
            {raster.flat().map((t) => <button key={t.datum} onClick={() => setFokus(t.datum)} className={`py-0.5 ${t.imMonat ? '' : 'text-gray-400'} ${t.datum === fokus ? 'bg-[#d9622b] text-white' : t.datum === heuteIso() ? 'border border-[#d9622b]' : 'hover:bg-[#f3f5f7]'}`}>{Number(t.datum.slice(8))}</button>)}
          </div>
        </div>
        <details className="border bg-white p-2" data-testid="terminplan-rechte">
          <summary className="cursor-pointer font-semibold">Wer sieht was?</summary>
          <ul className="mt-1 list-disc space-y-1 pl-4 text-[11.5px] text-gray-700">
            <li><b>Chef, Disposition, Büro/kaufm. und Geschäftsführung:</b> sehen alle Termine, Einsätze, Aufgaben, Fahrzeuge, Baustellen und die RWE-Termine und tragen Termine in fremde Kalender ein.</li>
            <li><b>Bauleitung:</b> eigene und eingeladene Termine, Baustellen und Einsätze.</li>
            <li><b>Mitarbeiter und Lager:</b> eigene und eingeladene Termine; Zusagen und Absagen sind möglich.</li>
            <li><b>Privat</b> bleibt privat: andere sehen nur „Privat“ und die Uhrzeit.</li>
          </ul>
        </details>
        <div className="border bg-white p-2 space-y-1" data-testid="terminplan-ebenen">
          <div className="font-semibold">Kalender</div>
          {EBENEN.filter((x) => (!x.nurBuero || buero) && (!x.nurBau || bau)).map((x) => (
            <label key={x.k} className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={ebenen.includes(x.k)} onChange={(e) => setEbenen(e.target.checked ? [...ebenen, x.k] : ebenen.filter((k) => k !== x.k))} /><i className="inline-block w-3 h-3 border" style={{ background: x.farbe }} />{x.label}</label>
          ))}
        </div>
        {bau && (
          <div className="border bg-white p-2 space-y-1" data-testid="terminplan-baustellen">
            <div className="font-semibold">Laufende Baustellen ({baustellen.length})</div>
            <div className="text-[11.5px] text-gray-600">Klick trägt einen Besuch am gewählten Tag ({deDatum(fokus)}) ein.</div>
            <div className="max-h-[260px] overflow-y-auto space-y-0.5">
              {baustellen.map((b) => <button key={b.id} className="block w-full text-left px-1 py-0.5 hover:bg-[#f3f5f7] border-b" onClick={() => neu({ ...leer(fokus), titel: `Baustellenbesuch ${b.name}`, ort: b.adresse || '', project_id: b.id })} data-testid={`terminplan-besuch-${b.id}`}><b className="block truncate">{b.name}</b><span className="text-[11px] text-gray-600">{b.naechster ? `nächster Einsatz ${deDatum(b.naechster)}` : 'kein Einsatz geplant'}</span></button>)}
              {baustellen.length === 0 && <div className="text-gray-600">Keine laufenden Baustellen.</div>}
            </div>
          </div>
        )}
      </aside>

      <main className="flex-1 min-w-0 space-y-2">
        {fehler && <div className="border border-red-300 bg-red-50 px-3 py-2" data-testid="terminplan-fehler">{fehler}</div>}
        {meldung && <div className="border border-green-300 bg-green-50 px-3 py-2">{meldung}</div>}
        <div className="flex flex-wrap items-center gap-2">
          <button className={KNOPF} onClick={() => setFokus(heuteIso())}>Heute</button>
          <button className={KNOPF} onClick={() => schritt(-1)} aria-label="Zurück">‹</button>
          <button className={KNOPF} onClick={() => schritt(1)} aria-label="Weiter">›</button>
          <div className="font-semibold text-[15px]" data-testid="terminplan-titel-zeitraum">{titel}</div>
          <div className="ml-auto flex gap-1">{(['tag', 'woche', 'monat'] as const).map((a) => <button key={a} className={`${KNOPF} ${ansicht === a ? 'font-semibold bg-[#e9ecef]' : ''}`} onClick={() => setAnsicht(a)} data-testid={`terminplan-ansicht-${a}`}>{a === 'tag' ? 'Tag' : a === 'woche' ? 'Woche' : 'Monat'}</button>)}</div>
        </div>

        {ansicht === 'monat' && (
          <div className="grid grid-cols-7 border-l border-t bg-white" data-testid="terminplan-kalender">
            {WT.map((w) => <div key={w} className="border-r border-b px-1 py-0.5 text-center font-semibold bg-[#f3f5f7]">{w}</div>)}
            {raster.flat().map((t) => {
              const liste = evsAm(t.datum)
              return (
                <div key={t.datum} className={`border-r border-b min-h-[92px] p-0.5 ${t.imMonat ? '' : 'bg-[#f7f8f9] text-gray-400'} ${t.datum === heuteIso() ? 'outline outline-2 outline-[#d9622b] -outline-offset-2' : ''}`} data-testid={`terminplan-tag-${t.datum}`}>
                  <button className="block w-full text-right text-[11px] hover:underline" onClick={() => neu(leer(t.datum))} title="Termin an diesem Tag eintragen">{Number(t.datum.slice(8))}</button>
                  {liste.slice(0, 4).map((e) => chip(e, true))}
                  {liste.length > 4 && <button className="text-[11px] text-gray-600 underline" onClick={() => { setFokus(t.datum); setAnsicht('tag') }}>+{liste.length - 4} weitere</button>}
                </div>)
            })}
          </div>
        )}

        {ansicht !== 'monat' && (
          <div className="border bg-white overflow-x-auto" data-testid="terminplan-zeitraster">
            <div className="grid" style={{ gridTemplateColumns: `48px repeat(${tage.length}, minmax(110px, 1fr))` }}>
              <div className="border-b" />
              {tage.map((t, i) => <button key={t} onClick={() => { setFokus(t); setAnsicht('tag') }} className={`border-b border-l px-1 py-1 text-center ${t === heuteIso() ? 'text-[#d9622b] font-semibold' : ''}`}>{WT[(new Date(`${t}T00:00:00Z`).getUTCDay() + 6) % 7]} {Number(t.slice(8))}.{Number(t.slice(5, 7))}.{i < 0 ? '' : ''}</button>)}
              <div className="border-b text-[10.5px] text-gray-500 px-1 py-1">ganztägig</div>
              {tage.map((t) => <div key={t} className="border-b border-l p-0.5 min-h-[28px]" data-testid={`terminplan-ganztag-${t}`}>{evsAm(t).filter((e) => !e.vz).map((e) => chip(e, true))}</div>)}
              <div>{Array.from({ length: STUNDE1 - STUNDE0 }, (_, i) => <div key={i} className="text-[10.5px] text-gray-500 text-right pr-1 border-t" style={{ height: ZEILE }}>{String(STUNDE0 + i).padStart(2, '0')}:00</div>)}</div>
              {tage.map((t) => (
                <div key={t} className="relative border-l cursor-pointer" style={{ height: (STUNDE1 - STUNDE0) * ZEILE }} onClick={(ev) => { if (ev.target === ev.currentTarget) klickZeit(t, ev) }} data-testid={`terminplan-spalte-${t}`}>
                  {Array.from({ length: STUNDE1 - STUNDE0 }, (_, i) => <div key={i} className="absolute left-0 right-0 border-t border-gray-100 pointer-events-none" style={{ top: i * ZEILE }} />)}
                  {block(t).map(({ e, s, en, lane, lanes }) => {
                    const top = Math.max(0, (s - STUNDE0 * 60) / 60 * ZEILE), h = Math.max(20, (Math.min(en, STUNDE1 * 60) - Math.max(s, STUNDE0 * 60)) / 60 * ZEILE - 1)
                    return <div key={e.key} className="absolute px-0.5" style={{ top, height: h, left: `${(lane / lanes) * 100}%`, width: `${100 / lanes}%` }}><button onClick={() => oeffne(e)} className={`w-full h-full text-left overflow-hidden text-[11.5px] leading-tight px-1 border border-black/10 ${e.abgesagt ? 'line-through opacity-60' : ''}`} style={{ background: e.farbe ?? farbeVon(e.ebene) }} title={e.titel}><b>{e.vz}</b> {e.titel}</button></div>
                  })}
                </div>))}
            </div>
          </div>
        )}

        {wahlAuto && (
          <div className="border bg-white p-3 space-y-1" data-testid="terminplan-auto-detail">
            <div className="flex items-center gap-2"><b>{wahlAuto.titel}</b><button className={`${KNOPF} ml-auto`} onClick={() => setWahlAuto(null)}>Schließen</button></div>
            <div>{deDatum(wahlAuto.von)}{wahlAuto.von_zeit ? ` · ${wahlAuto.von_zeit.slice(0, 5)}${wahlAuto.bis_zeit ? `–${wahlAuto.bis_zeit.slice(0, 5)}` : ''}` : ''}{wahlAuto.ort ? ` · ${wahlAuto.ort}` : ''}</div>
            <div className="text-[12px] text-gray-600">Dieser Eintrag kommt automatisch aus {wahlAuto.quelle === 'einsatz' || wahlAuto.quelle === 'baustelle' ? 'der Disposition' : wahlAuto.quelle === 'aufgabe' ? 'den Aufgaben' : wahlAuto.quelle === 'rwe' ? 'dem RWE-Terminplan' : 'den Prüfungen & Fristen'} und wird dort geändert.</div>
            <Link href={wahlAuto.link} className={`${KNOPF} inline-flex items-center`}>Dort öffnen</Link>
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
              {entwurf.art !== 'betrieblich' && <label className={`${LABEL} justify-end`}><span title="Nur du und die Eingeladenen sehen den Inhalt; alle anderen sehen nur „Privat“ und die Zeit."><input type="checkbox" checked={entwurf.privat} onChange={(e) => setEntwurf({ ...entwurf, privat: e.target.checked })} data-testid="terminplan-privat" /> privat</span></label>}
              {buero && <label className={LABEL}>Art<select className={FELD} value={entwurf.art} onChange={(e) => setEntwurf({ ...entwurf, art: e.target.value as TerminArt, privat: e.target.value === 'betrieblich' ? false : entwurf.privat })} data-testid="terminplan-art"><option value="persoenlich">Persönlich</option><option value="betrieblich">Betrieblich</option></select></label>}
              <label className={`${LABEL} col-span-2 md:col-span-4`}>Beschreibung<textarea className={`${FELD} h-[56px] py-1`} value={entwurf.beschreibung} onChange={(e) => setEntwurf({ ...entwurf, beschreibung: e.target.value })} /></label>
            </div>
            <div className="space-y-1" data-testid="terminplan-teilnehmer">
              <div className="font-semibold text-[12px]">Personen hinzufügen</div>
              <div className="flex flex-wrap gap-1">{entwurf.teilnehmer.map((id) => <button key={id} className="px-1.5 border bg-[#ffe9d9]" onClick={() => setEntwurf({ ...entwurf, teilnehmer: entwurf.teilnehmer.filter((x) => x !== id) })} title="Entfernen">{name(id)} ✕</button>)}{entwurf.teilnehmer.length === 0 && <span className="text-gray-600">Noch niemand hinzugefügt.</span>}</div>
              <input className={FELD} placeholder="Person suchen" value={suche} onChange={(e) => setSuche(e.target.value)} />
              <div className="flex flex-wrap gap-1 max-h-[96px] overflow-y-auto">{gefiltert.filter((p) => !entwurf.teilnehmer.includes(p.id)).map((p) => <button key={p.id} className={KNOPF} onClick={() => setEntwurf({ ...entwurf, teilnehmer: [...entwurf.teilnehmer, p.id] })}>+ {p.name}</button>)}</div>
            </div>
            {entwurf.id && ich && (() => {
              const t = termine.find((x) => x.id === entwurf.id)
              if (!t) return null
              const meine = t.teilnehmer.includes(ich.userId) && t.erstellt_von !== ich.userId
              return (
                <div className="space-y-1" data-testid="terminplan-antworten">
                  {meine && <input className={FELD} placeholder="Bemerkung oder Wunschzeit (z. B. „lieber 14 Uhr“)" value={bemerkung} onChange={(e) => setBemerkung(e.target.value)} data-testid="terminplan-bemerkung" />}
                  {meine && <div className="flex flex-wrap items-center gap-1"><span className="font-semibold text-[12px]">Deine Antwort:</span>{(['zugesagt', 'vorbehalt', 'abgesagt', 'andere_zeit'] as const).map((a) => <button key={a} disabled={arbeitet} className={`${KNOPF} ${t.antworten?.[ich.userId] === a ? 'font-semibold bg-[#ffe9d9]' : ''}`} onClick={() => antworten(t.id, a)} data-testid={`terminplan-antwort-${a}`}>{ANTWORT_TEXT[a]}</button>)}</div>}
                  {t.teilnehmer.length > 0 && <div className="text-[11.5px] text-gray-700">Rückmeldungen: {t.teilnehmer.map((id) => `${name(id)} – ${t.antworten?.[id] ? ANTWORT_TEXT[t.antworten[id]] : 'offen'}${t.antwortTexte?.[id] ? ` („${t.antwortTexte[id]}“)` : ''}`).join(' · ')}</div>}
                </div>)
            })()}
            {entwurf.id && <div className="text-[11.5px] text-gray-600">Angelegt von {name(termine.find((t) => t.id === entwurf.id)?.erstellt_von || '')} · {zeitText({ ganztaegig: entwurf.ganztaegig, von_zeit: entwurf.von_zeit, bis_zeit: entwurf.bis_zeit || null })}{tageVon(entwurf).length > 1 ? ` · ${tageVon(entwurf).length} Tage` : ''}</div>}
            <div className="flex gap-2">
              <button className={KNOPF_HAUPT} style={{ background: '#d9622b' }} disabled={arbeitet || (!!entwurf.id && !darfAendern(entwurf.id))} onClick={speichern} data-testid="terminplan-speichern">Speichern</button>
              <button className={KNOPF} onClick={() => setEntwurf(null)}>Abbrechen</button>
              {entwurf.id && darfAendern(entwurf.id) && <button className={`${KNOPF} ml-auto`} onClick={loeschen}>Löschen</button>}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
