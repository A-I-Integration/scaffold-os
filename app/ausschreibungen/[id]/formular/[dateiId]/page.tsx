'use client'

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { speicherKnopf } from '@/lib/speicher-knopf'
import type { Block, Feld, FeldWerte, Formular } from '@/lib/word-formular'
import { schlageVor } from '@/lib/ausschreibung-vorbelegung'
import { DATEI_STATUS_LABEL, type DateiStatus } from '@/lib/ausschreibung'

// ============================================================
// SCAFFOLD OS – Ausschreibung, Paket 2: Word-Formblatt am Bildschirm ausfüllen
// Die Originaldatei wird im Browser geöffnet; gezeigt wird ihr Text mit den Formularfeldern an ihrer Stelle. Gespeichert werden nur
// die Werte. Beim Herunterladen werden sie in die Originaldatei geschrieben; Aufbau, Schrift und Schutz des Formblatts bleiben erhalten.
// ============================================================

interface Datei { id: string; name: string; status: DateiStatus; hochgeladen: boolean; werte: Record<string, string | boolean> | null; hinweis: string | null; separat: boolean }
const heute = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}` }

export default function FormularSeite({ params }: { params: Promise<{ id: string; dateiId: string }> }) {
  const { id, dateiId } = use(params)
  const [datei, setDatei] = useState<Datei | null>(null)
  const [ausschreibung, setAusschreibung] = useState<{ titel: string; vergabenummer: string | null; massnahme: string | null; leistung: string | null } | null>(null)
  const [firma, setFirma] = useState<Record<string, unknown> | null>(null)
  const [formular, setFormular] = useState<Formular | null>(null)
  const [werte, setWerte] = useState<FeldWerte>({})
  const [vorschlag, setVorschlag] = useState<Record<number, string>>({})
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [geaendert, setGeaendert] = useState(false)
  const [gespeichert, setGespeichert] = useState(false)
  const [arbeit, setArbeit] = useState('')
  const [summeBrutto, setSummeBrutto] = useState('')
  const original = useRef<Uint8Array | null>(null)

  useEffect(() => {
    let aktuell = true
    ;(async () => {
      try {
        const [aj, cj, uj] = await Promise.all([
          fetch(`/api/ausschreibungen?id=${id}`, { cache: 'no-store' }).then((r) => r.json()),
          fetch('/api/company', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
          fetch(`/api/ausschreibungen?datei=${dateiId}`, { cache: 'no-store' }).then((r) => r.json()),
        ])
        if (!aj.success) throw new Error(aj.error || 'Die Ausschreibung konnte nicht geladen werden.')
        const d = (aj.dateien as Datei[]).find((x) => x.id === dateiId)
        if (!d) throw new Error('Diese Datei gehört nicht zu der Ausschreibung.')
        if (!/\.docx$/i.test(d.name)) throw new Error('Am Bildschirm ausfüllen lassen sich Word-Formulare (docx). Diese Datei bitte herunterladen und dort bearbeiten.')
        if (!uj.success) throw new Error(uj.error || 'Die Datei konnte nicht geöffnet werden.')
        const antwort = await fetch(uj.url)
        if (!antwort.ok) throw new Error('Die Datei konnte nicht geladen werden.')
        const bytes = new Uint8Array(await antwort.arrayBuffer())
        const { leseDocx } = await import('@/lib/word-formular-datei')
        const f = leseDocx(bytes)
        if (!aktuell) return
        original.current = bytes
        // Stand: was im Dokument steht, überlagert von den gespeicherten Werten
        const start: FeldWerte = {}
        for (const x of f.felder) start[x.index] = x.art === 'kreuz' ? x.angekreuzt : x.wert
        for (const [k, v] of Object.entries(d.werte ?? {})) if (Number(k) in start) start[Number(k)] = v
        // Angebotssumme brutto aus den kalkulierten Leistungsverzeichnissen der Ausschreibung (19 % Umsatzsteuer)
        const netto = (aj.dateien as { behandlung: string; summe_netto?: number | null }[]).filter((x) => x.behandlung === 'gaeb' && x.summe_netto != null).reduce((s, x) => s + Number(x.summe_netto), 0)
        setSummeBrutto(netto > 0 ? (Math.round(netto * 119) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '')
        setDatei(d); setAusschreibung(aj.ausschreibung); setFirma(cj?.company ?? null); setFormular(f); setWerte(start)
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

  const setze = useCallback((index: number, wert: string | boolean) => {
    setWerte((w) => ({ ...w, [index]: wert })); setGeaendert(true)
    setVorschlag((v) => { if (!(index in v)) return v; const n = { ...v }; delete n[index]; return n })
  }, [])

  function belegeVor() {
    if (!formular) return
    // Vorschläge nur für Felder, die jetzt leer sind
    const leer = formular.felder.map((f) => (f.art === 'text' ? { ...f, wert: String(werte[f.index] ?? '') } : f))
    const v = schlageVor(leer, { firma, ausschreibung, heute: heute(), angebotssummeBrutto: summeBrutto })
    const anzahl = Object.keys(v).length
    if (!anzahl) { setMeldung({ ok: true, text: 'Keine weiteren Felder erkannt, die sich aus dem Firmenprofil vorbelegen lassen.' }); return }
    setWerte((w) => { const n = { ...w }; for (const [k, x] of Object.entries(v)) n[Number(k)] = x.wert; return n })
    setVorschlag((alt) => { const n = { ...alt }; for (const [k, x] of Object.entries(v)) n[Number(k)] = x.quelle; return n })
    setGeaendert(true)
    setMeldung({ ok: true, text: `${anzahl} Felder vorbelegt (gelb markiert). Bitte jedes prüfen. Ankreuzfelder werden nie vorbelegt.` })
  }

  async function speichere(status?: DateiStatus): Promise<boolean> {
    if (!datei) return false
    setArbeit('Speichert …'); setMeldung(null)
    try {
      const neu = status ?? (datei.status === 'offen' ? 'in_arbeit' : datei.status)
      const r = await fetch('/api/ausschreibungen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ datei_id: datei.id, werte, status: neu }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Speichern fehlgeschlagen (SQL phase-172 ausgeführt?).')
      setDatei({ ...datei, status: j.datei.status, werte: j.datei.werte }); setGeaendert(false); setGespeichert(true)
      setMeldung({ ok: true, text: status === 'fertig' ? 'Gespeichert und als fertig markiert.' : 'Gespeichert.' })
      return true
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }); return false } finally { setArbeit('') }
  }

  async function ladeHerunter() {
    if (!datei || !original.current) return
    setArbeit('Word-Datei wird erstellt …'); setMeldung(null)
    try {
      const { fuelleDocx } = await import('@/lib/word-formular-datei')
      const bytes = fuelleDocx(original.current, werte)
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }))
      const a = document.createElement('a'); a.href = url; a.download = datei.name; document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message || 'Die Word-Datei konnte nicht erstellt werden.' }) } finally { setArbeit('') }
  }

  const zahlen = useMemo(() => {
    const f = formular?.felder ?? []
    const text = f.filter((x) => x.art !== 'kreuz')
    return { text: text.length, gefuellt: text.filter((x) => String(werte[x.index] ?? '').trim()).length, kreuze: f.filter((x) => x.art === 'kreuz').length, angekreuzt: f.filter((x) => x.art === 'kreuz' && werte[x.index] === true).length }
  }, [formular, werte])

  if (fehler) return <main className="mx-auto max-w-4xl p-4"><div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{fehler}</div><Link href={`/ausschreibungen/${id}`} className="mt-3 inline-block text-sm text-blue-700 underline">Zurück zur Ausschreibung</Link></main>
  if (!formular || !datei) return <main className="mx-auto max-w-4xl p-4 text-sm text-slate-500">Formular wird geöffnet …</main>

  const feld = (f: Feld) => {
    const vor = f.index in vorschlag
    if (f.art === 'kreuz') return <input key={`f${f.index}`} type="checkbox" className="mx-1 h-4 w-4 align-middle accent-blue-700" checked={werte[f.index] === true} onChange={(e) => setze(f.index, e.target.checked)} data-testid="ff-kreuz" aria-label={f.kontext.danach || f.kontext.absatzDanach || 'Ankreuzfeld'} />
    if (f.art === 'liste') return <select key={`f${f.index}`} className="mx-1 rounded border border-blue-300 bg-blue-50 px-1 py-0.5 text-sm" value={String(werte[f.index] ?? '')} onChange={(e) => setze(f.index, e.target.value)}>{f.optionen.map((o) => <option key={o} value={o}>{o}</option>)}</select>
    const wert = String(werte[f.index] ?? '')
    const farbe = vor ? 'border-amber-400 bg-amber-50' : wert ? 'border-blue-300 bg-white' : 'border-blue-300 bg-blue-50'
    const titel = vor ? `Vorschlag aus: ${vorschlag[f.index]} – bitte prüfen` : f.vorgabe && !nurStriche(f.vorgabe) ? `Vorgabe des Formulars: ${f.vorgabe}` : undefined
    const mehrzeilig = wert.includes('\n') || /adresse|anschrift/i.test(f.kontext.absatzDavor) && !f.name
    if (mehrzeilig) return <textarea key={`f${f.index}`} rows={Math.max(3, wert.split('\n').length)} className={`my-0.5 block w-full max-w-md rounded border px-1.5 py-1 text-sm ${farbe}`} value={wert} title={titel} maxLength={f.maxLaenge ?? 5000} onChange={(e) => setze(f.index, e.target.value)} data-testid="ff-text" />
    return <input key={`f${f.index}`} type="text" className={`mx-0.5 my-0.5 rounded border px-1.5 py-0.5 text-sm ${farbe}`} style={{ width: `${Math.min(46, Math.max(9, wert.length + 2))}ch`, maxWidth: '100%' }} value={wert} title={titel} placeholder={f.vorgabe && !nurStriche(f.vorgabe) ? f.vorgabe : ''} maxLength={f.maxLaenge ?? 5000} onChange={(e) => setze(f.index, e.target.value)} data-testid="ff-text" />
  }
  const zeige = (bloecke: Block[], pfad: string): React.ReactNode => {
    const aus: React.ReactNode[] = []
    let leerDavor = false
    bloecke.forEach((b, i) => {
      const key = `${pfad}-${i}`
      if (b.art === 'tabelle') {
        leerDavor = false
        aus.push(<div key={key} className="my-2 overflow-x-auto"><table className="w-full border-collapse text-sm"><tbody>{b.zeilen.map((z, r) => <tr key={r} className="align-top">{z.map((c, s) => <td key={s} colSpan={c.spanne} className="border border-slate-200 px-1.5 py-1">{zeige(c.bloecke, `${key}-${r}-${s}`)}</td>)}</tr>)}</tbody></table></div>)
        return
      }
      if (b.inhalt.length === 0) { if (!leerDavor && aus.length) aus.push(<div key={key} className="h-2" />); leerDavor = true; return }
      leerDavor = false
      aus.push(<p key={key} className="my-0.5 leading-relaxed">{b.inhalt.map((t, n) => (t.t === 'text' ? (t.fett ? <strong key={n}>{t.text}</strong> : <span key={n}>{t.text}</span>) : t.t === 'umbruch' ? <br key={n} /> : feld(formular.felder[t.index])))}</p>)
    })
    return aus
  }

  return (
    <main className="mx-auto max-w-4xl p-4 text-slate-900">
      <Link href={`/ausschreibungen/${id}`} className="text-sm text-blue-700 hover:underline" onClick={(e) => { if (geaendert && !window.confirm('Die Änderungen sind noch nicht gespeichert. Trotzdem verlassen?')) e.preventDefault() }}>← {ausschreibung?.titel || 'Zur Ausschreibung'}</Link>
      <div className="sticky top-0 z-10 -mx-4 mt-2 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold" data-testid="ff-titel">{datei.name}</h1>
            <p className="text-xs text-slate-600">{zahlen.gefuellt} von {zahlen.text} Textfeldern ausgefüllt · {zahlen.angekreuzt} von {zahlen.kreuze} Ankreuzfeldern gesetzt · Stand: {DATEI_STATUS_LABEL[datei.status]}{geaendert ? ' · nicht gespeicherte Änderungen' : ''}</p>
          </div>
          <button type="button" disabled={!!arbeit} onClick={belegeVor} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-60" data-testid="ff-vorbelegen">Aus Firmenprofil vorbelegen</button>
          <button type="button" disabled={!!arbeit} onClick={() => void speichere()} className={`rounded-md px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60 ${speicherKnopf(geaendert, gespeichert, arbeit === 'Speichert …' ? arbeit : '').klasse}`} data-testid="ff-speichern" data-zustand={speicherKnopf(geaendert, gespeichert, arbeit === 'Speichert …' ? arbeit : '').zustand}>{speicherKnopf(geaendert, gespeichert, arbeit === 'Speichert …' ? arbeit : '').text}</button>
          <button type="button" disabled={!!arbeit} onClick={() => void ladeHerunter()} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-60" data-testid="ff-herunterladen">Ausgefüllte Word-Datei herunterladen</button>
          <button type="button" disabled={!!arbeit} onClick={() => void speichere(datei.status === 'fertig' ? 'in_arbeit' : 'fertig')} className="rounded-md border border-green-300 px-3 py-1.5 text-sm text-green-800 hover:bg-green-50 disabled:opacity-60">{datei.status === 'fertig' ? 'Wieder öffnen' : 'Als fertig markieren'}</button>
        </div>
        {meldung && <div className={`mt-2 rounded border px-3 py-1.5 text-sm ${meldung.ok ? 'border-green-200 bg-green-50 text-green-700' : 'border-red-200 bg-red-50 text-red-700'}`}>{meldung.text}</div>}
      </div>
      <p className="my-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Blau hinterlegte Felder sind leer, gelb umrandete sind Vorschläge aus dem Firmenprofil und müssen geprüft werden. Erklärungen (Ankreuzfelder) setzt du immer selbst.
        Die heruntergeladene Word-Datei ist das Originalformblatt mit deinen Eintragungen.{datei.separat ? ' Dieses Formblatt wird getrennt von den übrigen Unterlagen hochgeladen.' : ''}{datei.hinweis ? ` Hinweis: ${datei.hinweis}.` : ''}
      </p>
      <div className="rounded-lg border border-slate-300 bg-white p-5 text-sm shadow-sm" data-testid="ff-dokument">{zeige(formular.bloecke, 'b')}</div>
    </main>
  )
}

const nurStriche = (s: string) => /^[_\s.…-]*$/.test(s)
