'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { erkenneFormat, formatiereNummer, KATEGORIEN, vorschauNummer, type Kategorie, type NummernkreisFormat } from '@/lib/nummernkreise'

interface Eintrag { id: Kategorie; name: string; voll: string; format: NummernkreisFormat }
const JETZT_JAHR = () => new Date().getFullYear()
const feld = 'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm'

/**
 * Einstellungen > Nummernkreise. Format je Kategorie einrichten, Vorschau der nächsten Nummer, Übernahme einer
 * aus bestehenden Rechnungen erkannten Reihe.
 */
export default function NummernkreiseEinstellungen() {
  const [eintraege, setEintraege] = useState<Eintrag[]>([])
  const [laedt, setLaedt] = useState(true)
  const [migration, setMigration] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [erkenntnisse, setErkenntnisse] = useState<Record<string, { stichprobe: string; letzteNummer: number; letztesJahr: number | null; format: NummernkreisFormat } | null>>({})

  const lade = useCallback(async () => {
    setLaedt(true)
    try {
      const j = await fetch('/api/nummernkreise', { cache: 'no-store' }).then((r) => r.json())
      if (!j.success) { if (j.error?.includes('phase-165')) setMigration(j.error); setEintraege([]); return }
      setMigration(null); setEintraege(j.eintraege)
    } finally { setLaedt(false) }
  }, [])
  useEffect(() => { void lade() }, [lade])

  // Erkennung aus bestehenden Rechnungsnummern (einmal beim ersten Laden)
  useEffect(() => {
    if (migration || eintraege.length === 0) return
    fetch('/api/invoices', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((j) => {
      if (!j || !Array.isArray(j.invoices)) return
      const nummern = (j.invoices as { invoice_number?: string }[]).map((x) => x.invoice_number ?? '').filter(Boolean)
      const r = erkenneFormat(nummern)
      if (!r) return
      setErkenntnisse((e) => ({ ...e, invoice: { stichprobe: r.stichprobe, letzteNummer: r.letzteNummer, letztesJahr: r.letztesJahr, format: { ...r.format, letzteNummer: r.letzteNummer, letztesJahr: r.letztesJahr } } }))
    }).catch(() => {})
  }, [migration, eintraege.length])

  const aktualisiere = (id: Kategorie, patch: Partial<NummernkreisFormat>) => setEintraege((xs) => xs.map((x) => x.id === id ? { ...x, format: { ...x.format, ...patch } } : x))

  async function speichereFormat(e: Eintrag) {
    setMeldung(null)
    const r = await fetch('/api/nummernkreise', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category: e.id, format: e.format }) }).then((x) => x.json())
    if (!r.success) { setMeldung({ ok: false, text: r.error || 'Speichern fehlgeschlagen.' }); return }
    setMeldung({ ok: true, text: `${e.name}: Format gespeichert.` })
    setEintraege((xs) => xs.map((x) => x.id === e.id ? { ...x, format: r.eintrag } : x))
  }

  async function uebernimmErkennung(id: Kategorie) {
    const ek = erkenntnisse[id]; if (!ek) return
    const eintrag = eintraege.find((x) => x.id === id); if (!eintrag) return
    const neu = { ...eintrag.format, ...ek.format, letzteNummer: ek.letzteNummer, letztesJahr: ek.letztesJahr }
    const r = await fetch('/api/nummernkreise', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category: id, format: neu, letzte_nummer: ek.letzteNummer, letztes_jahr: ek.letztesJahr }) }).then((x) => x.json())
    if (!r.success) { setMeldung({ ok: false, text: r.error || 'Übernehmen fehlgeschlagen.' }); return }
    setMeldung({ ok: true, text: `Reihe übernommen: die nächste Nummer ist ${vorschauNummer(r.eintrag, JETZT_JAHR())}.` })
    setEintraege((xs) => xs.map((x) => x.id === id ? { ...x, format: r.eintrag } : x))
  }

  if (migration) return <div id="nummernkreise" className="scroll-mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" data-testid="nummernkreise-migration"><h2 className="text-lg font-bold">Nummernkreise</h2><p className="mt-2">{migration}</p></div>

  return (
    <div id="nummernkreise" className="scroll-mt-4 space-y-4 rounded-xl border border-[#e8590c]/30 bg-[#f5f5f7] p-6" data-testid="nummernkreise">
      <div>
        <h2 className="text-lg font-bold text-[#1d1d1f]">Nummernkreise</h2>
        <p className="text-sm text-[#86868b]">Format und Zähler je Kategorie. Die Nummer wird beim Senden bzw. Freigeben vergeben – nicht am Entwurf. Bei jährlichem Zurücksetzen springt sie am 1. Januar auf 1.</p>
      </div>
      {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`rounded-lg border p-3 text-sm ${meldung.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`} data-testid="nummernkreise-meldung">{meldung.text}</p>}
      {laedt ? <p className="text-sm text-slate-600">Lädt …</p> : eintraege.map((e) => <KreisZeile key={e.id} e={e} erkannt={erkenntnisse[e.id]} onAendern={aktualisiere} onSpeichern={speichereFormat} onErkennung={uebernimmErkennung} /> )}
    </div>
  )
}

