'use client'

import { use, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { speicherKnopf } from '@/lib/speicher-knopf'
import type { PdfFeld } from '@/lib/pdf-formular'
import { DATEI_STATUS_LABEL, type DateiStatus } from '@/lib/ausschreibung'

// ============================================================
// SCAFFOLD OS – Ausschreibung: PDF-Formblatt mit Formularfeldern am Bildschirm ausfüllen
// Die Felder des PDFs werden als Liste gezeigt (nach Seite). Gespeichert werden nur die Werte; beim Herunterladen, bei der Ansicht und im
// Abgabepaket werden sie ins Original-PDF geschrieben. PDFs ohne Formularfelder: herunterladen, außerhalb ausfüllen, ausgefüllte Fassung hochladen.
// ============================================================

interface Datei { id: string; name: string; status: DateiStatus; hochgeladen: boolean; werte: Record<string, string | boolean> | null; hinweis: string | null; separat: boolean }

export default function PdfFormularSeite({ params }: { params: Promise<{ id: string; dateiId: string }> }) {
  const { id, dateiId } = use(params)
  const [datei, setDatei] = useState<Datei | null>(null)
  const [titel, setTitel] = useState('')
  const [felder, setFelder] = useState<PdfFeld[] | null>(null)
  const [werte, setWerte] = useState<Record<number, string | boolean>>({})
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [geaendert, setGeaendert] = useState(false)
  const [gespeichert, setGespeichert] = useState(false)
  const [arbeit, setArbeit] = useState('')
  const original = useRef<Uint8Array | null>(null)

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
        if (!/\.pdf$/i.test(d.name)) throw new Error('Diese Seite ist für PDF-Formulare. Word-Formulare öffnest du über „Ausfüllen“.')
        if (!uj.success) throw new Error(uj.error || 'Die Datei konnte nicht geöffnet werden.')
        const antwort = await fetch(uj.url)
        if (!antwort.ok) throw new Error('Die Datei konnte nicht geladen werden.')
        const bytes = new Uint8Array(await antwort.arrayBuffer())
        const { lesePdfFelder } = await import('@/lib/pdf-formular')
        const f = await lesePdfFelder(bytes)
        if (!aktuell) return
        original.current = bytes
        const start: Record<number, string | boolean> = {}
        for (const x of f) start[x.index] = x.wert
        for (const [k, v] of Object.entries(d.werte ?? {})) if (Number(k) in start) start[Number(k)] = v
        setDatei(d); setTitel(aj.ausschreibung?.titel || ''); setFelder(f); setWerte(start)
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

  const setze = (index: number, wert: string | boolean) => { setWerte((w) => ({ ...w, [index]: wert })); setGeaendert(true) }

  async function speichere(status?: DateiStatus): Promise<boolean> {
    if (!datei) return false
    setArbeit('Speichert …'); setMeldung(null)
    try {
      const neu = status ?? (datei.status === 'offen' ? 'in_arbeit' : datei.status)
      const r = await fetch('/api/ausschreibungen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ datei_id: datei.id, werte, status: neu }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Speichern fehlgeschlagen.')
      setDatei({ ...datei, status: j.datei.status, werte: j.datei.werte }); setGeaendert(false); setGespeichert(true)
      setMeldung({ ok: true, text: status === 'fertig' ? 'Gespeichert und als fertig markiert.' : 'Gespeichert.' })
      return true
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }); return false } finally { setArbeit('') }
  }

  async function erzeuge(): Promise<Uint8Array | null> {
    if (!original.current) return null
    const { fuellePdf } = await import('@/lib/pdf-formular')
    const { daten, fehlgeschlagen } = await fuellePdf(original.current, werte)
    if (fehlgeschlagen.length) setMeldung({ ok: false, text: `${fehlgeschlagen.length} Feld(er) ließen sich nicht schreiben: ${fehlgeschlagen.slice(0, 4).join(', ')}. Bitte Eingabe prüfen (z. B. Sonderzeichen).` })
    return daten
  }
  async function ansehen(laden: boolean) {
    if (!datei) return
    // Fenster sofort öffnen (sonst blockt der Browser es nach der Berechnung als Pop-up)
    const fenster = laden ? null : window.open('', '_blank')
    setArbeit('PDF wird erstellt …'); setMeldung(null)
    try {
      const daten = await erzeuge()
      if (!daten) throw new Error('Das PDF ist nicht geladen.')
      const url = URL.createObjectURL(new Blob([daten as BlobPart], { type: 'application/pdf' }))
      if (fenster) fenster.location.replace(url)
      else { const a = document.createElement('a'); a.href = url; a.download = datei.name; document.body.appendChild(a); a.click(); a.remove() }
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) { fenster?.close(); setMeldung({ ok: false, text: (e as Error).message || 'Das PDF konnte nicht erstellt werden.' }) } finally { setArbeit('') }
  }

  const zahlen = useMemo(() => {
    const f = felder ?? []
    const text = f.filter((x) => x.art !== 'kreuz')
    return { text: text.length, gefuellt: text.filter((x) => String(werte[x.index] ?? '').trim()).length, kreuze: f.filter((x) => x.art === 'kreuz').length, angekreuzt: f.filter((x) => x.art === 'kreuz' && werte[x.index] === true).length }
  }, [felder, werte])
  const seiten = useMemo(() => {
    const m = new Map<number | null, PdfFeld[]>()
    for (const f of felder ?? []) m.set(f.seite, [...(m.get(f.seite) ?? []), f])
    return [...m.entries()].sort((a, b) => (a[0] ?? 999) - (b[0] ?? 999))
  }, [felder])

  if (fehler) return <main className="mx-auto max-w-4xl p-4"><div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{fehler}</div><Link href={`/ausschreibungen/${id}`} className="mt-3 inline-block text-sm text-blue-700 underline">Zurück zur Ausschreibung</Link></main>
  if (!felder || !datei) return <main className="mx-auto max-w-4xl p-4 text-sm text-slate-500">PDF wird geöffnet …</main>

  const eingabe = (f: PdfFeld) => {
    const v = werte[f.index]
    if (f.art === 'kreuz') return <input type="checkbox" className="h-5 w-5 accent-blue-700" checked={v === true} disabled={f.schreibgeschuetzt} onChange={(e) => setze(f.index, e.target.checked)} data-testid="pf-kreuz" aria-label={f.titel} />
    if (f.art === 'liste') return <select className="w-full max-w-md rounded border border-blue-300 bg-white px-2 py-1 text-sm" value={String(v ?? '')} disabled={f.schreibgeschuetzt} onChange={(e) => setze(f.index, e.target.value)} data-testid="pf-liste" aria-label={f.titel}><option value="">–</option>{f.optionen.map((o) => <option key={o} value={o}>{o}</option>)}</select>
    const wert = String(v ?? '')
    const klasse = `w-full max-w-md rounded border px-2 py-1 text-sm ${wert ? 'border-blue-300 bg-white' : 'border-blue-300 bg-blue-50'}`
    return f.mehrzeilig
      ? <textarea rows={3} className={klasse} value={wert} disabled={f.schreibgeschuetzt} maxLength={f.maxLaenge ?? 5000} onChange={(e) => setze(f.index, e.target.value)} data-testid="pf-text" aria-label={f.titel} />
      : <input type="text" className={klasse} value={wert} disabled={f.schreibgeschuetzt} maxLength={f.maxLaenge ?? 5000} onChange={(e) => setze(f.index, e.target.value)} data-testid="pf-text" aria-label={f.titel} />
  }

  return (
    <main className="mx-auto max-w-4xl p-4 text-slate-900">
      <Link href={`/ausschreibungen/${id}`} className="text-sm text-blue-700 hover:underline" onClick={(e) => { if (geaendert && !window.confirm('Die Änderungen sind noch nicht gespeichert. Trotzdem verlassen?')) e.preventDefault() }}>← {titel || 'Zur Ausschreibung'}</Link>
      <div className="sticky top-0 z-10 -mx-4 mt-2 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold" data-testid="pf-titel">{datei.name}</h1>
            <p className="text-xs text-slate-600">{zahlen.gefuellt} von {zahlen.text} Textfeldern ausgefüllt · {zahlen.angekreuzt} von {zahlen.kreuze} Ankreuzfeldern gesetzt · Stand: {DATEI_STATUS_LABEL[datei.status]}{geaendert ? ' · nicht gespeicherte Änderungen' : ''}</p>
          </div>
          {felder.length > 0 && <>
            <button type="button" disabled={!!arbeit} onClick={() => void speichere()} className={`rounded-md px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60 ${speicherKnopf(geaendert, gespeichert, arbeit === 'Speichert …' ? arbeit : '').klasse}`} data-testid="pf-speichern" data-zustand={speicherKnopf(geaendert, gespeichert, arbeit === 'Speichert …' ? arbeit : '').zustand}>{speicherKnopf(geaendert, gespeichert, arbeit === 'Speichert …' ? arbeit : '').text}</button>
            <button type="button" disabled={!!arbeit} onClick={() => void ansehen(false)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-60" data-testid="pf-ansehen">Ausgefülltes PDF ansehen</button>
            <button type="button" disabled={!!arbeit} onClick={() => void ansehen(true)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-60" data-testid="pf-herunterladen">Herunterladen</button>
            <button type="button" disabled={!!arbeit} onClick={() => void speichere(datei.status === 'fertig' ? 'in_arbeit' : 'fertig')} className="rounded-md border border-green-300 px-3 py-1.5 text-sm text-green-800 hover:bg-green-50 disabled:opacity-60">{datei.status === 'fertig' ? 'Wieder öffnen' : 'Als fertig markieren'}</button>
          </>}
        </div>
        {meldung && <div className={`mt-2 rounded border px-3 py-1.5 text-sm ${meldung.ok ? 'border-green-200 bg-green-50 text-green-700' : 'border-red-200 bg-red-50 text-red-700'}`}>{meldung.text}</div>}
      </div>
      {felder.length === 0 ? (
        <div className="my-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="pf-keine-felder">
          Dieses PDF hat keine ausfüllbaren Formularfelder (es ist nur zum Ausdrucken gedacht). Bitte herunterladen, ausfüllen (Adobe Reader, Vorschau oder ausdrucken und scannen) und in der Ausschreibung bei diesem Formblatt über „Ausgefüllte Fassung hochladen“ wieder ablegen.
        </div>
      ) : (
        <>
          <p className="my-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Die Felder stehen nach Seiten geordnet; die Beschriftung kommt aus dem PDF. Mit „Ausgefülltes PDF ansehen“ siehst du das Formblatt mit deinen Eintragungen. Erklärungen (Ankreuzfelder) setzt du immer selbst.{datei.separat ? ' Dieses Formblatt wird getrennt von den übrigen Unterlagen hochgeladen.' : ''}{datei.hinweis ? ` Hinweis: ${datei.hinweis}.` : ''}
          </p>
          <div className="space-y-4" data-testid="pf-felder">
            {seiten.map(([seite, liste]) => (
              <section key={seite ?? 'x'} className="rounded-lg border border-slate-300 bg-white shadow-sm">
                <h2 className="border-b border-slate-200 px-4 py-2 text-sm font-semibold">{seite ? `Seite ${seite}` : 'Weitere Felder'}</h2>
                <ul className="divide-y divide-slate-100">
                  {liste.map((f) => (
                    <li key={f.index} className="grid gap-1 px-4 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center" data-testid="pf-feld">
                      <span className="text-sm text-slate-700">{f.titel}{f.titel !== f.name && <span className="block text-xs text-slate-400">{f.name}</span>}</span>
                      <span>{eingabe(f)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </main>
  )
}
