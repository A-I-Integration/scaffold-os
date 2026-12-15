'use client'

import { useEffect, useMemo, useState } from 'react'
import { positionAusPreisliste, staffelStufe, type PreislisteEintrag } from '@/lib/miet-preisliste'
import type { VermietungPosition } from '@/lib/materialvermietung'

// Mietpreisliste in der Materialvermietung: Gerüst und Standhöhe wählen, der Tagespreis richtet sich nach der Mietdauer (Staffel).
// Anlieferung nach Entfernung als Pauschale. Die Liste lässt sich hier pflegen (Chef und Disposition).

const feld = 'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm'
const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const STUFEN = [1, 5, 15, 30]
type Eintrag = PreislisteEintrag & { id: string }

export default function MietPreislistePicker({ tage, onUebernehmen }: { tage: number | null; onUebernehmen: (p: VermietungPosition) => void }) {
  const [eintraege, setEintraege] = useState<Eintrag[]>([])
  const [fehlt, setFehlt] = useState(false)
  const [stand, setStand] = useState(0)
  const [gruppe, setGruppe] = useState('')
  const [wahlId, setWahlId] = useState('')
  const [zoneId, setZoneId] = useState('')
  const [pflege, setPflege] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  // Pflegeformular
  const [fId, setFId] = useState<string | null>(null)
  const [fArt, setFArt] = useState<'geruest' | 'anlieferung'>('geruest')
  const [fGruppe, setFGruppe] = useState('')
  const [fBez, setFBez] = useState('')
  const [fPreise, setFPreise] = useState<string[]>(['', '', '', ''])

  useEffect(() => {
    let aktuell = true
    fetch('/api/miet-preisliste').then((r) => r.json()).then((j) => { if (aktuell && j.success) { setEintraege(j.eintraege || []); setFehlt(!!j.tabelleFehlt) } }).catch(() => { /* Liste bleibt leer */ })
    return () => { aktuell = false }
  }, [stand])

  const gerueste = useMemo(() => eintraege.filter((e) => e.art === 'geruest'), [eintraege])
  const gruppen = useMemo(() => Array.from(new Set(gerueste.map((e) => e.gruppe))), [gerueste])
  const hoehen = gerueste.filter((e) => e.gruppe === gruppe)
  const zonen = eintraege.filter((e) => e.art === 'anlieferung')
  const gewaehlt = hoehen.find((e) => e.id === wahlId) ?? null
  const zone = zonen.find((e) => e.id === zoneId) ?? null
  const stufe = gewaehlt ? staffelStufe(gewaehlt.staffel, tage) : null

  function uebernehmen(e: Eintrag | null) {
    if (!e) return
    const p = positionAusPreisliste(e, tage)
    if (p) onUebernehmen(p)
  }
  async function speichern() {
    setMeldung(null)
    const staffel = fArt === 'anlieferung' ? [{ ab: 1, preis: fPreise[0] }] : STUFEN.map((ab, i) => ({ ab, preis: fPreise[i] })).filter((s) => String(s.preis).trim() !== '')
    const res = await fetch('/api/miet-preisliste', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: fId, art: fArt, gruppe: fGruppe, bezeichnung: fBez, staffel }) })
    const j = await res.json().catch(() => ({}))
    if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen' }); return }
    setMeldung({ ok: true, text: 'Gespeichert.' }); setFId(null); setFBez(''); setFPreise(['', '', '', '']); setStand((x) => x + 1)
  }
  async function loeschen(e: Eintrag) {
    if (!window.confirm(`„${e.gruppe} ${e.bezeichnung}“ aus der Preisliste löschen? Bereits angelegte Vermietungen bleiben unverändert.`)) return
    const res = await fetch(`/api/miet-preisliste?id=${e.id}`, { method: 'DELETE' })
    const j = await res.json().catch(() => ({}))
    if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Löschen fehlgeschlagen' }); return }
    setWahlId(''); setZoneId(''); setStand((x) => x + 1)
  }
  function bearbeiten(e: Eintrag) {
    setFId(e.id); setFArt(e.art); setFGruppe(e.gruppe); setFBez(e.bezeichnung)
    setFPreise(e.art === 'anlieferung' ? [String(e.staffel[0]?.preis ?? '').replace('.', ','), '', '', ''] : STUFEN.map((ab) => { const s = e.staffel.find((x) => x.ab === ab); return s ? String(s.preis).replace('.', ',') : '' }))
    setPflege(true)
  }

  return (
    <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2 space-y-2" data-testid="vermietung-preisliste-panel">
      {fehlt && <p className="text-xs text-amber-700" data-testid="vermietung-preisliste-sql-fehlt">Die Mietpreisliste braucht noch das SQL „phase-214“ (einmal im SQL-Editor ausführen).</p>}
      {!fehlt && eintraege.length === 0 && <p className="text-xs text-slate-600">Die Mietpreisliste ist noch leer. Unter „Preisliste pflegen“ Gerüste mit Standhöhe und Staffelpreisen eintragen.</p>}
      {gerueste.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-slate-700">Gerüst nach Standhöhe</p>
          <div className="flex flex-wrap gap-2">
            <select className={feld} value={gruppe} onChange={(e) => { setGruppe(e.target.value); setWahlId('') }} aria-label="Gerüst wählen" data-testid="vermietung-preisliste-geruest">
              <option value="">Gerüst wählen …</option>{gruppen.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
            <select className={feld} value={wahlId} onChange={(e) => setWahlId(e.target.value)} disabled={!gruppe} aria-label="Standhöhe wählen" data-testid="vermietung-preisliste-hoehe">
              <option value="">Standhöhe wählen …</option>{hoehen.map((h) => <option key={h.id} value={h.id}>{h.bezeichnung}</option>)}
            </select>
          </div>
          {gewaehlt && (
            <div className="text-xs text-slate-700" data-testid="vermietung-preisliste-staffel">
              <p>{gewaehlt.staffel.map((s) => `ab ${s.ab} Miettag${s.ab === 1 ? '' : 'en'}: ${eur(s.preis)}`).join(' · ')} (netto je Tag)</p>
              {stufe && <p className="font-medium" data-testid="vermietung-preisliste-preis">{tage === null ? 'Mietende offen, es gilt die erste Stufe: ' : `Bei ${tage} Miettag${tage === 1 ? '' : 'en'} gilt: `}{eur(stufe.preis)} je Tag</p>}
              <div className="mt-1 flex gap-2">
                <button type="button" className="h-8 rounded-lg bg-slate-800 px-3 text-xs font-medium text-white" onClick={() => uebernehmen(gewaehlt)} data-testid="vermietung-preisliste-uebernehmen">Als Position übernehmen</button>
              </div>
            </div>
          )}
        </div>
      )}
      {zonen.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-slate-700">Anlieferung nach Entfernung</p>
          <div className="flex flex-wrap gap-2">
            <select className={feld} value={zoneId} onChange={(e) => setZoneId(e.target.value)} aria-label="Anlieferungszone wählen" data-testid="vermietung-preisliste-zone">
              <option value="">Entfernung wählen …</option>{zonen.map((z) => <option key={z.id} value={z.id}>{z.bezeichnung} – {eur(z.staffel[0]?.preis ?? 0)}</option>)}
            </select>
            <button type="button" disabled={!zone} className="h-8 rounded-lg bg-slate-800 px-3 text-xs font-medium text-white disabled:opacity-50" onClick={() => uebernehmen(zone)} data-testid="vermietung-preisliste-zone-uebernehmen">Anlieferung übernehmen</button>
          </div>
          <p className="text-xs text-slate-500">Preis gilt für Hin- und Rückfahrt. Darüber hinaus: Preis auf Anfrage, bitte als Fremdmaterial-Position von Hand eintragen.</p>
        </div>
      )}
      <button type="button" className="text-xs underline" onClick={() => setPflege((x) => !x)} data-testid="vermietung-preisliste-pflege-toggle">{pflege ? 'Preisliste pflegen schließen' : 'Preisliste pflegen'}</button>
      {pflege && (
        <div className="space-y-2 border-t border-slate-200 pt-2" data-testid="vermietung-preisliste-pflege">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <select className={feld} value={fArt} onChange={(e) => setFArt(e.target.value as 'geruest' | 'anlieferung')} aria-label="Art des Eintrags"><option value="geruest">Gerüst mit Standhöhe</option><option value="anlieferung">Anlieferung (Pauschale)</option></select>
            {fArt === 'geruest' && <input className={feld} placeholder="Gerüst (z. B. Uni Breit P2)" value={fGruppe} onChange={(e) => setFGruppe(e.target.value)} aria-label="Gerüst" />}
            <input className={feld} placeholder={fArt === 'geruest' ? 'Standhöhe (z. B. max. 4,35 m)' : 'Zone (z. B. bis 10 km)'} value={fBez} onChange={(e) => setFBez(e.target.value)} aria-label="Standhöhe oder Zone" />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(fArt === 'geruest' ? STUFEN : [1]).map((ab, i) => (
              <input key={ab} className={feld} inputMode="decimal" placeholder={fArt === 'geruest' ? `ab ${ab} Miettag${ab === 1 ? '' : 'e'} (€)` : 'Pauschale (€)'} value={fPreise[i]} onChange={(e) => setFPreise((p) => p.map((x, k) => (k === i ? e.target.value : x)))} aria-label={fArt === 'geruest' ? `Preis ab ${ab} Miettagen` : 'Pauschalpreis'} />
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" className="h-8 rounded-lg bg-slate-800 px-3 text-xs font-medium text-white" onClick={() => void speichern()} data-testid="vermietung-preisliste-speichern">{fId ? 'Änderung speichern' : 'Eintrag speichern'}</button>
            {fId && <button type="button" className="h-8 rounded-lg border border-slate-300 px-3 text-xs" onClick={() => { setFId(null); setFBez(''); setFPreise(['', '', '', '']) }}>Abbrechen</button>}
          </div>
          {meldung && <p className={`text-xs ${meldung.ok ? 'text-green-700' : 'text-red-700'}`} role="status">{meldung.text}</p>}
          <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto text-xs" data-testid="vermietung-preisliste-liste">
            {eintraege.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 py-1">
                <span className="truncate">{e.gruppe} · {e.bezeichnung}: {e.staffel.map((s) => eur(s.preis)).join(' / ')}</span>
                <span className="flex gap-2 shrink-0"><button type="button" className="underline" onClick={() => bearbeiten(e)}>ändern</button><button type="button" className="underline text-red-700" onClick={() => void loeschen(e)}>löschen</button></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
