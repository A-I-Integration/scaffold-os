'use client'

import { useMemo, useRef, useState } from 'react'
import { berechneFeldmass, STANDARD_SEITEN, type Feldmass, type FeldmassSeite } from '@/lib/feldmass'

// Feldmaß erfassen: je Seite jedes Feld einzeln (Feldbreite × Höhe), dazu Konsolen in lfm.
// Eingeklappt, bis die Person es braucht; die Summe steht schon in der Kopfzeile.
// Tastatur: Enter in der Höhe legt das nächste Feld an (Höhe wird vom Feld davor übernommen).

const EIN = 'w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-right text-sm text-slate-900 focus:border-[#e8590c] focus:outline-none'
const EIN_TEXT = 'w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 focus:border-[#e8590c] focus:outline-none'
const de2 = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function FeldmassErfassung({ value, onChange, onPdf }: { value: Feldmass; onChange: (f: Feldmass) => void; onPdf?: () => void }) {
  const ergebnis = useMemo(() => berechneFeldmass(value), [value])
  const [offen, setOffen] = useState(value.seiten.length > 0)
  const wurzel = useRef<HTMLDivElement>(null)

  const setSeite = (i: number, patch: Partial<FeldmassSeite>) => onChange({ ...value, seiten: value.seiten.map((s, k) => (k === i ? { ...s, ...patch } : s)) })
  const fokus = (s: number, f: number, feld: 'breite' | 'hoehe') => {
    requestAnimationFrame(() => (wurzel.current?.querySelector(`[data-fm="${s}-${f}-${feld}"]`) as HTMLInputElement | null)?.focus())
  }
  const neuesFeld = (si: number, hoehe: string) => {
    const s = value.seiten[si]
    setSeite(si, { felder: [...s.felder, { breite: '', hoehe }] })
    fokus(si, s.felder.length, 'breite')
  }
  const seiteHinzu = (name: string) => {
    onChange({ ...value, seiten: [...value.seiten, { name, felder: [{ breite: '', hoehe: '' }], konsolen: [] }] })
    setOffen(true)
    fokus(value.seiten.length, 0, 'breite')
  }
  const fehlend = STANDARD_SEITEN.filter((n) => !value.seiten.some((s) => s.name.trim() === n))
  const flaecheText = ergebnis.felderAnzahl > 0 ? `${ergebnis.felderAnzahl} Felder · ${de2(ergebnis.gesamtM2)} m²${ergebnis.konsolenLfm > 0 ? ` · Konsolen ${de2(ergebnis.konsolenLfm)} lfm` : ''}` : 'noch keine Felder'

  return (
    <div ref={wurzel} className="rounded-xl border border-slate-200 bg-white p-3" data-testid="feldmass-block">
      <button type="button" onClick={() => setOffen(!offen)} className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={offen}>
        <span className="text-sm font-semibold text-slate-900">Feldmaß je Seite (jedes Feld einzeln)</span>
        <span className="text-xs text-slate-500" data-testid="feldmass-summe">{flaecheText} {offen ? '▴' : '▾'}</span>
      </button>

      {offen && (
        <div className="mt-3 space-y-4">
          <p className="text-xs text-slate-500">
            Für Betriebe, die nach Feldmaß abrechnen: je Seite Feldbreite und Höhe eintragen (Höhe = oberster Belag + Zuschlag).
            Das Feldmaß erscheint als eigenes Blatt; die Fläche oben bleibt davon unberührt.
          </p>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Zuschlag auf den obersten Belag
            <input className="w-16 rounded-md border border-slate-300 px-2 py-1 text-right text-sm" value={value.hoehenZuschlagM} onChange={(e) => onChange({ ...value, hoehenZuschlagM: e.target.value })} data-testid="feldmass-zuschlag" />
            m
          </label>

          {value.seiten.map((s, si) => {
            const erg = ergebnis.seiten.find((x) => x.name === (s.name.trim() || `Seite ${si + 1}`)) ?? null
            return (
              <div key={si} className="rounded-lg border border-slate-200 p-2" data-testid={`feldmass-seite-${si}`}>
                <div className="mb-2 flex items-center gap-2">
                  <input className={EIN_TEXT + ' font-semibold'} value={s.name} placeholder={`Seite ${si + 1}`} onChange={(e) => setSeite(si, { name: e.target.value })} />
                  <span className="whitespace-nowrap text-xs text-slate-500">{erg ? `${de2(erg.summeM2)} m²` : ''}</span>
                  <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => onChange({ ...value, seiten: value.seiten.filter((_, k) => k !== si) })}>Seite entfernen</button>
                </div>
                <div className="grid grid-cols-[2rem_1fr_1fr_5rem_1.5rem] items-center gap-1 text-xs text-slate-500">
                  <span>Feld</span><span className="text-right">Breite (m)</span><span className="text-right">Höhe (m)</span><span className="text-right">m²</span><span />
                  {s.felder.map((f, fi) => {
                    const z = erg?.zeilen.find((_, k) => k === s.felder.slice(0, fi + 1).filter((x) => x.breite.trim() && x.hoehe.trim()).length - 1 && f.breite.trim() && f.hoehe.trim())
                    return (
                      <div key={fi} className="contents">
                        <span className="text-center">{fi + 1}</span>
                        <input data-fm={`${si}-${fi}-breite`} className={EIN} inputMode="decimal" value={f.breite} placeholder="2,57"
                          onChange={(e) => setSeite(si, { felder: s.felder.map((x, k) => (k === fi ? { ...x, breite: e.target.value } : x)) })}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fokus(si, fi, 'hoehe') } }} />
                        <input data-fm={`${si}-${fi}-hoehe`} className={EIN} inputMode="decimal" value={f.hoehe} placeholder="8,20"
                          onChange={(e) => setSeite(si, { felder: s.felder.map((x, k) => (k === fi ? { ...x, hoehe: e.target.value } : x)) })}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (fi === s.felder.length - 1) neuesFeld(si, f.hoehe); else fokus(si, fi + 1, 'breite') } }} />
                        <span className="text-right text-sm text-slate-900">{z ? de2(z.flaecheM2) : ''}</span>
                        <button type="button" aria-label={`Feld ${fi + 1} entfernen`} className="text-slate-400 hover:text-red-600" onClick={() => setSeite(si, { felder: s.felder.filter((_, k) => k !== fi) })}>✕</button>
                      </div>
                    )
                  })}
                </div>
                <button type="button" className="mt-2 text-sm font-semibold text-[#e8590c] hover:underline" onClick={() => neuesFeld(si, s.felder[s.felder.length - 1]?.hoehe ?? '')}>+ Feld</button>

                {s.konsolen.length > 0 && (
                  <div className="mt-3 grid grid-cols-[1fr_4rem_5rem_5rem_1.5rem] items-center gap-1 text-xs text-slate-500">
                    <span>Konsolen</span><span className="text-right">Anzahl</span><span className="text-right">Breite (m)</span><span className="text-right">lfm</span><span />
                    {s.konsolen.map((k, ki) => {
                      const kz = erg?.konsolen.find((_, j) => j === s.konsolen.slice(0, ki + 1).filter((x) => x.anzahl.trim() && x.breite.trim()).length - 1 && k.anzahl.trim() && k.breite.trim())
                      return (
                        <div key={ki} className="contents">
                          <input className={EIN_TEXT} value={k.bezeichnung} placeholder="Konsole groß" onChange={(e) => setSeite(si, { konsolen: s.konsolen.map((x, j) => (j === ki ? { ...x, bezeichnung: e.target.value } : x)) })} />
                          <input className={EIN} inputMode="decimal" value={k.anzahl} placeholder="4" onChange={(e) => setSeite(si, { konsolen: s.konsolen.map((x, j) => (j === ki ? { ...x, anzahl: e.target.value } : x)) })} />
                          <input className={EIN} inputMode="decimal" value={k.breite} placeholder="2,57" onChange={(e) => setSeite(si, { konsolen: s.konsolen.map((x, j) => (j === ki ? { ...x, breite: e.target.value } : x)) })} />
                          <span className="text-right text-sm text-slate-900">{kz ? de2(kz.lfm) : ''}</span>
                          <button type="button" aria-label="Konsole entfernen" className="text-slate-400 hover:text-red-600" onClick={() => setSeite(si, { konsolen: s.konsolen.filter((_, j) => j !== ki) })}>✕</button>
                        </div>
                      )
                    })}
                  </div>
                )}
                <button type="button" className="mt-2 text-sm text-slate-600 hover:underline" onClick={() => setSeite(si, { konsolen: [...s.konsolen, { bezeichnung: 'Konsole groß', anzahl: '', breite: s.felder[s.felder.length - 1]?.breite ?? '' }] })}>+ Konsolen (lfm)</button>
              </div>
            )
          })}

          <div className="flex flex-wrap items-center gap-2">
            {fehlend.map((n) => (
              <button key={n} type="button" className="rounded-md border border-slate-300 px-2 py-1 text-sm text-slate-800 hover:bg-slate-50" onClick={() => seiteHinzu(n)}>+ {n}</button>
            ))}
            <button type="button" className="rounded-md border border-slate-300 px-2 py-1 text-sm text-slate-800 hover:bg-slate-50" onClick={() => seiteHinzu('')}>+ Andere Seite</button>
            {onPdf && ergebnis.felderAnzahl > 0 && (
              <button type="button" className="ml-auto rounded-md bg-[#e8590c] px-3 py-1 text-sm font-semibold text-white hover:bg-[#d9480f]" onClick={onPdf} data-testid="feldmass-pdf">Feldmaß als PDF</button>
            )}
          </div>
          {ergebnis.unvollstaendig > 0 && <p className="text-xs text-amber-700">{ergebnis.unvollstaendig} Zeile(n) ohne Breite oder Höhe zählen noch nicht.</p>}
        </div>
      )}
    </div>
  )
}
