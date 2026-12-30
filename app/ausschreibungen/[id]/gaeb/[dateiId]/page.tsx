'use client'

import { use, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { speicherKnopf } from '@/lib/speicher-knopf'
import { dekodiereGaeb, kodiereGaeb, lesePreis, leseLv, preisText, rechneSummen, runde2, schreibeX84, x84Name, type Lv } from '@/lib/gaeb-angebot'
import { DATEI_STATUS_LABEL, type DateiStatus } from '@/lib/ausschreibung'
import { erkenneStandgeruestTeilleistung, lvVorschlagMitGedaechtnis, type Preisgedaechtnis } from '@/lib/lv-vorschlag'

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
  // Preisvorschläge für das Standgerüst: welche Felder ein Vorschlag sind (mit Rechenweg), der eingegebene Vorhaltesatz, Rückmeldung
  const [vorschlag, setVorschlag] = useState<Record<number, string>>({})
  const [vorhaltesatz, setVorhaltesatz] = useState('')
  const [vorschlagText, setVorschlagText] = useState('')
  useEffect(() => { try { const v = window.localStorage.getItem('lv-vorhaltesatz'); if (v) setVorhaltesatz(v) } catch { /* Speicher gesperrt: der Satz wird dann nicht gemerkt */ } }, [])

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

  /** Setzt für Aufbau, Abbau und (mit eingegebenem Satz) Vorhaltung des Standgerüsts einen Vorschlag – nur in leere Felder. */
  async function setzeVorschlaege() {
    if (!lv) return
    setVorschlagText('')
    let stundensatz: number | null = null, stundenProQm: number | null = null
    let gedaechtnis: Preisgedaechtnis = {}, gedaechtnisFehlt = false
    try {
      const j = await fetch('/api/company', { cache: 'no-store' }).then((r) => r.json())
      if (j?.success && j.company) { stundensatz = Number(j.company.calc_hourly_rate) || null; stundenProQm = Number(j.company.calc_hours_per_sqm) || null }
    } catch { /* ohne Einstellungen gelten die Standardwerte der Kalkulation */ }
    try {
      const g = await fetch('/api/lv-preise', { cache: 'no-store' }).then((r) => r.json())
      if (g?.success) { gedaechtnis = g.preise ?? {}; gedaechtnisFehlt = !!g.tabelleFehlt }
    } catch { /* ohne gemerkte Preise bleibt nur die Berechnung */ }
    const satz = lesePreis(vorhaltesatz)
    const neu = { ...eingabe }, markiert = { ...vorschlag }
    let gesetzt = 0, belegt = 0, ohneSatz = 0, ausGedaechtnis = 0
    for (const p of lv.positionen) {
      const v = lvVorschlagMitGedaechtnis(p.kurztext, p.einheit, { stundensatz, stundenProQm, vorhaltesatzProQmWoche: satz }, gedaechtnis)
      if (!v) { if (erkenneStandgeruestTeilleistung(p.kurztext, p.einheit) === 'vorhaltung') ohneSatz++; continue }
      if ((eingabe[p.index] ?? '').trim() !== '') { belegt++; continue }
      neu[p.index] = preisText(v.preis); markiert[p.index] = v.hinweis; gesetzt++; if (v.art === 'gemerkt') ausGedaechtnis++
    }
    setEingabe(neu); setVorschlag(markiert); if (gesetzt) setGeaendert(true)
    const quelle = stundensatz && stundenProQm ? 'Stundensatz und Montagestunden aus deinen Firmeneinstellungen' : 'Standardwerte der Kalkulation (65 €/h, 2,0 h/m²), weil in den Firmeneinstellungen nichts hinterlegt ist'
    const berechnet = gesetzt - ausGedaechtnis
    const teile = [`${gesetzt} ${gesetzt === 1 ? 'Vorschlag' : 'Vorschläge'} eingesetzt.`]
    if (ausGedaechtnis) teile.push(`${ausGedaechtnis} davon aus deinen gemerkten Preisen.`)
    if (berechnet) teile.push(`${berechnet} berechnet (${quelle}).`)
    if (gedaechtnisFehlt) teile.push('Das Preisgedächtnis ist noch nicht eingerichtet (SQL phase-240-lv-preisgedaechtnis.sql ausführen).')
    if (belegt) teile.push(`${belegt} Position${belegt === 1 ? '' : 'en'} hatten schon einen Preis und blieben unverändert.`)
    if (ohneSatz) teile.push(`Für ${ohneSatz} Vorhaltungs-Position${ohneSatz === 1 ? '' : 'en'} fehlt der Vorhaltesatz: bitte oben eintragen.`)
    setVorschlagText(teile.join(' '))
  }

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
      let gemerktText = ''
      if (status === 'fertig' && lv) {
        // Ein als fertig markiertes Verzeichnis gilt als bestätigt: die Preise werden für das nächste Verzeichnis gemerkt.
        try {
          const positionen = lv.positionen.filter((p) => (preise[p.index] ?? 0) > 0).map((p) => ({ kurztext: p.kurztext, einheit: p.einheit, preis: preise[p.index] }))
          const rj = await fetch('/api/lv-preise', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ positionen }) }).then((x) => x.json())
          gemerktText = rj?.success ? ` ${rj.gemerkt} Preise für das nächste Verzeichnis gemerkt.` : ` Die Preise konnten nicht gemerkt werden: ${rj?.error || 'unbekannter Fehler'}`
        } catch { gemerktText = ' Die Preise konnten nicht gemerkt werden.' }
      }
      setMeldung({ ok: true, text: (status === 'fertig' ? 'Gespeichert und als fertig markiert.' : 'Gespeichert.') + gemerktText })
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

      <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-slate-700" data-testid="gaeb-vorschlag-leiste">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block"><span className="block font-medium">Vorhaltesatz Standgerüst, € je m² und Woche</span>
            <input inputMode="decimal" className="mt-0.5 w-28 rounded border border-slate-300 bg-white px-2 py-1 text-right text-sm" value={vorhaltesatz} onChange={(e) => { setVorhaltesatz(e.target.value); try { window.localStorage.setItem('lv-vorhaltesatz', e.target.value) } catch { /* nicht merken */ } }} aria-label="Vorhaltesatz Standgerüst" data-testid="gaeb-vorhaltesatz" /></label>
          <button type="button" onClick={() => void setzeVorschlaege()} className="rounded-md border border-amber-400 bg-white px-3 py-1.5 text-sm font-semibold text-amber-900 hover:bg-amber-100" data-testid="gaeb-vorschlaege">Vorschläge einsetzen</button>
        </div>
        <p className="mt-1.5 text-slate-600">Vorschläge: gemerkte Preise aus früheren Angeboten, sonst Berechnung für Aufbau, Abbau und Gebrauchsüberlassung des Standgerüsts (dafür der Vorhaltesatz) und für die Monteurstunden. Es werden nur leere Preisfelder gefüllt; Vorschläge sind gelb markiert und jederzeit änderbar. Wer das Verzeichnis als fertig markiert, dessen Preise merkt sich die App für das nächste.</p>
        {vorschlagText && <p className="mt-1 font-medium text-amber-900" data-testid="gaeb-vorschlag-text">{vorschlagText}</p>}
      </div>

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
                      <td className="px-3 py-1 text-right"><input inputMode="decimal" className={`w-28 rounded border px-2 py-1 text-right text-sm ${falsch ? 'border-red-500 bg-red-50' : vorschlag[p.index] ? 'border-amber-400 bg-amber-50' : eingabe[p.index]?.trim() ? 'border-slate-300 bg-white' : 'border-blue-300 bg-blue-50'}`} value={eingabe[p.index] ?? ''} onChange={(e) => { setEingabe((x) => ({ ...x, [p.index]: e.target.value })); setGeaendert(true); if (vorschlag[p.index]) setVorschlag((x) => { const n = { ...x }; delete n[p.index]; return n }) }} onBlur={(e) => { const n = lesePreis(e.target.value); if (n !== null) setEingabe((x) => ({ ...x, [p.index]: preisText(n) })) }} aria-label={`Einheitspreis ${p.oz}`} data-testid="gaeb-ep" />{vorschlag[p.index] && <div className="mt-0.5 text-right text-[10px] text-amber-800" title={vorschlag[p.index]} data-testid="gaeb-vorschlag-marke">Vorschlag</div>}</td>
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
