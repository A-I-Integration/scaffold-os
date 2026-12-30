'use client'

import { useState } from 'react'
import { FESTE_REGELN, WOCHENTAGE, baueAnweisung, pruefeRegeln, type Regeln } from '@/lib/telefon-regeln'

// SCAFFOLD OS – Telefon: Gesprächsregeln bearbeiten (nur Admin), standardmäßig eingeklappt
const FELD = 'w-full rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm'

export default function TelefonRegeln({ start, firma, sendet, speichern }: { start: Regeln; firma: string; sendet: boolean; speichern: (r: Regeln) => Promise<boolean> }) {
  const [r, setR] = useState<Regeln>(start)
  const [meldung, setMeldung] = useState('')
  const setze = <K extends keyof Regeln>(k: K, v: Regeln[K]) => { setMeldung(''); setR((alt) => ({ ...alt, [k]: v })) }
  const ab = async () => {
    const p = pruefeRegeln(r)
    if ('fehler' in p) { setMeldung(p.fehler); return }
    setMeldung((await speichern(p.wert)) ? 'Gespeichert.' : 'Nicht gespeichert. Die Meldung steht oben auf der Seite.')
  }
  return (
    <details className="rounded-xl border border-black/10 bg-white p-4" data-testid="telefon-regeln">
      <summary className="cursor-pointer text-sm font-semibold">Gesprächsregeln</summary>
      <form className="mt-3 space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); void ab() }}>
        <p className="text-amber-900">Die Regeln wirken erst, wenn die Telefonnummer angebunden ist.</p>
        <label className="block font-semibold">Begrüßung
          <textarea className={`${FELD} mt-1 font-normal`} rows={2} value={r.begruessung} onChange={(e) => setze('begruessung', e.target.value)} data-testid="regel-begruessung" />
          <span className="block text-xs font-normal text-[#86868b]">{'{firma}'} wird durch den Firmennamen ersetzt.</span>
        </label>
        <fieldset>
          <legend className="font-semibold">Bürozeiten</legend>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            {WOCHENTAGE.map((t, i) => (
              <label key={t} className="flex items-center gap-1">
                <input type="checkbox" checked={r.tage.includes(i)} onChange={(e) => setze('tage', e.target.checked ? [...r.tage, i].sort() : r.tage.filter((x) => x !== i))} />{t}
              </label>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input type="time" aria-label="Bürozeit von" className={`${FELD} w-32`} value={r.von} onChange={(e) => setze('von', e.target.value)} />
            <span>bis</span>
            <input type="time" aria-label="Bürozeit bis" className={`${FELD} w-32`} value={r.bis} onChange={(e) => setze('bis', e.target.value)} />
          </div>
        </fieldset>
        <label className="block font-semibold">KI geht dran nach (Sekunden)
          <input type="number" min={5} max={60} className={`${FELD} mt-1 w-32 font-normal`} value={r.klingeln_sek} onChange={(e) => setze('klingeln_sek', Number(e.target.value))} />
          <span className="block text-xs font-normal text-[#86868b]">Merkwert: Die Rufumleitung selbst wird beim Telefonanbieter eingestellt.</span>
        </label>
        <label className="block font-semibold">Notfallnummer
          <input className={`${FELD} mt-1 font-normal`} placeholder="Bereitschaftshandy, nicht die Hauptnummer" value={r.notfall_nummer} onChange={(e) => setze('notfall_nummer', e.target.value)} data-testid="regel-notfall" />
        </label>
        <label className="block font-semibold">Hinweise an die KI (optional)
          <textarea className={`${FELD} mt-1 font-normal`} rows={3} placeholder="z. B. Wir arbeiten im Umkreis von 50 km." value={r.zusatz} onChange={(e) => setze('zusatz', e.target.value)} />
        </label>
        <div>
          <p className="font-semibold">Feste Regeln (nicht abschaltbar)</p>
          <ul className="mt-1 list-disc pl-5 text-[#424245]">{FESTE_REGELN.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        <details>
          <summary className="cursor-pointer text-xs font-semibold">Vorschau: So wird die KI angewiesen</summary>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-[#fafafa] p-3 text-xs" data-testid="regel-vorschau">{baueAnweisung(r, firma, new Date())}</pre>
        </details>
        <button type="submit" disabled={sendet} className="rounded-xl bg-[#e8590c] px-4 py-2.5 font-semibold text-white disabled:opacity-50" data-testid="regel-speichern">Regeln speichern</button>
        {meldung && <p role="status">{meldung}</p>}
      </form>
    </details>
  )
}
