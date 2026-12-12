'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { MaterialPosition } from '@/lib/materialmanager'
import { MAX_LADEZEILEN, fuegeHinzu, ladeGewicht, leseLadeliste, zeileAusKatalog } from '@/lib/ladeliste'
import { leseZeilen } from '@/lib/schnellaufmass'
import { geplanteFreigabe, lagerHinweis, leseLagerFreigabe, type LagerFreigabe } from '@/lib/ladeliste-lager'
import { lokalesDatumIso } from '@/lib/datum'
import { GERUEST_SYSTEME, findeSystem, STANDARD_SYSTEM_ID } from '@/lib/calculations/geruest-systeme'

// Ladeliste im Projekt: Material von Hand zusammenstellen (aus dem Katalog oder frei) und ans Lager geben.
// Gespeichert im Projekt; die Verladeliste (PDF/Excel, Bauabschnitte) entsteht daraus im Materialmanager.
const AKZENT = '#e8590c'
interface Eingabe { name: string; quantity: string; unit: string; articleNumber: string; weightKg: string }
const alsEingabe = (p: MaterialPosition): Eingabe => ({ name: p.name, quantity: String(p.quantity).replace('.', ','), unit: p.unit || 'Stk.', articleNumber: p.articleNumber || '', weightKg: p.weightKg ? String(p.weightKg).replace('.', ',') : '' })
const leer = (): Eingabe => ({ name: '', quantity: '', unit: 'Stk.', articleNumber: '', weightKg: '' })
const FELD = 'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900'
type Treffer = { nr: string; gruppe: string; untertitel: string; attribute: Record<string, string | number> }

