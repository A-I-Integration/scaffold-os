'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { filtereZeilen, LEERER_FILTER, sortiereZeilen, summiereListe, zeilenAlsCsv, type AuftragsZeile, type ListenFilter, type SortSchluessel } from '@/lib/auftragsliste'

// Dichte Auftragsliste. Bedienung: Klick auf Spaltenkopf sortiert, Pfeil auf/ab wählt eine Zeile, Enter oder Doppelklick öffnet das Projekt, „/“ springt in die Suche.
type Haken = 'angebot' | 'aufmass' | 'aufbau' | 'miete' | 'abbau'
const HAKEN: { key: Haken; label: string }[] = [
  { key: 'angebot', label: 'Angebot' }, { key: 'aufmass', label: 'Aufmaß' }, { key: 'aufbau', label: 'Aufbau' }, { key: 'miete', label: 'Miete' }, { key: 'abbau', label: 'Abbau' },
]
const eur = (n: number) => (n ? n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '')
const dat = (iso: string) => (iso ? iso.split('-').reverse().join('.') : '')
const STATUS = { entwurf: 'Entwurf', active: 'Aktiv', completed: 'Abgeschlossen' } as const

const TH = 'px-1.5 py-1 border-b border-r bg-[#e9ecef] sticky top-0 z-10 whitespace-nowrap font-semibold select-none'
const TD = 'px-1.5 border-b border-r h-[22px] whitespace-nowrap overflow-hidden text-ellipsis'
const FELD = 'h-[24px] px-1.5 border text-[12.5px] bg-white'

