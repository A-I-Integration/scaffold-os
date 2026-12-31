'use client'

import { useMemo, useRef, useState } from 'react'
import { berechneFeldmass, feldFlaeche, feldHoeheM, feldWiederholung, STANDARD_SEITEN, type Feldmass, type FeldmassSeite } from '@/lib/feldmass'
import { zahlAusEingabe } from '@/lib/zahl-eingabe'
import { fasseBlattZusammen, haengeBlattAn, pruefeFeld, pruefeKonsole, type GelesenesBlatt } from '@/lib/feldmass-lesen'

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
  const dateiRef = useRef<HTMLInputElement>(null)
  const [lesen, setLesen] = useState<'aus' | 'laeuft'>('aus')
  const [lesefehler, setLesefehler] = useState('')
  const [blatt, setBlatt] = useState<GelesenesBlatt | null>(null)

  // Foto oder PDF → Bild(er) → KI liest nur Zahlen → Vorschau mit Gegenprobe; übernommen wird erst nach Klick
  const blattEinlesen = async (datei: File) => {
    setLesen('laeuft'); setLesefehler(''); setBlatt(null)
    try {
      const { dateiAlsBilder } = await import('@/lib/feldmass-datei-bild')
      const { bilder } = await dateiAlsBilder(datei)
      const alle: GelesenesBlatt = { seiten: [], hinweise: [] }
      for (const bild of bilder) {
        const res = await fetch('/api/ki-feldmass-lesen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bild }) })
        const j = await res.json().catch(() => ({}))
        if (!res.ok || !j?.success) throw new Error(j?.error || `Einlesen fehlgeschlagen (${res.status}).`)
        // Die Schnittstelle liefert die Antwort schon bereinigt (inkl. flaecheBlatt/lfmBlatt); nicht ein zweites Mal bereinigen
        alle.seiten.push(...(Array.isArray(j.seiten) ? (j.seiten as GelesenesBlatt['seiten']) : []))
        alle.hinweise.push(...(Array.isArray(j.hinweise) ? j.hinweise : []))
      }
      if (alle.seiten.length === 0) throw new Error('Auf dem Blatt konnte ich keine Feldzeilen lesen. Bitte ein schärferes, gerades Foto versuchen oder die Felder von Hand eintragen.')
      setBlatt(alle)
    } catch (e) {
      setLesefehler(e instanceof Error ? e.message : 'Einlesen fehlgeschlagen.')
    } finally { setLesen('aus') }
  }

  const setSeite = (i: number, patch: Partial<FeldmassSeite>) => onChange({ ...value, seiten: value.seiten.map((s, k) => (k === i ? { ...s, ...patch } : s)) })
  const fokus = (s: number, f: number, feld: 'anzahl' | 'breite' | 'hoehe' | 'lagen') => {
    requestAnimationFrame(() => (wurzel.current?.querySelector(`[data-fm="${s}-${f}-${feld}"]`) as HTMLInputElement | null)?.focus())
  }
  const neuesFeld = (si: number, hoehe: string, lagen = '') => {
    const s = value.seiten[si]
    setSeite(si, { felder: [...s.felder, lagen ? { breite: '', hoehe, lagen } : { breite: '', hoehe }] })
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
            Für Betriebe, die nach Feldmaß abrechnen: je Seite Feldbreite und Höhe eintragen (Höhe = oberster Belag + Zuschlag) – oder statt der Höhe die Anzahl der Gerüstlagen (Höhe = Lagen × Lagenhöhe; eine eingetragene Höhe geht vor). Gleiche Felder lassen sich in einer Zeile mit „Anzahl“ erfassen (z. B. 5 × 2,57 m).
            Das Feldmaß erscheint als eigenes Blatt; die Fläche oben bleibt davon unberührt.
          </p>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Zuschlag auf den obersten Belag
            <input className="w-16 rounded-md border border-slate-300 px-2 py-1 text-right text-sm" value={value.hoehenZuschlagM} onChange={(e) => onChange({ ...value, hoehenZuschlagM: e.target.value })} data-testid="feldmass-zuschlag" />
            m
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Höhe einer Gerüstlage
            <input className="w-16 rounded-md border border-slate-300 px-2 py-1 text-right text-sm" value={value.lagenhoeheM ?? '2,00'} onChange={(e) => onChange({ ...value, lagenhoeheM: e.target.value })} data-testid="feldmass-lagenhoehe" />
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
                <div className="grid grid-cols-[2rem_3.5rem_1fr_1fr_4rem_5rem_1.5rem] items-center gap-1 text-xs text-slate-500">
                  <span>Feld</span><span className="text-right" title="Gleiche Felder in einer Zeile, z. B. 5 × 2,57 m">Anzahl</span><span className="text-right">Breite (m)</span><span className="text-right">Höhe (m)</span><span className="text-right" title="Statt der Höhe: Anzahl Gerüstlagen">Lagen</span><span className="text-right">m²</span><span />
                  {s.felder.map((f, fi) => {
                    const b = zahlAusEingabe(f.breite)
                    const h = feldHoeheM(f, value.lagenhoeheM)
                    const zeileM2 = b > 0 && h > 0 ? Math.round(feldFlaeche(b, h) * feldWiederholung(f) * 100) / 100 : null
                    return (
                      <div key={fi} className="contents">
                        <span className="text-center">{fi + 1}</span>
                        <input data-fm={`${si}-${fi}-anzahl`} className={EIN} inputMode="numeric" value={f.anzahl ?? ''} placeholder="1" aria-label={`Anzahl Felder in Zeile ${fi + 1}`}
                          onChange={(e) => setSeite(si, { felder: s.felder.map((x, k) => (k === fi ? { ...x, anzahl: e.target.value } : x)) })}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fokus(si, fi, 'breite') } }} />
                        <input data-fm={`${si}-${fi}-breite`} className={EIN} inputMode="decimal" value={f.breite} placeholder="2,57"
                          onChange={(e) => setSeite(si, { felder: s.felder.map((x, k) => (k === fi ? { ...x, breite: e.target.value } : x)) })}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fokus(si, fi, 'hoehe') } }} />
                        <input data-fm={`${si}-${fi}-hoehe`} className={EIN} inputMode="decimal" value={f.hoehe} placeholder="8,20"
                          onChange={(e) => setSeite(si, { felder: s.felder.map((x, k) => (k === fi ? { ...x, hoehe: e.target.value } : x)) })}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fokus(si, fi, 'lagen') } }} />
                        <input data-fm={`${si}-${fi}-lagen`} className={EIN} inputMode="numeric" value={f.lagen ?? ''} placeholder="5"
                          onChange={(e) => setSeite(si, { felder: s.felder.map((x, k) => (k === fi ? { ...x, lagen: e.target.value } : x)) })}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (fi === s.felder.length - 1) neuesFeld(si, f.hoehe, f.lagen ?? ''); else fokus(si, fi + 1, 'breite') } }} />
                        <span className="text-right text-sm text-slate-900">{zeileM2 !== null ? de2(zeileM2) : ''}</span>
                        <button type="button" aria-label={`Feld ${fi + 1} entfernen`} className="text-slate-400 hover:text-red-600" onClick={() => setSeite(si, { felder: s.felder.filter((_, k) => k !== fi) })}>✕</button>
                      </div>
                    )
                  })}
                </div>
                <button type="button" className="mt-2 text-sm font-semibold text-[#e8590c] hover:underline" onClick={() => neuesFeld(si, s.felder[s.felder.length - 1]?.hoehe ?? '', s.felder[s.felder.length - 1]?.lagen ?? '')}>+ Feld</button>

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
            <button type="button" disabled={lesen === 'laeuft'} className="rounded-md border border-slate-300 px-2 py-1 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-50" onClick={() => dateiRef.current?.click()} data-testid="feldmass-einlesen">
              {lesen === 'laeuft' ? 'Blatt wird gelesen …' : 'Blatt einlesen (Foto/PDF)'}
            </button>
            <input ref={dateiRef} type="file" accept="image/*,application/pdf" className="hidden" data-testid="feldmass-datei"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void blattEinlesen(f) }} />
            {onPdf && ergebnis.felderAnzahl > 0 && (
              <button type="button" className="ml-auto rounded-md bg-[#e8590c] px-3 py-1 text-sm font-semibold text-white hover:bg-[#d9480f]" onClick={onPdf} data-testid="feldmass-pdf">Feldmaß als PDF</button>
            )}
          </div>
          {lesefehler && <p className="text-xs text-red-700" data-testid="feldmass-lesefehler">{lesefehler}</p>}
          {blatt && (() => {
            const z = fasseBlattZusammen(blatt)
            return (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-2" data-testid="feldmass-vorschau">
                <p className="text-sm font-semibold text-slate-900">Gelesen: {z.felder} Felder{z.konsolen > 0 ? `, ${z.konsolen} Konsolenzeilen` : ''}</p>
                <p className="text-xs text-slate-600">Bitte mit dem Blatt vergleichen, die KI kann Handschrift falsch lesen. {z.abweichend > 0 ? `${z.abweichend} Zeile(n) stimmen nicht mit der Fläche auf dem Blatt überein (rot).` : z.ungeprueft < z.felder + z.konsolen ? 'Alle Zeilen mit Fläche auf dem Blatt stimmen.' : ''}{z.ungeprueft > 0 ? ` ${z.ungeprueft} Zeile(n) ohne Fläche auf dem Blatt sind nicht gegengeprüft.` : ''}</p>
                {blatt.hinweise.map((h, i) => <p key={i} className="text-xs text-amber-800">{h}</p>)}
                <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                  {blatt.seiten.map((s, i) => (
                    <div key={i}>
                      <p className="text-xs font-semibold text-slate-800">{s.name}</p>
                      <div className="grid grid-cols-[1fr_1fr_1fr_1fr] gap-x-2 text-xs text-slate-700">
                        {s.felder.map((f, k) => { const p = pruefeFeld(f); return (
                          <div key={k} className={'contents ' + (p.abweichung ? 'text-red-700' : '')}>
                            <span className={p.abweichung ? 'text-red-700' : ''}>{de2(f.breite)} m</span><span className={p.abweichung ? 'text-red-700' : ''}>{de2(f.hoehe)} m</span>
                            <span className={p.abweichung ? 'font-semibold text-red-700' : ''}>= {de2(p.berechnet)} m²</span>
                            <span className="text-slate-500">{f.flaecheBlatt !== null ? `Blatt: ${de2(f.flaecheBlatt)}` : 'Blatt: –'}</span>
                          </div>) })}
                        {s.konsolen.map((k, j) => { const p = pruefeKonsole(k); return (
                          <div key={'k' + j} className="contents">
                            <span>{k.bezeichnung}</span><span>{k.anzahl} × {de2(k.breite)} m</span>
                            <span className={p.abweichung ? 'font-semibold text-red-700' : ''}>= {de2(p.berechnet)} lfm</span>
                            <span className="text-slate-500">{k.lfmBlatt !== null ? `Blatt: ${de2(k.lfmBlatt)}` : 'Blatt: –'}</span>
                          </div>) })}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex gap-2">
                  <button type="button" className="rounded-md bg-[#e8590c] px-3 py-1 text-sm font-semibold text-white hover:bg-[#d9480f]" data-testid="feldmass-uebernehmen"
                    onClick={() => { onChange(haengeBlattAn(value, blatt)); setBlatt(null) }}>Übernehmen (als neue Seiten)</button>
                  <button type="button" className="rounded-md border border-slate-300 px-3 py-1 text-sm text-slate-800 hover:bg-white" onClick={() => setBlatt(null)}>Verwerfen</button>
                </div>
              </div>
            )
          })()}
          {ergebnis.unvollstaendig > 0 && <p className="text-xs text-amber-700">{ergebnis.unvollstaendig} Zeile(n) ohne Breite oder Höhe zählen noch nicht.</p>}
        </div>
      )}
    </div>
  )
}