export default function Ladeliste({ projektId, gespeichert, aufmass, systemVorgabe, onGespeichert, lagerGespeichert, onLager, darfLager }: { projektId: string; /** `projects.data.ladelisteLager` */ lagerGespeichert?: unknown; /** Büro: darf die Ladeliste ans Lager geben */ darfLager?: boolean; /** nach „ans Lager geben“ / „zurücknehmen“: neuer Wert (null = zurückgenommen) */ onLager?: (wert: LagerFreigabe | null) => void; /** im Projekt schon gewähltes Gerüstsystem (Aufmaß nach Fassaden) */ systemVorgabe?: string; /** `projects.data.ladeliste` */ gespeichert: unknown; /** `projects.data.schnellaufmass`: Grundlage für den Vorschlag */ aufmass?: unknown; onGespeichert: (wert: { positionen: MaterialPosition[] }) => void }) {
  const [zeilen, setZeilen] = useState<Eingabe[]>(() => leseLadeliste(gespeichert).map(alsEingabe))
  const [offen, setOffen] = useState(() => leseLadeliste(gespeichert).length > 0)
  const [gesichert, setGesichert] = useState(() => leseLadeliste(gespeichert).length > 0)
  const [suche, setSuche] = useState('')
  const [treffer, setTreffer] = useState<Treffer[] | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const sauber = useMemo(() => leseLadeliste(zeilen), [zeilen])
  const gewicht = ladeGewicht(sauber)
  const aendern = (i: number, teil: Partial<Eingabe>) => { setMeldung(null); setGesichert(false); setZeilen((l) => l.map((z, j) => (j === i ? { ...z, ...teil } : z))) }

  // Der Katalog ist groß und wird erst bei der ersten Suche geladen
  const suchen = async (wert: string) => {
    setSuche(wert)
    if (wert.trim().length < 2) { setTreffer(null); return }
    const { sucheMjArtikel } = await import('@/lib/mj-katalog')
    setTreffer(sucheMjArtikel(wert).slice(0, 12))
  }
  const ausKatalog = (a: Treffer) => { setMeldung(null); setGesichert(false); setZeilen((l) => fuegeHinzu(leseLadeliste(l), zeileAusKatalog(a)).map(alsEingabe)); setSuche(''); setTreffer(null) }

  // Vorschlag aus den Flächenpositionen des Aufmaßes (derselbe Rechenkern wie beim Aufmaß nach Fassaden); der Rechenkern wird erst hier geladen
  const hatFlaechen = useMemo(() => leseZeilen(aufmass).some((z) => z.art === 'flaeche' && z.laenge !== null && z.hoehe !== null), [aufmass])
  const [systemId, setSystemId] = useState(() => findeSystem(systemVorgabe)?.id ?? STANDARD_SYSTEM_ID)
  const system = findeSystem(systemId)
  const [feld, setFeld] = useState<number | null>(null)
  const feldlaenge = system && feld !== null && system.feldlangenM.includes(feld) ? feld : system?.standardFeldlangeM ?? 2.07
  const vorschlagen = async () => {
    if (zeilen.length > 0 && !window.confirm('Der Vorschlag ersetzt die jetzige Ladeliste. Fortfahren?')) return
    const { ladeVorschlag } = await import('@/lib/ladeliste-vorschlag')
    const v = ladeVorschlag(leseZeilen(aufmass), { systemId, feldlaengeM: feldlaenge })
    if (v.positionen.length === 0) { setMeldung({ ok: false, text: 'Aus dem Aufmaß lässt sich kein Material vorschlagen. Dafür braucht es mindestens eine Flächenposition mit Länge und Höhe.' }); return }
    setZeilen(v.positionen.map(alsEingabe)); setGesichert(false); setOffen(true)
    setMeldung({ ok: true, text: `Vorschlag aus ${v.abschnitte} ${v.abschnitte === 1 ? 'Fläche' : 'Flächen'} für ${system ? `${system.hersteller} ${system.systemName}` : 'das gewählte System'}, Feldlänge ${String(feldlaenge).replace('.', ',')} m.${v.ohneVorschlag > 0 ? ` ${v.ohneVorschlag} ${v.ohneVorschlag === 1 ? 'Position' : 'Positionen'} ohne Fläche (Stück, Länge, Pauschal) sind nicht enthalten.` : ''} Bitte prüfen, anpassen und speichern.` })
  }

  const speichern = async () => {
    setLaeuft(true); setMeldung(null)
    try {
      const wert = { positionen: sauber }
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, autosave: true, data: { ladeliste: wert } }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Ladeliste konnte nicht gespeichert werden.')
      onGespeichert(wert); setGesichert(true)
      setMeldung({ ok: true, text: sauber.length === zeilen.length ? 'Ladeliste gespeichert.' : `Ladeliste gespeichert (${zeilen.length - sauber.length} Zeile(n) ohne Bezeichnung oder Menge nicht übernommen).` })
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setLaeuft(false) }
  }

  // Ans Lager geben: Aufbautag und Übergabe stehen im Projekt (data.ladelisteLager); das Lager sieht sie im Materialmanager
  const [lager, setLager] = useState<LagerFreigabe | null>(() => leseLagerFreigabe(lagerGespeichert))
  const [aufbauAm, setAufbauAm] = useState(() => leseLagerFreigabe(lagerGespeichert)?.aufbauAm ?? '')
  const lagerSpeichern = async (wert: LagerFreigabe | null) => {
    setLaeuft(true); setMeldung(null)
    try {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, autosave: true, data: { ladelisteLager: wert } }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Übergabe ans Lager konnte nicht gespeichert werden.')
      setLager(wert); onLager?.(wert)
      setMeldung({ ok: true, text: wert ? 'Die Ladeliste liegt jetzt beim Lager (Materialmanager).' : 'Die Übergabe ans Lager wurde zurückgenommen.' })
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setLaeuft(false) }
  }
  const anLagerGeben = () => { const f = geplanteFreigabe(aufbauAm, new Date().toISOString()); if ('fehler' in f) { setMeldung({ ok: false, text: f.fehler }); return } void lagerSpeichern(f) }

  return (
    <section id="cockpit-ladeliste" className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]" data-testid="ladeliste">
      <div className="flex flex-wrap items-center gap-3 px-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-slate-900">Ladeliste für das Lager</h2>
          <p className="text-xs text-slate-600">Material von Hand zusammenstellen: Artikel im Katalog suchen oder frei eintragen. Daraus entsteht die Verladeliste für das Lager.</p>
        </div>
        <button type="button" onClick={() => setOffen(!offen)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50" aria-expanded={offen} data-testid="ll-umschalten">{offen ? 'Zuklappen' : sauber.length ? `Öffnen (${sauber.length} ${sauber.length === 1 ? 'Artikel' : 'Artikel'})` : 'Ladeliste öffnen'}</button>
      </div>
      {offen && (
        <div className="mt-3 space-y-2">
          <div className="relative px-2">
            <input className={FELD} value={suche} onChange={(e) => void suchen(e.target.value)} placeholder="Artikel im Katalog suchen (Nummer oder Bezeichnung, z. B. „Stellrahmen 2,00“)" aria-label="Artikel im Katalog suchen" data-testid="ll-suche" />
            {treffer && (
              <ul className="absolute left-2 right-2 z-10 mt-1 max-h-72 overflow-y-auto rounded-md border border-slate-300 bg-white shadow-lg" data-testid="ll-treffer">
                {treffer.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">Kein Artikel gefunden. Die Zeile lässt sich unten frei eintragen.</li>}
                {treffer.map((a, i) => { const z = zeileAusKatalog(a); return (
                  <li key={`${a.nr}-${i}`}><button type="button" onClick={() => ausKatalog(a)} className="flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-sm hover:bg-slate-50"><span className="w-20 shrink-0 tabular-nums text-slate-500">{a.nr}</span><span className="min-w-0 flex-1 text-slate-900">{z.name}</span>{z.weightKg ? <span className="shrink-0 text-xs text-slate-500">{String(z.weightKg).replace('.', ',')} kg</span> : null}</button></li>
                ) })}
              </ul>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm text-slate-900">
              <thead><tr className="text-left text-xs text-slate-500"><th className="w-28 px-1 py-1">Artikelnr.</th><th className="px-1 py-1">Bezeichnung</th><th className="w-24 px-1 py-1 text-right">Menge</th><th className="w-20 px-1 py-1">Einheit</th><th className="w-28 px-1 py-1 text-right">kg je Stück</th><th className="w-8" /></tr></thead>
              <tbody>
                {zeilen.length === 0 && <tr><td colSpan={6} className="px-2 py-2 text-slate-500">Noch kein Artikel. Oben suchen oder eine freie Zeile hinzufügen.</td></tr>}
                {zeilen.map((z, i) => (
                  <tr key={i} className="border-t border-slate-100" data-testid="ll-zeile">
                    <td className="px-1 py-1"><input className={FELD} value={z.articleNumber} onChange={(e) => aendern(i, { articleNumber: e.target.value })} aria-label={`Artikelnummer Zeile ${i + 1}`} maxLength={40} /></td>
                    <td className="px-1 py-1"><input className={FELD} value={z.name} onChange={(e) => aendern(i, { name: e.target.value })} aria-label={`Bezeichnung Zeile ${i + 1}`} maxLength={200} /></td>
                    <td className="px-1 py-1"><input className={`${FELD} text-right`} inputMode="decimal" value={z.quantity} onChange={(e) => aendern(i, { quantity: e.target.value })} aria-label={`Menge Zeile ${i + 1}`} /></td>
                    <td className="px-1 py-1"><input className={FELD} value={z.unit} onChange={(e) => aendern(i, { unit: e.target.value })} aria-label={`Einheit Zeile ${i + 1}`} maxLength={20} /></td>
                    <td className="px-1 py-1"><input className={`${FELD} text-right`} inputMode="decimal" value={z.weightKg} onChange={(e) => aendern(i, { weightKg: e.target.value })} aria-label={`Gewicht Zeile ${i + 1}`} /></td>
                    <td className="px-1 py-1 text-right"><button type="button" onClick={() => { setMeldung(null); setGesichert(false); setZeilen((l) => l.filter((_, j) => j !== i)) }} className="text-xs text-slate-500 underline" aria-label={`Zeile ${i + 1} entfernen`}>×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2 px-2">
            <button type="button" disabled={zeilen.length >= MAX_LADEZEILEN} onClick={() => { setGesichert(false); setZeilen((l) => [...l, leer()]) }} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50" data-testid="ll-neu">Freie Zeile hinzufügen</button>
            {sauber.length > 0 && <span className="text-sm text-slate-700" data-testid="ll-gewicht">Gesamtgewicht: <b>{gewicht.kg.toLocaleString('de-DE', { maximumFractionDigits: 1 })} kg</b>{gewicht.ohneGewicht > 0 ? ` (${gewicht.ohneGewicht} Artikel ohne Gewicht nicht mitgerechnet)` : ''}</span>}
            {hatFlaechen && (
              <>
                <label className="flex items-center gap-1.5 text-xs text-slate-600">Gerüstsystem
                  <select className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900" value={systemId} onChange={(e) => { setSystemId(e.target.value); setFeld(null) }} data-testid="ll-system">{GERUEST_SYSTEME.map((s) => <option key={s.id} value={s.id}>{s.hersteller} {s.systemName}</option>)}</select>
                </label>
                <label className="flex items-center gap-1.5 text-xs text-slate-600">Feldlänge
                  <select className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900" value={feldlaenge} onChange={(e) => setFeld(Number(e.target.value))} data-testid="ll-feld">{(system?.feldlangenM ?? [feldlaenge]).map((f) => <option key={f} value={f}>{String(f).replace('.', ',')} m</option>)}</select>
                </label>
              </>
            )}
            {hatFlaechen && <button type="button" onClick={() => void vorschlagen()} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50" data-testid="ll-vorschlag">Vorschlag aus dem Aufmaß</button>}
            <span className="flex-1" />
            <button type="button" onClick={speichern} disabled={laeuft} className="h-9 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50" style={{ background: AKZENT }} data-testid="ll-speichern">Ladeliste speichern</button>
            {gesichert && sauber.length > 0 && <Link href={`/materialmanager?projekt=${projektId}`} className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50" data-testid="ll-verladeliste">Verladeliste (PDF/Excel) öffnen</Link>}
          </div>
          {darfLager && gesichert && sauber.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2" data-testid="ll-lager">
              <label className="flex items-center gap-2 text-sm text-slate-700">Aufbau am
                <input type="date" value={aufbauAm} onChange={(e) => setAufbauAm(e.target.value)} disabled={!!lager} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900" data-testid="ll-aufbau" />
              </label>
              {!lager && <button type="button" onClick={anLagerGeben} disabled={laeuft} className="h-9 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50" style={{ background: AKZENT }} data-testid="ll-an-lager">Ladeliste ans Lager geben</button>}
              {lager && <><span className="text-sm text-emerald-700" data-testid="ll-lager-stand">Beim Lager: {lagerHinweis(lager, lokalesDatumIso())}</span><button type="button" onClick={() => void lagerSpeichern(null)} disabled={laeuft} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50" data-testid="ll-lager-zurueck">Zurücknehmen (Termin ändern)</button></>}
            </div>
          )}
          {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`px-2 text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`}>{meldung.text}</p>}
        </div>
      )}
    </section>
  )
}
