'use client'

import { use, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { speicherKnopf } from '@/lib/speicher-knopf'
import { dekodiereGaeb, kodiereGaeb, lesePreis, leseLv, preisText, rechneSummen, runde2, schreibeX84, x84Name, type Lv } from '@/lib/gaeb-angebot'
import { DATEI_STATUS_LABEL, type DateiStatus } from '@/lib/ausschreibung'

// ============================================================
// SCAFFOLD OS – Ausschreibung, Paket 3: Leistungsverzeichnis (GAEB X83) kalkulieren und als Angebotsdatei (X84) zurückgeben
// Die Datei der Vergabestelle wird im Browser gelesen. Eingetragen werden Einheitspreise je Position; Gesamtbeträge und Summen rechnet
// die Seite. Die X84-Datei ist die Originaldatei mit den Preisen, sonst unverändert.
// ============================================================

interface Datei { id: string; name: string; status: DateiStatus; werte: Record<string, string | boolean> | null }
const UST = 19
const eur = (n: number) => `${preisText(n)} €`
const mengeText = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 3 })

export default function GaebSeite({ params }: { params: Promise<{ id: string; dateiId: string }> }) {
  const { id, dateiId } = use(params)
  const [datei, setDatei] = useState<Datei | null>(null)
  const [titel, setTitel] = useState('')
  const [lv, setLv] = useState<Lv | null>(null)
  const [eingabe, setEingabe] = useState<Record<number, string>>({})
  const [offenText, setOffenText] = useState<Record<number, boolean>>({})
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [geaendert, setGeaendert] = useState(false)
  const [gespeichert, setGespeichert] = useState(false)
  const [arbeit, setArbeit] = useState('')
  const original = useRef('')

  useEffect(() => {
    let aktuell = true
    ;(async () => {
      try {
        const [aj, uj] = await Promise.all([
          fetch(`/api/ausschreibungen?id=${id}`, { cache: 'no-store' }).then((r) => r.json()),
          fetch(`/api/ausschreibungen?datei=${dateiId}`, { cache: 'no-store' }).then((r) => r.json()),
        ])
        if (!aj.success) throw new Error(aj.error || 'Die Ausschreibung konnte nicht geladen werden.')
        const d = (aj.dateien as Datei[]).find((x) => x.id === dateiId)
        if (!d) throw new Error('Diese Datei gehört nicht zu der Ausschreibung.')
        if (!uj.success) throw new Error(uj.error || 'Die Datei konnte nicht geöffnet werden.')
        const antwort = await fetch(uj.url)
        if (!antwort.ok) throw new Error('Die Datei konnte nicht geladen werden.')
        const xml = dekodiereGaeb(new Uint8Array(await antwort.arrayBuffer()))
        const gelesen = leseLv(xml)
        if (!aktuell) return
        original.current = xml
        // Stand: Preise aus der Datei, überlagert von den gespeicherten Eingaben
        const start: Record<number, string> = {}
        for (const p of gelesen.positionen) start[p.index] = p.preis != null && p.preis > 0 ? preisText(p.preis) : ''
        for (const [k, v] of Object.entries(d.werte ?? {})) if (typeof v === 'string' && Number(k) in start) start[Number(k)] = v
        setDatei(d); setTitel(aj.ausschreibung?.titel || ''); setLv(gelesen); setEingabe(start)
      } catch (e) { if (aktuell) setFehler((e as Error).message) }
    })()
    return () => { aktuell = false }
  }, [id, dateiId])

  useEffect(() => {
    if (!geaendert) return
    const warnen = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warnen)
    return () => window.removeEventListener('beforeunload', warnen)
  }, [geaendert])

  const preise = useMemo(() => { const p: Record<number, number | null> = {}; for (const [k, v] of Object.entries(eingabe)) p[Number(k)] = lesePreis(v); return p }, [eingabe])
  const summen = useMemo(() => (lv ? rechneSummen(lv, preise) : null), [lv, preise])
  const ungueltig = useMemo(() => Object.entries(eingabe).filter(([, v]) => v.trim() !== '' && lesePreis(v) === null).map(([k]) => Number(k)), [eingabe])

  async function speichere(status?: DateiStatus): Promise<boolean> {
    if (!datei || !summen) return false
    if (ungueltig.length) { setMeldung({ ok: false, text: `${ungueltig.length} Preis(e) sind keine gültige Zahl (rot markiert).` }); return false }
    if (status === 'fertig' && summen.offen > 0 && !window.confirm(`${summen.offen} Position(en) haben noch keinen Preis. Trotzdem als fertig markieren?`)) return false
    setArbeit('Speichert …'); setMeldung(null)
    try {
      const neu = status ?? (datei.status === 'offen' ? 'in_arbeit' : datei.status)
      const r = await fetch('/api/ausschreibungen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ datei_id: datei.id, werte: eingabe, summe_netto: summen.netto, status: neu }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Speichern fehlgeschlagen (SQL phase-173 ausgeführt?).')
      setDatei({ ...datei, status: j.datei.status, werte: j.datei.werte }); setGeaendert(false); setGespeichert(true)
      setMeldung({ ok: true, text: status === 'fertig' ? 'Gespeichert und als fertig markiert.' : 'Gespeichert.' })
      return true
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }); return false } finally { setArbeit('') }
  }

  function ladeHerunter() {
    if (!datei || !lv || !summen) return
    if (ungueltig.length) { setMeldung({ ok: false, text: `${ungueltig.length} Preis(e) sind keine gültige Zahl (rot markiert).` }); return }
    if (summen.offen > 0 && !window.confirm(`${summen.offen} Position(en) haben noch keinen Preis und stehen ohne Preis in der Angebotsdatei. Trotzdem herunterladen?`)) return
    try {
      const bytes = kodiereGaeb(schreibeX84(original.current, preise))
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/xml' }))
      const a = document.createElement('a'); a.href = url; a.download = x84Name(datei.name); document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message || 'Die Angebotsdatei konnte nicht erstellt werden.' }) }
  }

  if (fehler) return <main className="mx-auto max-w-5xl p-4"><div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{fehler}</div><Link href={`/ausschreibungen/${id}`} className="mt-3 inline-block text-sm text-blue-700 underline">Zurück zur Ausschreibung</Link></main>
  if (!lv || !datei || !summen) return <main className="mx-auto max-w-5xl p-4 text-sm text-slate-500">Leistungsverzeichnis wird geöffnet …</main>

  const ust = runde2(summen.netto * UST / 100)
  return (
    <main className="mx-auto max-w-5xl p-4 text-slate-900">
      <Link href={`/ausschreibungen/${id}`} className="text-sm text-blue-700 hover:underline" onClick={(e) => { if (geaendert && !window.confirm('Die Änderungen sind noch nicht gespeichert. Trotzdem verlassen?')) e.preventDefault() }}>← {titel || 'Zur Ausschreibung'}</Link>
      <div className="sticky top-0 z-10 -mx-4 mt-2 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold" data-testid="gaeb-titel">{lv.bezeichnung || datei.name}</h1>
            <p className="text-xs text-slate-600">{lv.positionen.length - summen.offen} von {lv.positionen.length} Positionen mit Preis · Angebotssumme netto <strong data-testid="gaeb-netto">{eur(summen.netto)}</strong> · brutto {eur(runde2(summen.netto + ust))} · Stand: {DATEI_STATUS_LABEL[datei.status]}{geaendert ? ' · nicht gespeicherte Änderungen' : ''}</p>
          </div>
          <button type="button" disabled={!!arbeit} onClick={() => void speichere()} className={`rounded-md px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60 ${speicherKnopf(geaendert, gespeichert, arbeit === 'Speichert …' ? arbeit : '').klasse}`} data-testid="gaeb-speichern" data-zustand={speicherKnopf(geaendert, gespeichert, arbeit === 'Speichert …' ? arbeit : '').zustand}>{speicherKnopf(geaendert, gespeichert, arbeit === 'Speichert …' ? arbeit : '').text}</button>
          <button type="button" disabled={!!arbeit} onClick={ladeHerunter} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-60" data-testid="gaeb-x84">Angebotsdatei (X84) herunterladen</button>
          <button type="button" disabled={!!arbeit} onClick={() => void speichere(datei.status === 'fertig' ? 'in_arbeit' : 'fertig')} className="rounded-md border border-green-300 px-3 py-1.5 text-sm text-green-800 hover:bg-green-50 disabled:opacity-60">{datei.status === 'fertig' ? 'Wieder öffnen' : 'Als fertig markieren'}</button>
        </div>
        {meldung && <div className={`mt-2 rounded border px-3 py-1.5 text-sm ${meldung.ok ? 'border-green-200 bg-green-50 text-green-700' : 'border-red-200 bg-red-50 text-red-700'}`}>{meldung.text}</div>}
      </div>
      <p className="my-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Einheitspreis netto je Position eintragen; Gesamtbetrag und Summen werden gerechnet. Die Angebotsdatei (X84) ist die Datei der Vergabestelle mit deinen Preisen.
        Die Angebotssumme brutto ({UST} % Umsatzsteuer) wird beim Vorbelegen in das Angebotsschreiben übernommen.
      </p>

      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
        <table className="w-full text-sm" data-testid="gaeb-tabelle">
          <thead className="bg-slate-50 text-left text-slate-600"><tr><th className="px-3 py-2 font-medium">OZ</th><th className="px-3 py-2 font-medium">Leistung</th><th className="px-3 py-2 text-right font-medium">Menge</th><th className="px-3 py-2 font-medium">Einheit</th><th className="px-3 py-2 text-right font-medium">Einheitspreis €</th><th className="px-3 py-2 text-right font-medium">Gesamt €</th></tr></thead>
          <tbody>
            {lv.titel.map((t) => {
              const eigene = lv.positionen.filter((p) => p.titel === t.index)
              return [
                <tr key={`t${t.index}`} className="border-t border-slate-200 bg-slate-100">
                  <td className="px-3 py-1.5 font-mono text-xs">{t.oz}</td>
                  <td className="px-3 py-1.5 font-semibold" colSpan={4} style={{ paddingLeft: `${0.75 + (t.ebene - 1) * 0.9}rem` }}>{t.text || 'Titel'}</td>
                  <td className="px-3 py-1.5 text-right font-semibold whitespace-nowrap">{preisText(summen.jeTitel[t.index])}</td>
                </tr>,
                ...eigene.map((p) => {
                  const falsch = ungueltig.includes(p.index), g = summen.jePosition[p.index]
                  return (
                    <tr key={`p${p.index}`} className="border-t border-slate-100 align-top" data-testid="gaeb-position">
                      <td className="px-3 py-1.5 font-mono text-xs whitespace-nowrap">{p.oz}</td>
                      <td className="px-3 py-1.5">
                        <button type="button" className="text-left hover:underline" onClick={() => setOffenText((o) => ({ ...o, [p.index]: !o[p.index] }))} title="Langtext zeigen">{p.kurztext || '(ohne Kurztext)'}</button>
                        {p.ohneGesamt && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">Wahl-/Alternativposition, zählt nicht in die Summe</span>}
                        {offenText[p.index] && <p className="mt-1 whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs text-slate-700">{p.langtext || 'Kein Langtext.'}</p>}
                      </td>
                      <td className="px-3 py-1.5 text-right whitespace-nowrap">{mengeText(p.menge)}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap">{p.einheit}</td>
                      <td className="px-3 py-1 text-right"><input inputMode="decimal" className={`w-28 rounded border px-2 py-1 text-right text-sm ${falsch ? 'border-red-500 bg-red-50' : eingabe[p.index]?.trim() ? 'border-slate-300 bg-white' : 'border-blue-300 bg-blue-50'}`} value={eingabe[p.index] ?? ''} onChange={(e) => { setEingabe((x) => ({ ...x, [p.index]: e.target.value })); setGeaendert(true) }} onBlur={(e) => { const n = lesePreis(e.target.value); if (n !== null) setEingabe((x) => ({ ...x, [p.index]: preisText(n) })) }} aria-label={`Einheitspreis ${p.oz}`} data-testid="gaeb-ep" /></td>
                      <td className="px-3 py-1.5 text-right whitespace-nowrap">{g == null ? '—' : preisText(g)}</td>
                    </tr>
                  )
                }),
              ]
            })}
            {lv.positionen.filter((p) => p.titel < 0).map((p) => (
              <tr key={`p${p.index}`} className="border-t border-slate-100 align-top"><td className="px-3 py-1.5 font-mono text-xs">{p.oz}</td><td className="px-3 py-1.5">{p.kurztext}</td><td className="px-3 py-1.5 text-right">{mengeText(p.menge)}</td><td className="px-3 py-1.5">{p.einheit}</td>
                <td className="px-3 py-1 text-right"><input inputMode="decimal" className="w-28 rounded border border-slate-300 px-2 py-1 text-right text-sm" value={eingabe[p.index] ?? ''} onChange={(e) => { setEingabe((x) => ({ ...x, [p.index]: e.target.value })); setGeaendert(true) }} aria-label={`Einheitspreis ${p.oz}`} /></td>
                <td className="px-3 py-1.5 text-right">{summen.jePosition[p.index] == null ? '—' : preisText(summen.jePosition[p.index])}</td></tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-slate-300 bg-slate-50 text-right">
            <tr><td colSpan={5} className="px-3 py-1.5">Angebotssumme netto</td><td className="px-3 py-1.5 font-semibold whitespace-nowrap">{eur(summen.netto)}</td></tr>
            <tr><td colSpan={5} className="px-3 py-1.5">Umsatzsteuer {UST} %</td><td className="px-3 py-1.5 whitespace-nowrap">{eur(ust)}</td></tr>
            <tr><td colSpan={5} className="px-3 py-1.5 font-semibold">Angebotssumme brutto</td><td className="px-3 py-1.5 font-bold whitespace-nowrap">{eur(runde2(summen.netto + ust))}</td></tr>
          </tfoot>
        </table>
      </div>
    </main>
  )
}
