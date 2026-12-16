'use client'

import { useMemo, useState } from 'react'
import { FELD, KNOPF, KNOPF_HAUPT, LABEL } from '@/components/fachtabelle/dicht'
import {
  TERMIN_FELD_LABEL, TERMIN_STATUS_LABEL, leseTerminplan, monatsRaster, terminTage, terminplanDateiAus,
  type Termin, type TerminFeld, type TerminMitMarke, type TerminStatus,
} from '@/lib/rwe-terminplan'

// RWE-Terminplan: Datei einlesen, Änderungen prüfen, Termine im eigenen Kalender sehen.
export interface TerminZeile extends Termin { id: string; einsatz_id: string | null }
export interface Pruefung { id: string; lfd_nr: number; art: 'neu' | 'geaendert' | 'entfallen'; felder: TerminFeld[]; alt: Termin | null; neu: TerminMitMarke | null; markiert: boolean }

const FARBE: Record<string, string> = { puenktlich: '#d5ecc2', von_rwe_verschoben: '#fff3a3', vom_geruestbauer_verschoben: '#f6b8b8', leer: '#e3e7ec' }
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const ART_LABEL = { neu: 'Neuer Termin', geaendert: 'Geändert', entfallen: 'Nicht mehr in der Datei' } as const
const deDatum = (iso: string | null | undefined) => (iso ? iso.split('-').reverse().join('.') : '')
const kurz = (t: Pick<Termin, 'kraftwerk' | 'massnahme' | 'bezeichnung' | 'lfd_nr'>) => [t.kraftwerk, t.massnahme || t.bezeichnung].filter(Boolean).join(' · ') || `Termin ${t.lfd_nr}`
const feldWert = (t: Termin | null, f: TerminFeld) => {
  if (!t) return ''
  const v = t[f]
  if (v === null || v === undefined || v === '') return '–'
  if (f === 'status') return TERMIN_STATUS_LABEL[v as TerminStatus]
  if (f.startsWith('aufbau') || f === 'nutzerfreigabe') return deDatum(String(v))
  return String(v).replace('.', f === 'tage' || f === 'ist_tage' ? ',' : '.')
}

interface Props {
  termine: TerminZeile[]
  pruefungen: Pruefung[]
  bereit: boolean
  aufruf: (body: Record<string, unknown>) => Promise<any>
  neuLaden: () => Promise<void>
  onFehler: (m: string) => void
  onMeldung: (m: string) => void
  onEinsatzAnlegen: (t: TerminZeile) => void
  onEinsatzOeffnen: (einsatzId: string) => void
}