export default function AuftragslisteSeite() {
  const router = useRouter()
  const [zeilen, setZeilen] = useState<AuftragsZeile[]>([])
  const [fehler, setFehler] = useState('')
  const [laedt, setLaedt] = useState(true)
  const [filter, setFilter] = useState<ListenFilter>(LEERER_FILTER)
  const [sortKey, setSortKey] = useState<SortSchluessel>('geaendert')
  const [auf, setAuf] = useState(false)
  const [aktiv, setAktiv] = useState<string | null>(null)
  const suche = useRef<HTMLInputElement>(null)

  const lade = useCallback(async () => {
    setLaedt(true); setFehler('')
    try {
      const r = await fetch('/api/auftragsliste', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      setZeilen(j.zeilen)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen.') }
    setLaedt(false)
  }, [])
  useEffect(() => { lade() }, [lade])

  const sichtbar = useMemo(() => sortiereZeilen(filtereZeilen(zeilen, filter), sortKey, auf), [zeilen, filter, sortKey, auf])
  const summe = useMemo(() => summiereListe(sichtbar), [sichtbar])

  const sortiere = (k: SortSchluessel) => { if (k === sortKey) setAuf(!auf); else { setSortKey(k); setAuf(k !== 'angebotNetto' && k !== 'fakturiert' && k !== 'offen' && k !== 'geaendert' && k !== 'angelegt') } }
  const oeffne = (id: string) => router.push(`/aufmass/schritt1?id=${id}`)

  const taste = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement
    const imFeld = ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)
    if (e.key === '/' && !imFeld) { e.preventDefault(); suche.current?.focus(); return }
    if (imFeld) return
    const i = sichtbar.findIndex((z) => z.id === aktiv)
    if (e.key === 'ArrowDown') { e.preventDefault(); setAktiv(sichtbar[Math.min(sichtbar.length - 1, i + 1)]?.id ?? null) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAktiv(sichtbar[Math.max(0, i - 1)]?.id ?? null) }
    else if (e.key === 'Enter' && aktiv) oeffne(aktiv)
  }

  const tasteRef = useRef(taste)
  tasteRef.current = taste
  useEffect(() => { const h = (e: KeyboardEvent) => tasteRef.current(e); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h) }, [])

  useEffect(() => { document.querySelector(`[data-zeile="${aktiv}"]`)?.scrollIntoView({ block: 'nearest' }) }, [aktiv])

  const exportCsv = () => {
    const blob = new Blob(['﻿' + zeilenAlsCsv(sichtbar)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = `Auftragsliste_${new Date().toISOString().slice(0, 10)}.csv`; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  const kopf = (k: SortSchluessel, label: string, rechts = false, breite?: number) => (
    <th className={`${TH} cursor-pointer ${rechts ? 'text-right' : 'text-left'}`} style={breite ? { width: breite } : undefined} onClick={() => sortiere(k)}>
      {label}{sortKey === k ? (auf ? ' ▲' : ' ▼') : ''}
    </th>
  )
  const setHaken = (h: Haken, w: string) => setFilter({ ...filter, hakenAn: filter.hakenAn.filter((x) => x !== h).concat(w === 'an' ? [h] : []), hakenAus: filter.hakenAus.filter((x) => x !== h).concat(w === 'aus' ? [h] : []) })
  const hakenWert = (h: Haken) => (filter.hakenAn.includes(h) ? 'an' : filter.hakenAus.includes(h) ? 'aus' : '')

  return (
    <div className="p-3 flex flex-col gap-2">
      <div className="flex items-baseline gap-3">
        <h1 className="text-[16px] font-bold">Auftragsliste</h1>
        <span className="text-[12px]">Klick auf Spaltenkopf sortiert · Pfeile wählen · Enter oder Doppelklick öffnet · „/“ sucht</span>
      </div>
      <div className="flex flex-wrap items-end gap-3 border bg-white px-3 py-2" style={{ borderColor: '#b8b8b8' }}>
        <label className="text-[12px] flex flex-col gap-0.5">Suche (Bezeichnung, Kunde, Einsatzort)
          <input ref={suche} className={`${FELD} w-[260px]`} value={filter.suche} onChange={(e) => setFilter({ ...filter, suche: e.target.value })} />
        </label>
        <label className="text-[12px] flex flex-col gap-0.5">Status
          <select className={FELD} value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as ListenFilter['status'] })}>
            <option value="alle">alle</option><option value="entwurf">Entwurf</option><option value="active">Aktiv</option><option value="completed">Abgeschlossen</option>
          </select>
        </label>
        {HAKEN.map((h) => (
          <label key={h.key} className="text-[12px] flex flex-col gap-0.5">{h.label}
            <select className={FELD} value={hakenWert(h.key)} onChange={(e) => setHaken(h.key, e.target.value)}>
              <option value="">egal</option><option value="an">ja</option><option value="aus">nein</option>
            </select>
          </label>
        ))}
        <span className="ml-auto flex gap-2">
          <button type="button" className={`${FELD} px-3 hover:bg-[#f3f5f7]`} onClick={() => setFilter(LEERER_FILTER)}>Filter zurücksetzen</button>
          <button type="button" className={`${FELD} px-3 hover:bg-[#f3f5f7]`} onClick={lade}>Aktualisieren</button>
          <button type="button" className={`${FELD} px-3 hover:bg-[#f3f5f7]`} onClick={exportCsv} disabled={sichtbar.length === 0}>Als CSV exportieren</button>
        </span>
      </div>
      {fehler && <div className="border px-3 py-2 text-[12.5px]" style={{ borderColor: '#b42318', background: '#fdecea' }}>{fehler}</div>}
      <div className="border bg-white" style={{ borderColor: '#b8b8b8' }}>
        <div className="overflow-auto" style={{ maxHeight: 'calc(100vh - 260px)' }}>
          <table className="border-collapse text-[12.5px] w-full">
            <thead>
              <tr>
                {kopf('name', 'Bezeichnung')}
                {kopf('kunde', 'Kunde')}
                {kopf('einsatzort', 'Einsatzort')}
                <th className={`${TH} text-left`} style={{ width: 92 }}>Status</th>
                {HAKEN.map((h) => <th key={h.key} className={`${TH} text-center`} style={{ width: 52 }}>{h.label}</th>)}
                {kopf('vhBeginn', 'VH-Beginn', false, 84)}
                {kopf('gvhEnde', 'GVH-Ende', false, 84)}
                <th className={`${TH} text-left`} style={{ width: 84 }}>Freimeldung</th>
                {kopf('angebotNetto', 'Angebot netto', true, 104)}
                {kopf('fakturiert', 'Fakturiert', true, 104)}
                <th className={`${TH} text-right`} style={{ width: 96 }}>Vorhaltung</th>
                {kopf('offen', 'Offen', true, 104)}
                {kopf('geaendert', 'Geändert', false, 84)}
              </tr>
            </thead>
            <tbody>
              {laedt && <tr><td colSpan={17} className="px-3 py-6 text-center">Lade …</td></tr>}
              {!laedt && sichtbar.length === 0 && <tr><td colSpan={17} className="px-3 py-6 text-center">{zeilen.length === 0 ? 'Noch keine Projekte.' : 'Kein Projekt passt zu den Filtern.'}</td></tr>}
              {sichtbar.map((z) => (
                <tr key={z.id} data-zeile={z.id} onClick={() => setAktiv(z.id)} onDoubleClick={() => oeffne(z.id)}
                  style={{ background: z.id === aktiv ? '#fdeee5' : z.status === 'completed' ? '#f6f6f6' : undefined, outline: z.id === aktiv ? '1.5px solid #f07832' : undefined, outlineOffset: -1.5 }}>
                  <td className={TD} style={{ maxWidth: 280 }} title={z.name}>{z.name}</td>
                  <td className={TD} style={{ maxWidth: 200 }} title={z.kunde}>{z.kunde}</td>
                  <td className={TD} style={{ maxWidth: 200 }} title={z.einsatzort}>{z.einsatzort}</td>
                  <td className={TD}>{STATUS[z.status]}</td>
                  {HAKEN.map((h) => <td key={h.key} className={`${TD} text-center`}>{z[h.key] ? '■' : ''}</td>)}
                  <td className={`${TD} tabular-nums`}>{dat(z.vhBeginn)}</td>
                  <td className={`${TD} tabular-nums`}>{dat(z.gvhEnde)}</td>
                  <td className={`${TD} tabular-nums`}>{dat(z.freimeldung)}</td>
                  <td className={`${TD} text-right tabular-nums`}>{eur(z.angebotNetto)}</td>
                  <td className={`${TD} text-right tabular-nums`}>{eur(z.fakturiert)}</td>
                  <td className={`${TD} text-right tabular-nums`}>{eur(z.vorhaltungNetto)}</td>
                  <td className={`${TD} text-right tabular-nums`}>{eur(z.offen)}</td>
                  <td className={`${TD} tabular-nums`}>{dat(z.geaendert)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 px-3 py-1.5 border-t text-[12.5px] tabular-nums" style={{ background: '#e9ecef', borderColor: '#b8b8b8' }}>
          <span>Projekte: <b>{summe.anzahl}</b>{summe.anzahl !== zeilen.length ? ` von ${zeilen.length}` : ''}</span>
          <span>Angebot: <b>{eur(summe.angebotNetto) || '0,00'}</b></span>
          <span>Fakturiert: <b>{eur(summe.fakturiert) || '0,00'}</b></span>
          <span>Vorhaltung: <b>{eur(summe.vorhaltungNetto) || '0,00'}</b></span>
          <span>Offen: <b>{eur(summe.offen) || '0,00'}</b></span>
          <span>Alle Beträge netto, ohne Nachträge</span>
        </div>
      </div>
    </div>
  )
}
