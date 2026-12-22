'use client'

import { useMemo, useState } from 'react'
import {
  ANFORDERUNG_MAX, BEDARF_FRAGEN, NOTIZ_MAX, QUELLEN, QUELLE_LABEL, bedarfStand, bereinigeBedarf, fuegeAnforderungHinzu, sortiereAnforderungen,
  type AnforderungQuelle, type Bedarf, type BedarfKey, type BedarfWert,
} from '@/lib/bedarfsanalyse'

// ============================================================
// SCAFFOLD OS – Bedarfsanalyse und Anforderungsprotokoll an der Anfrage. Gedächtnisstütze, keine Sperre.
// ============================================================

const heute = () => new Date().toISOString().slice(0, 10)
const de = (iso: string) => (iso ? iso.split('-').reverse().join('.') : '–')
const WERT_LABEL: Record<BedarfWert, string> = { ja: 'Ja', nein: 'Nein', unklar: 'Unklar' }
const knopf = 'rounded-lg border border-black/10 bg-[#f5f5f7] px-3 py-1.5 text-sm hover:bg-black/5 disabled:opacity-50'

export default function BedarfPanel({ projektId, wert, onWert }: { projektId: string; wert: Bedarf; onWert: (b: Bedarf) => void }) {
  const [b, setB] = useState<Bedarf>(wert)
  const [neu, setNeu] = useState<{ datum: string; quelle: AnforderungQuelle; text: string }>({ datum: heute(), quelle: 'telefon', text: '' })
  const [busy, setBusy] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const geaendert = JSON.stringify(bereinigeBedarf(b)) !== JSON.stringify(wert)
  const stand = useMemo(() => bedarfStand(b), [b])
  const gruppen = useMemo(() => [...new Set(BEDARF_FRAGEN.map((f) => f.gruppe))], [])

  const setAntwort = (key: BedarfKey, w: BedarfWert | null, notiz?: string) => setB((alt) => {
    const antworten = { ...alt.antworten }
    const bisher = antworten[key]
    if (w === null && notiz === undefined) delete antworten[key]
    else antworten[key] = { wert: w ?? bisher?.wert ?? 'unklar', notiz: notiz ?? bisher?.notiz ?? '' }
    return { ...alt, antworten }
  })

  function hinzufuegen() {
    setMeldung(null)
    const r = fuegeAnforderungHinzu(b, neu, `n${Date.now().toString(36)}`)
    if (!r.ok) { setMeldung({ ok: false, text: r.fehler }); return }
    setB(r.bedarf); setNeu({ ...neu, text: '' })
  }

  async function sichern() {
    setMeldung(null); setBusy(true)
    const sauber = bereinigeBedarf(b)
    try {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, data: { bedarf: sauber } }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      onWert(sauber); setB(sauber)
      setMeldung({ ok: true, text: 'Bedarfsanalyse gespeichert.' })
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Keine Verbindung zum Server.' }) }
    setBusy(false)
  }

  return (
    <section className="rounded-xl border border-black/10 bg-white p-4 space-y-4" data-testid="bedarfsanalyse">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Bedarfsanalyse und Anforderungen</h2>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs" data-testid="bedarf-stand">{stand.text}</span>
      </div>

      {gruppen.map((g) => (
        <div key={g} className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{g}</h3>
          <ul className="space-y-2">
            {BEDARF_FRAGEN.filter((f) => f.gruppe === g).map((f) => {
              const a = b.antworten[f.key]
              return (
                <li key={f.key} className="space-y-1" data-testid={`bedarf-${f.key}`}>
                  <p className="text-sm">{f.text}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {(['ja', 'nein', 'unklar'] as BedarfWert[]).map((w) => (
                      <button key={w} type="button" aria-pressed={a?.wert === w} onClick={() => (a?.wert === w ? setAntwort(f.key, null) : setAntwort(f.key, w))}
                        className={`rounded-lg border px-3 py-1 text-sm ${a?.wert === w ? 'border-[#e8590c] bg-[#fff4ec] font-semibold' : 'border-black/10 bg-white hover:bg-black/5'}`} data-testid={`bedarf-${f.key}-${w}`}>{WERT_LABEL[w]}</button>
                    ))}
                    {a && <input value={a.notiz} maxLength={NOTIZ_MAX} onChange={(e) => setAntwort(f.key, null, e.target.value)} placeholder="Notiz (optional)" className="min-w-0 flex-1 rounded-lg border border-black/15 px-2 py-1 text-sm" aria-label={`Notiz zu: ${f.text}`} data-testid={`bedarf-${f.key}-notiz`} />}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ))}

      <div className="space-y-2 border-t border-black/10 pt-3" data-testid="anforderungsprotokoll">
        <h3 className="text-sm font-semibold">Anforderungsprotokoll</h3>
        <p className="text-xs text-slate-600">Was der Kunde verlangt hat, mit Datum und Weg. „Berücksichtigt“ hakst du ab, wenn es im Angebot steht.</p>
        {b.anforderungen.length === 0 ? <p className="text-sm text-slate-600" data-testid="anforderung-leer">Noch keine Anforderungen eingetragen.</p> : (
          <ul className="divide-y divide-black/10 rounded-lg border border-black/10">
            {sortiereAnforderungen(b.anforderungen).map((x) => (
              <li key={x.id} className="flex flex-wrap items-start gap-2 px-3 py-2 text-sm" data-testid="anforderung-zeile">
                <input type="checkbox" className="mt-1" checked={x.beruecksichtigt} onChange={(e) => setB({ ...b, anforderungen: b.anforderungen.map((y) => (y.id === x.id ? { ...y, beruecksichtigt: e.target.checked } : y)) })} aria-label="Berücksichtigt" data-testid="anforderung-erledigt" />
                <div className="min-w-0 flex-1">
                  <p className={x.beruecksichtigt ? 'text-slate-500 line-through' : ''}>{x.text}</p>
                  <p className="text-xs text-slate-500">{de(x.datum)} · {QUELLE_LABEL[x.quelle]}</p>
                </div>
                <button type="button" className="text-xs text-red-700 underline" onClick={() => setB({ ...b, anforderungen: b.anforderungen.filter((y) => y.id !== x.id) })} data-testid="anforderung-loeschen">Entfernen</button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-[9rem_9rem_1fr_auto]">
          <input type="date" value={neu.datum} onChange={(e) => setNeu({ ...neu, datum: e.target.value })} className="rounded-lg border border-black/15 px-2 py-1.5 text-sm" aria-label="Datum" data-testid="anforderung-datum" />
          <select value={neu.quelle} onChange={(e) => setNeu({ ...neu, quelle: e.target.value as AnforderungQuelle })} className="rounded-lg border border-black/15 px-2 py-1.5 text-sm" aria-label="Weg" data-testid="anforderung-quelle">
            {QUELLEN.map((q) => <option key={q} value={q}>{QUELLE_LABEL[q]}</option>)}
          </select>
          <input value={neu.text} maxLength={ANFORDERUNG_MAX} onChange={(e) => setNeu({ ...neu, text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); hinzufuegen() } }} placeholder="Anforderung des Kunden, z. B. Schutzdach über dem Eingang" className="rounded-lg border border-black/15 px-2 py-1.5 text-sm" aria-label="Anforderung" data-testid="anforderung-text" />
          <button type="button" className={knopf} onClick={hinzufuegen} data-testid="anforderung-hinzufuegen">Eintragen</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !geaendert} onClick={() => void sichern()} className="rounded-lg bg-[#e8590c] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#d9480f] disabled:opacity-50" data-testid="bedarf-speichern">{busy ? 'Speichert …' : 'Speichern'}</button>
        {geaendert && <span className="text-xs text-amber-700" data-testid="bedarf-ungespeichert">Nicht gespeichert</span>}
        {meldung && <span role={meldung.ok ? 'status' : 'alert'} className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`} data-testid="bedarf-meldung">{meldung.text}</span>}
      </div>
    </section>
  )
}