export default function Terminplan({ termine, pruefungen, bereit, aufruf, neuLaden, onFehler, onMeldung, onEinsatzAnlegen, onEinsatzOeffnen }: Props) {
  const heute = new Date()
  const [ansicht, setAnsicht] = useState<'kalender' | 'liste' | 'pruefen'>('kalender')
  const [jahr, setJahr] = useState(heute.getFullYear()); const [monat, setMonat] = useState(heute.getMonth() + 1)
  const [wahl, setWahl] = useState<TerminZeile | null>(null)
  const [datei, setDatei] = useState<{ name: string; termine: TerminMitMarke[]; stand: string | null; warnungen: string[] } | null>(null)
  const [arbeitet, setArbeitet] = useState(false)
  const [ueberAblage, setUeberAblage] = useState(false)

  const raster = useMemo(() => monatsRaster(jahr, monat), [jahr, monat])
  const proTag = useMemo(() => {
    const m = new Map<string, TerminZeile[]>()
    for (const t of termine) for (const d of terminTage(t)) m.set(d, [...(m.get(d) || []), t])
    return m
  }, [termine])
  const heuteIso = new Date(heute.getTime() - heute.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  const blaettern = (d: number) => { const n = monat + d; if (n < 1) { setMonat(12); setJahr(jahr - 1) } else if (n > 12) { setMonat(1); setJahr(jahr + 1) } else setMonat(n) }

  const dateiWaehlen = async (f: File | undefined) => {
    if (!f) return; onFehler(''); setDatei(null)
    try {
      const X = await import('xlsx')
      const wb = X.read(await f.arrayBuffer(), { cellStyles: true })
      const name = wb.SheetNames.find((n) => /gerüstbauaktivit/i.test(n)) || wb.SheetNames[0]
      const r = leseTerminplan(wb.Sheets[name])
      if (!r.termine.length) throw new Error('In der Datei wurden keine Termine gefunden.')
      setDatei({ name: f.name, termine: r.termine, stand: r.stand, warnungen: r.warnungen })
    } catch (e) { onFehler(e instanceof Error ? `Datei konnte nicht gelesen werden: ${e.message}` : 'Datei konnte nicht gelesen werden.') }
  }
  // Datei per Drag & Drop (oder Einfügen) ablegen – gleicher Weg wie die Dateiauswahl
  const abgelegt = (dateien: FileList | File[] | null | undefined) => {
    const liste = Array.from(dateien ?? [])
    const w = terminplanDateiAus(liste)
    if (!w.ok) { onFehler(w.meldung); return }
    void dateiWaehlen(liste[w.index])
  }
  const einspielen = async () => {
    if (!datei) return; setArbeitet(true); onFehler('')
    try {
      const j = await aufruf({ aktion: 'terminplan_einspielen', termine: datei.termine, stand: datei.stand })
      onMeldung(j.erstimport
        ? `${j.neu} Termine wurden in den Kalender übernommen.`
        : `Terminplan verglichen: ${j.neu} neu, ${j.geaendert} geändert, ${j.entfallen} nicht mehr in der Datei, ${j.unveraendert} unverändert${j.uebersprungen ? `, ${j.uebersprungen} schon bekannt` : ''}. Der Kalender ändert sich erst, wenn du die Änderungen unter „Zu prüfen“ übernimmst.`)
      setDatei(null); await neuLaden(); if (!j.erstimport && j.neu + j.geaendert + j.entfallen > 0) setAnsicht('pruefen')
    } catch (e) { onFehler(e instanceof Error ? e.message : 'Einspielen fehlgeschlagen.') } finally { setArbeitet(false) }
  }
  const entscheiden = async (ids: string[], entscheidung: 'uebernehmen' | 'ablehnen') => {
    setArbeitet(true); onFehler('')
    try { await aufruf({ aktion: 'pruefung_entscheiden', ids, entscheidung }); await neuLaden(); setWahl(null) } catch (e) { onFehler(e instanceof Error ? e.message : 'Fehler') } finally { setArbeitet(false) }
  }
  const speichern = async () => {
    if (!wahl) return
    try {
      await aufruf({ aktion: 'termin_speichern', id: wahl.id, aufbau_start: wahl.aufbau_start, aufbau_ende: wahl.aufbau_ende, status: wahl.status, bemerkung: wahl.bemerkung })
      onMeldung('Termin gespeichert. Beim nächsten Einspielen der Datei erscheint eine Abweichung zu RWE unter „Zu prüfen“.'); await neuLaden()
    } catch (e) { onFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  const loeschen = async () => {
    if (!wahl || !window.confirm('Diesen Termin aus dem Kalender entfernen?')) return
    try { await aufruf({ aktion: 'termin_loeschen', id: wahl.id }); setWahl(null); await neuLaden() } catch (e) { onFehler(e instanceof Error ? e.message : 'Fehler') }
  }

  if (!bereit) return <div className="border border-amber-300 bg-amber-50 px-3 py-2" data-testid="rwe-termine-sql">Für den Terminplan fehlt noch die Datenbank-Phase 186. Bitte zuerst die SQL-Datei ausführen.</div>

  return (
    <div className="space-y-3" data-testid="rwe-terminplan">
      <div className="border bg-white p-3 space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <label
            className={`inline-flex items-center gap-2 cursor-pointer border-2 border-dashed px-4 py-3 ${ueberAblage ? 'border-[#d9622b] bg-orange-50' : 'border-gray-300 bg-[#fafbfc]'}`}
            data-testid="rwe-terminplan-ablage" tabIndex={0}
            onDragOver={(e) => { e.preventDefault(); setUeberAblage(true) }}
            onDragLeave={() => setUeberAblage(false)}
            onDrop={(e) => { e.preventDefault(); setUeberAblage(false); abgelegt(e.dataTransfer.files) }}
            onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); abgelegt(e.clipboardData.files) } }}>
            <span className={KNOPF}>Terminplan einlesen (Excel)</span>
            <span className="text-[12px] text-gray-600">oder Datei hierher ziehen</span>
            <input type="file" accept=".xlsx,.xlsm" className="hidden" data-testid="rwe-terminplan-datei" onChange={(e) => { void dateiWaehlen(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <span className="text-[12px] text-gray-600">{termine.length ? `${termine.length} Termine im Kalender` : 'Noch keine Termine. Die Datei von RWE einlesen, um zu starten.'}</span>
        </div>
        {datei && (
          <div className="border border-sky-300 bg-sky-50 p-2 space-y-1" data-testid="rwe-termine-vorschau">
            <div><b>{datei.name}</b>: {datei.termine.length} Termine gefunden{datei.stand ? `, Stand ${deDatum(datei.stand)}` : ''}.</div>
            <div className="text-[12px]">{termine.length ? 'Die Datei wird mit dem Kalender verglichen. Es wird noch nichts überschrieben, Abweichungen erscheinen unter „Zu prüfen“.' : 'Dies ist das erste Einspielen: alle Termine kommen direkt in den Kalender.'}</div>
            {datei.warnungen.length > 0 && <ul className="list-disc ml-5 text-[12px] text-amber-800" data-testid="rwe-termine-warnungen">{datei.warnungen.slice(0, 8).map((w, i) => <li key={i}>{w}</li>)}{datei.warnungen.length > 8 && <li>und {datei.warnungen.length - 8} weitere Hinweise</li>}</ul>}
            <div className="flex gap-2"><button className={KNOPF_HAUPT} style={{ background: '#d9622b' }} disabled={arbeitet} onClick={einspielen} data-testid="rwe-termine-einspielen">Einspielen</button><button className={KNOPF} onClick={() => setDatei(null)}>Abbrechen</button></div>
          </div>
        )}
      </div>

      <div className="flex gap-2">
        {([['kalender', 'Kalender'], ['liste', 'Liste'], ['pruefen', `Zu prüfen (${pruefungen.length})`]] as const).map(([k, l]) => (
          <button key={k} className={`${KNOPF} ${ansicht === k ? 'font-semibold bg-[#e9ecef]' : ''}`} onClick={() => setAnsicht(k)} data-testid={`rwe-termine-tab-${k}`}>{l}</button>
        ))}
      </div>

      {ansicht === 'kalender' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <button className={KNOPF} onClick={() => blaettern(-1)} aria-label="Vorheriger Monat">‹</button>
            <div className="font-semibold w-36 text-center" data-testid="rwe-kalender-monat">{MONATE[monat - 1]} {jahr}</div>
            <button className={KNOPF} onClick={() => blaettern(1)} aria-label="Nächster Monat">›</button>
            <button className={KNOPF} onClick={() => { setJahr(heute.getFullYear()); setMonat(heute.getMonth() + 1) }}>Heute</button>
            <div className="ml-auto flex flex-wrap gap-3 text-[11.5px]">{(Object.keys(TERMIN_STATUS_LABEL) as TerminStatus[]).map((s) => <span key={s} className="inline-flex items-center gap-1"><i className="inline-block w-3 h-3 border" style={{ background: FARBE[s] }} />{TERMIN_STATUS_LABEL[s]}</span>)}<span className="inline-flex items-center gap-1"><i className="inline-block w-3 h-3 border" style={{ background: FARBE.leer }} />Ohne Status</span></div>
          </div>
          <div className="grid grid-cols-7 border-l border-t bg-white" data-testid="rwe-kalender">
            {WOCHENTAGE.map((w) => <div key={w} className="border-r border-b px-1 py-0.5 text-center font-semibold bg-[#f3f5f7]">{w}</div>)}
            {raster.flat().map((tag) => {
              const liste = proTag.get(tag.datum) || []
              return (
                <div key={tag.datum} className={`border-r border-b min-h-[78px] p-0.5 ${tag.imMonat ? '' : 'bg-[#f7f8f9] text-gray-400'} ${tag.datum === heuteIso ? 'outline outline-2 outline-[#d9622b] -outline-offset-2' : ''}`} data-testid={`rwe-tag-${tag.datum}`}>
                  <div className="text-[11px] text-right">{Number(tag.datum.slice(8))}</div>
                  {liste.slice(0, 3).map((t) => (
                    <button key={t.id} onClick={() => setWahl(t)} className="block w-full text-left truncate text-[11px] leading-tight px-1 mb-0.5 border border-black/10" style={{ background: FARBE[t.status || 'leer'] }} title={kurz(t)} data-testid={`rwe-termin-${t.lfd_nr}`}>{kurz(t)}</button>
                  ))}
                  {liste.length > 3 && <div className="text-[11px] text-gray-600">+{liste.length - 3} weitere</div>}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {ansicht === 'liste' && (
        <table className="w-full border-collapse bg-white" data-testid="rwe-termine-liste">
          <thead><tr className="bg-[#f3f5f7] text-left"><th className="p-1">Nr.</th><th className="p-1">Start</th><th className="p-1">Ende</th><th className="p-1">Kraftwerk</th><th className="p-1">Maßnahme</th><th className="p-1">Bezeichnung</th><th className="p-1">Status</th></tr></thead>
          <tbody>{termine.map((t) => (
            <tr key={t.id} className="border-t cursor-pointer hover:bg-[#f3f5f7]" onClick={() => setWahl(t)}>
              <td className="p-1">{t.lfd_nr}</td><td className="p-1">{deDatum(t.aufbau_start)}</td><td className="p-1">{deDatum(t.aufbau_ende)}</td><td className="p-1">{t.kraftwerk}</td><td className="p-1">{t.massnahme}</td><td className="p-1">{t.bezeichnung}</td>
              <td className="p-1"><span className="px-1 border border-black/10" style={{ background: FARBE[t.status || 'leer'] }}>{t.status ? TERMIN_STATUS_LABEL[t.status] : 'Ohne Status'}</span></td>
            </tr>))}
          </tbody>
        </table>
      )}

      {ansicht === 'pruefen' && (
        <div className="space-y-2" data-testid="rwe-pruefliste">
          {pruefungen.length === 0 && <div className="border bg-white p-3">Nichts zu prüfen. Neue Stände der Datei werden hier mit dem Kalender verglichen.</div>}
          {pruefungen.length > 0 && <div className="flex gap-2"><button className={KNOPF} disabled={arbeitet} onClick={() => entscheiden(pruefungen.map((p) => p.id), 'uebernehmen')} data-testid="rwe-pruefung-alle">Alle übernehmen</button></div>}
          {pruefungen.map((p) => {
            const t = p.neu || p.alt!
            return (
              <div key={p.id} className="border bg-white p-2 space-y-1" data-testid={`rwe-pruefung-${p.lfd_nr}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <b>Nr. {p.lfd_nr}</b><span className={`px-1.5 border ${p.art === 'neu' ? 'bg-sky-100' : p.art === 'geaendert' ? 'bg-amber-100' : 'bg-red-100'}`}>{ART_LABEL[p.art]}</span>
                  <span>{kurz(t)}</span>{p.markiert && <span className="text-[11.5px] text-orange-700">In der Datei orange markiert</span>}
                </div>
                {p.art === 'geaendert' && <table className="text-[12px]"><tbody>{p.felder.map((f) => <tr key={f}><td className="pr-3 text-gray-600">{TERMIN_FELD_LABEL[f]}</td><td className="pr-2">{feldWert(p.alt, f)}</td><td className="pr-2">→</td><td className="font-semibold">{feldWert(p.neu, f)}</td></tr>)}</tbody></table>}
                {p.art === 'neu' && <div className="text-[12px] text-gray-700">{deDatum(p.neu?.aufbau_start)}{p.neu?.aufbau_ende && p.neu.aufbau_ende !== p.neu.aufbau_start ? ` bis ${deDatum(p.neu.aufbau_ende)}` : ''}</div>}
                {p.art === 'entfallen' && <div className="text-[12px] text-gray-700">Der Termin ({deDatum(p.alt?.aufbau_start)}) steht nicht mehr in der neuen Datei. Übernehmen entfernt ihn aus dem Kalender.</div>}
                <div className="flex gap-2">
                  <button className={KNOPF} disabled={arbeitet} onClick={() => entscheiden([p.id], 'uebernehmen')} data-testid={`rwe-uebernehmen-${p.lfd_nr}`}>Übernehmen</button>
                  <button className={KNOPF} disabled={arbeitet} onClick={() => entscheiden([p.id], 'ablehnen')} data-testid={`rwe-ablehnen-${p.lfd_nr}`}>Ablehnen (eigener Stand bleibt)</button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {wahl && (
        <div className="border bg-white p-3 space-y-2" data-testid="rwe-termin-detail">
          <div className="flex items-center gap-2"><b>Termin {wahl.lfd_nr}</b><span>{kurz(wahl)}</span><button className={`${KNOPF} ml-auto`} onClick={() => setWahl(null)}>Schließen</button></div>
          <div className="text-[12px] text-gray-700">{[wahl.bezeichnung, wahl.leistungsnr && `Leistungsnr. ${wahl.leistungsnr}`, wahl.geruest_id && `Gerüst-ID ${wahl.geruest_id}`, wahl.tage != null && `${String(wahl.tage).replace('.', ',')} Tage`].filter(Boolean).join(' · ')}</div>
          {wahl.verspaetungsgrund && <div className="text-[12px]">Verspätungsgrund: {wahl.verspaetungsgrund}</div>}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <label className={LABEL}>Aufbau Start<input type="date" className={FELD} value={wahl.aufbau_start || ''} onChange={(e) => setWahl({ ...wahl, aufbau_start: e.target.value || null })} data-testid="rwe-termin-start" /></label>
            <label className={LABEL}>Aufbau Ende<input type="date" className={FELD} value={wahl.aufbau_ende || ''} onChange={(e) => setWahl({ ...wahl, aufbau_ende: e.target.value || null })} /></label>
            <label className={LABEL}>Status<select className={FELD} value={wahl.status || ''} onChange={(e) => setWahl({ ...wahl, status: (e.target.value || null) as TerminStatus | null })}><option value="">Ohne Status</option>{(Object.keys(TERMIN_STATUS_LABEL) as TerminStatus[]).map((s) => <option key={s} value={s}>{TERMIN_STATUS_LABEL[s]}</option>)}</select></label>
            <label className={`${LABEL} col-span-2 md:col-span-4`}>Bemerkung<input className={FELD} value={wahl.bemerkung || ''} onChange={(e) => setWahl({ ...wahl, bemerkung: e.target.value || null })} /></label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={KNOPF} onClick={speichern} data-testid="rwe-termin-speichern">Termin speichern</button>
            {wahl.einsatz_id
              ? <button className={KNOPF} onClick={() => onEinsatzOeffnen(wahl.einsatz_id!)}>Verknüpften Einsatz öffnen</button>
              : <button className={KNOPF} onClick={() => onEinsatzAnlegen(wahl)} data-testid="rwe-termin-einsatz">Einsatz daraus anlegen</button>}
            <button className={`${KNOPF} ml-auto`} onClick={loeschen}>Termin entfernen</button>
          </div>
        </div>
      )}
    </div>
  )
}