function KreisZeile({ e, erkannt, onAendern, onSpeichern, onErkennung }: { e: Eintrag; erkannt?: { stichprobe: string; letzteNummer: number; letztesJahr: number | null } | null; onAendern: (id: Kategorie, p: Partial<NummernkreisFormat>) => void; onSpeichern: (e: Eintrag) => void; onErkennung: (id: Kategorie) => void }) {
  const [frei, setFrei] = useState(String(e.format.letzteNummer))
  useEffect(() => { setFrei(String(e.format.letzteNummer)) }, [e.format.letzteNummer])
  const naechste = useMemo(() => vorschauNummer(e.format, JETZT_JAHR()), [e.format])
  const vorschauErkannt = useMemo(() => erkannt ? formatiereNummer({ ...e.format, ...erkannt as object } as NummernkreisFormat, erkannt.letzteNummer + 1, erkannt.letztesJahr ?? JETZT_JAHR()) : '', [erkannt, e.format])
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4" data-testid={`nummernkreis-${e.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">{e.voll}</p>
        <p className="text-sm font-semibold tabular-nums text-[#e8590c]" data-testid={`nummernkreis-vorschau-${e.id}`}>Nächste Nummer: {naechste}</p>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-5">
        <label className="block text-xs font-medium text-slate-600">Präfix<input className={feld + ' w-full'} value={e.format.praefix} maxLength={10} onChange={(ev) => onAendern(e.id, { praefix: ev.target.value })} /></label>
        <label className="block text-xs font-medium text-slate-600">Trennzeichen<input className={feld + ' w-full'} value={e.format.trennzeichen} maxLength={2} onChange={(ev) => onAendern(e.id, { trennzeichen: ev.target.value })} /></label>
        <label className="block text-xs font-medium text-slate-600">Stellen<input type="number" min={1} max={8} className={feld + ' w-full'} value={e.format.stellen} onChange={(ev) => onAendern(e.id, { stellen: Math.max(1, Math.min(8, Number(ev.target.value) || 4)) })} /></label>
        <label className="block text-xs font-medium text-slate-600">Letzte Nummer<input type="number" min={0} className={feld + ' w-full'} value={frei} onChange={(ev) => setFrei(ev.target.value)} onBlur={() => onAendern(e.id, { letzteNummer: Math.max(0, Number(frei) || 0) })} /></label>
        <label className="block text-xs font-medium text-slate-600">Letztes Jahr<input type="number" min={2000} max={2100} className={feld + ' w-full'} value={e.format.letztesJahr ?? ''} onChange={(ev) => onAendern(e.id, { letztesJahr: ev.target.value ? Number(ev.target.value) : null })} /></label>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
        <label className="inline-flex items-center gap-1"><input type="checkbox" checked={e.format.mitJahr} onChange={(ev) => onAendern(e.id, { mitJahr: ev.target.checked })} />mit Jahr</label>
        <label className="inline-flex items-center gap-1"><input type="checkbox" checked={e.format.jaehrlichZuruecksetzen} onChange={(ev) => onAendern(e.id, { jaehrlichZuruecksetzen: ev.target.checked })} />am 1. Januar auf 1 zurücksetzen</label>
      </div>
      {erkannt && (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-800" data-testid={`nummernkreis-erkannt-${e.id}`}>
          Im System steht schon die Nummer {erkannt.stichprobe}. <button type="button" className="font-semibold text-[#e8590c] hover:underline" onClick={() => onErkennung(e.id)} data-testid={`nummernkreis-uebernehmen-${e.id}`}>Dieses Format übernehmen</button> – deine nächste Nummer wäre dann {vorschauErkannt}.
        </p>
      )}
      <div className="mt-3 flex justify-end">
        <button type="button" className="h-9 rounded-lg px-3 text-sm font-semibold text-white" style={{ background: '#e8590c' }} onClick={() => onSpeichern(e)} data-testid={`nummernkreis-speichern-${e.id}`}>Speichern</button>
      </div>
    </div>
  )
}
