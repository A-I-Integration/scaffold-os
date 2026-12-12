'use client'

import { useMemo, useState } from 'react'
import { abschnitteAusSchritt2, berechneAufmass } from '@/lib/aufmassblatt-pdf'
import {
  entscheideNachaufmass, leseNachaufmass, macheErsetzenRueckgaengig, nachaufmassZeilen, neuesNachaufmass, setzeNachMass,
  type Nachaufmass as NachaufmassDaten,
} from '@/lib/nachaufmass'

// Nachaufmaß nach dem Aufbau: ein zweiter Stand neben dem Angebots-Aufmaß (lib/nachaufmass.ts).
// Start als Kopie, nur die Abweichungen eintragen, Fläche beider Stände nebeneinander. Am Ende wählt das Büro:
// „ersetzt“ das Angebots-Aufmaß (die Rechnung rechnet dann mit dem Nachaufmaß) oder „bleibt daneben“.
const AKZENT = '#e8590c'
const FELD = 'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-right text-sm text-slate-900'
const m2 = (n: number) => `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`
const flaeche = (step2: Record<string, unknown>) => berechneAufmass(abschnitteAusSchritt2(step2)).gesamtM2

export default function Nachaufmass({ projektId, gespeichert, step2, darfEntscheiden, onGespeichert }: {
  projektId: string
  /** projects.data.nachaufmass */
  gespeichert: unknown
  /** aktuelles Aufmaß (projects.data.step2) */
  step2: Record<string, unknown>
  /** Büro: darf das Nachaufmaß als gültig übernehmen oder daneben stellen */
  darfEntscheiden: boolean
  /** nach dem Speichern: neuer Stand für die Seite (step2 nur, wenn es ersetzt wurde) */
  onGespeichert: (teil: { step2?: Record<string, unknown>; nachaufmass: NachaufmassDaten }) => void
}) {
  const [na, setNa] = useState<NachaufmassDaten | null>(() => leseNachaufmass(gespeichert))
  const [roh, setRoh] = useState<Record<string, string>>({})
  const [gesichert, setGesichert] = useState(true)
  const [laeuft, setLaeuft] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  const angebot = useMemo(() => flaeche(na?.stand === 'ersetzt' && na.vorher ? na.vorher : step2), [na, step2])
  const nach = useMemo(() => (na ? flaeche(na.step2) : 0), [na])
  const zeilen = useMemo(() => (na ? nachaufmassZeilen(na.step2) : []), [na])
  const vorher = useMemo(() => (na?.stand === 'ersetzt' && na.vorher ? nachaufmassZeilen(na.vorher) : nachaufmassZeilen(step2)), [na, step2])
  const offen = na?.stand === 'offen'
  const diff = Math.round((nach - angebot) * 100) / 100

  const speichereAlles = async (neu: NachaufmassDaten, step2Neu?: Record<string, unknown>) => {
    setLaeuft(true); setMeldung(null)
    try {
      const data: Record<string, unknown> = { nachaufmass: neu, ...(step2Neu ? { step2: step2Neu } : {}) }
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, autosave: true, data }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || j?.success === false) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setNa(neu); setGesichert(true); setRoh({})
      onGespeichert({ ...(step2Neu ? { step2: step2Neu } : {}), nachaufmass: neu })
      return true
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }); return false }
    finally { setLaeuft(false) }
  }

  const anlegen = async () => {
    if (await speichereAlles(neuesNachaufmass(step2, new Date().toISOString()))) setMeldung({ ok: true, text: 'Nachaufmaß angelegt: Kopie des Angebots-Aufmaßes. Trage die gemessenen Abweichungen ein.' })
  }
  const aendern = (index: number, feld: 'laenge' | 'hoehe', text: string) => {
    if (!na || !offen) return
    const schluessel = `${index}-${feld}`
    setRoh((r) => ({ ...r, [schluessel]: text }))
    const neu = setzeNachMass(na, index, feld, text)
    if (neu !== na) { setNa(neu); setGesichert(false); setMeldung(null) }
  }
  const sichern = async () => { if (na && await speichereAlles(na)) setMeldung({ ok: true, text: 'Nachaufmaß gespeichert.' }) }
  const entscheiden = async (modus: 'ersetzt' | 'daneben') => {
    if (!na) return
    const e = entscheideNachaufmass(step2, na, modus, new Date().toISOString())
    if (e.fehler || !e.patch) { setMeldung({ ok: false, text: e.fehler || 'Nicht möglich.' }); return }
    if (modus === 'ersetzt' && !window.confirm(`Das Nachaufmaß (${m2(nach)}) ersetzt das Angebots-Aufmaß (${m2(angebot)}). Die Rechnung rechnet danach mit dem Nachaufmaß. Das Angebots-Aufmaß bleibt gesichert und lässt sich zurückholen.\n\nJetzt ersetzen?`)) return
    if (await speichereAlles(e.patch.nachaufmass, e.patch.step2)) setMeldung({ ok: true, text: modus === 'ersetzt' ? 'Das Nachaufmaß ist jetzt das gültige Aufmaß.' : 'Das Nachaufmaß bleibt als zweiter Stand neben dem Angebots-Aufmaß.' })
  }
  const zurueck = async () => {
    if (!na) return
    const e = macheErsetzenRueckgaengig(na)
    if (e.fehler || !e.patch) { setMeldung({ ok: false, text: e.fehler || 'Nicht möglich.' }); return }
    if (!window.confirm('Das Angebots-Aufmaß wird wiederhergestellt. Das Nachaufmaß bleibt erhalten und wird wieder bearbeitbar.\n\nZurückholen?')) return
    if (await speichereAlles(e.patch.nachaufmass, e.patch.step2)) setMeldung({ ok: true, text: 'Das Angebots-Aufmaß gilt wieder.' })
  }

  const statusText = !na ? 'Noch kein Nachaufmaß' : na.stand === 'offen' ? 'In Arbeit' : na.stand === 'ersetzt' ? 'Ersetzt das Angebots-Aufmaß' : 'Steht daneben'

  return (
    <section id="cockpit-nachaufmass" className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]" data-testid="nachaufmass">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Nachaufmaß nach dem Aufbau</h2>
          <p className="text-sm text-slate-700">{statusText}</p>
        </div>
        {!na && <button type="button" onClick={() => void anlegen()} disabled={laeuft} className="h-10 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50" style={{ background: AKZENT }} data-testid="na-anlegen">Nachaufmaß anlegen</button>}
      </div>
      {!na && <p className="px-2 pt-2 text-xs text-slate-600">Für das Aufmaß vor Ort nach dem Aufbau, z. B. bei Neubauten. Es startet als Kopie des Angebots-Aufmaßes. Danach wählst du, ob es das Angebots-Aufmaß ersetzt oder daneben bleibt.</p>}
      {na && (
        <div className="mt-2 px-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 pr-2 font-medium">Fassade</th><th className="py-1 pr-2 text-right font-medium">Angebot Länge × Höhe</th><th className="w-28 py-1 pr-2 text-right font-medium">Nachaufmaß Länge (m)</th><th className="w-28 py-1 text-right font-medium">Nachaufmaß Höhe (m)</th></tr></thead>
              <tbody>
                {zeilen.map((z) => {
                  const v = vorher.find((x) => x.index === z.index)
                  const geaendert = !v || v.laenge !== z.laenge || v.hoehe !== z.hoehe
                  return (
                    <tr key={z.index} className={`border-t border-slate-100 ${geaendert ? 'bg-amber-50/60' : ''}`} data-testid="na-zeile">
                      <td className="py-1 pr-2 text-slate-800">{z.name}</td>
                      <td className="py-1 pr-2 text-right text-slate-500">{v ? `${v.laenge || '–'} × ${v.hoehe || '–'}` : '–'}</td>
                      <td className="py-1 pr-2"><input className={FELD} inputMode="decimal" disabled={!offen} value={roh[`${z.index}-laenge`] ?? z.laenge.replace('.', ',')} onChange={(e) => aendern(z.index, 'laenge', e.target.value)} aria-label={`${z.name} Länge`} /></td>
                      <td className="py-1"><input className={FELD} inputMode="decimal" disabled={!offen} value={roh[`${z.index}-hoehe`] ?? z.hoehe.replace('.', ',')} onChange={(e) => aendern(z.index, 'hoehe', e.target.value)} aria-label={`${z.name} Höhe`} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-slate-100 pt-2 text-sm" data-testid="na-vergleich">
            <span>Angebots-Aufmaß: <b>{m2(angebot)}</b></span>
            <span>Nachaufmaß: <b>{m2(nach)}</b></span>
            <span className={diff === 0 ? 'text-slate-600' : diff > 0 ? 'text-emerald-700' : 'text-red-700'}>Unterschied: <b>{diff > 0 ? '+' : ''}{m2(diff)}</b></span>
            <span className="text-xs text-slate-500">Fläche wie im Aufmaßblatt, inklusive Mindestlänge und Balkonabzug.</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {offen && <button type="button" onClick={() => void sichern()} disabled={laeuft || gesichert} className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50" data-testid="na-sichern">{gesichert ? 'Gespeichert' : 'Nachaufmaß speichern'}</button>}
            {offen && darfEntscheiden && <button type="button" onClick={() => void entscheiden('ersetzt')} disabled={laeuft || !gesichert} className="h-10 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50" style={{ background: AKZENT }} data-testid="na-ersetzt" title={gesichert ? undefined : 'Bitte zuerst speichern'}>Ersetzt das Angebots-Aufmaß</button>}
            {offen && darfEntscheiden && <button type="button" onClick={() => void entscheiden('daneben')} disabled={laeuft || !gesichert} className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50" data-testid="na-daneben" title={gesichert ? undefined : 'Bitte zuerst speichern'}>Bleibt daneben</button>}
            {na.stand === 'ersetzt' && darfEntscheiden && <button type="button" onClick={() => void zurueck()} disabled={laeuft} className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50" data-testid="na-zurueck">Angebots-Aufmaß zurückholen</button>}
            {offen && !darfEntscheiden && <span className="text-xs text-slate-600">Über „ersetzt“ oder „daneben“ entscheidet das Büro.</span>}
          </div>
        </div>
      )}
      {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`mt-2 px-2 text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`}>{meldung.text}</p>}
    </section>
  )
}
