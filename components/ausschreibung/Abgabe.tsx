'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { pruefeAbgabe, waehleDateien, type AbgabeDatei, type Abgabepaket } from '@/lib/ausschreibung-abgabe'
import { groesseText } from '@/lib/ausschreibung'
import { kategorieLabel } from '@/lib/firmen-dokumente'

// ============================================================
// SCAFFOLD OS – Ausschreibung, Paket 4: Vollständigkeitsprüfung und Abgabepaket
// Prüft, ob alles fertig ist, und erzeugt die Dateien für den Upload auf der Vergabeplattform: getrennt hochzuladende Unterlagen
// einzeln, alles Übrige als ZIP-Datei. Unternehmensdokumente (Nachweise) lassen sich beilegen.
// ============================================================

interface Nachweis { id: string; kategorie: string; bezeichnung: string; gueltig_bis: string | null; file_name: string | null }
const jetztLokal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }
const FARBE = { fehler: 'text-red-700', warnung: 'text-amber-700', ok: 'text-green-700' } as const
const ZEICHEN = { fehler: '✕', warnung: '!', ok: '✓' } as const

export default function Abgabe({ ausschreibung, dateien, abgegeben, onAbgegeben }: {
  ausschreibung: { id: string; titel: string; vergabenummer: string | null; angebotsfrist: string | null; bindefrist: string | null }
  dateien: AbgabeDatei[]
  abgegeben: boolean
  onAbgegeben: () => void
}) {
  const pruefung = useMemo(() => pruefeAbgabe(ausschreibung, dateien, jetztLokal()), [ausschreibung, dateien])
  const auswahl = useMemo(() => waehleDateien(dateien), [dateien])
  const [nachweise, setNachweise] = useState<Nachweis[]>([])
  const [gewaehlt, setGewaehlt] = useState<Record<string, boolean>>({})
  const [arbeit, setArbeit] = useState('')
  const [fehler, setFehler] = useState('')
  const [paket, setPaket] = useState<(Abgabepaket & { links: { name: string; url: string; groesse: number; art: string }[] }) | null>(null)

  useEffect(() => {
    fetch('/api/firmen-dokumente', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j.success) setNachweise((j.dokumente as Nachweis[]).filter((n) => n.file_name)) }).catch(() => {})
  }, [])
  // Adressen der erzeugten Dateien wieder freigeben
  useEffect(() => () => { paket?.links.forEach((l) => URL.revokeObjectURL(l.url)) }, [paket])

  const heute = jetztLokal().slice(0, 10)
  async function hole(adresse: string): Promise<Uint8Array> {
    const j = await fetch(adresse, { cache: 'no-store' }).then((r) => r.json())
    if (!j.success) throw new Error(j.error || 'Eine Datei konnte nicht geöffnet werden.')
    const r = await fetch(j.url)
    if (!r.ok) throw new Error('Eine Datei konnte nicht geladen werden.')
    return new Uint8Array(await r.arrayBuffer())
  }

  async function erstelle() {
    setFehler('')
    if (pruefung.fehler > 0 && !window.confirm(`Die Prüfung meldet ${pruefung.fehler} Fehler. Das Abgabepaket wäre unvollständig. Trotzdem erstellen?`)) return
    setArbeit('Abgabepaket wird erstellt …')
    try {
      const { bauePaket } = await import('@/lib/ausschreibung-abgabe')
      const anlagen: { name: string; daten: Uint8Array }[] = []
      for (const n of nachweise.filter((x) => gewaehlt[x.id])) anlagen.push({ name: n.file_name as string, daten: await hole(`/api/firmen-dokumente/signed-url?id=${n.id}`) })
      const p = await bauePaket(ausschreibung, dateien, (id) => hole(`/api/ausschreibungen?datei=${id}`), anlagen)
      const link = (f: { name: string; daten: Uint8Array }, art: string) => ({ name: f.name, url: URL.createObjectURL(new Blob([f.daten as BlobPart])), groesse: f.daten.length, art })
      setPaket({ ...p, links: [...p.einzeln.map((f) => link(f, 'getrennt hochladen')), ...(p.zip ? [link(p.zip, `ZIP mit ${p.inhalt.length} Dateien`)] : [])] })
    } catch (e) { setFehler((e as Error).message || 'Das Abgabepaket konnte nicht erstellt werden.') } finally { setArbeit('') }
  }

  return (
    <section className="mb-6 rounded-lg border border-slate-300 bg-white" data-testid="as-abgabe">
      <div className="border-b border-slate-200 px-4 py-3">
        <h2 className="text-base font-semibold">Abgabe vorbereiten</h2>
        <p className="text-xs text-slate-500">Prüfung der Unterlagen und Dateien für den Upload auf der Vergabeplattform. Hochgeladen wird dort von Hand.</p>
      </div>
      <div className="grid gap-4 p-4 md:grid-cols-2">
        <div>
          <h3 className="mb-1 text-sm font-semibold">Vollständigkeitsprüfung {pruefung.fehler ? <span className="ml-1 rounded bg-red-100 px-2 py-0.5 text-xs font-normal text-red-800">{pruefung.fehler} Fehler</span> : <span className="ml-1 rounded bg-green-100 px-2 py-0.5 text-xs font-normal text-green-800">keine Fehler</span>}{pruefung.warnungen > 0 && <span className="ml-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-800">{pruefung.warnungen} Hinweise</span>}</h3>
          <ul className="space-y-0.5 text-sm" data-testid="as-pruefung">
            {pruefung.punkte.map((p, i) => <li key={i} className={FARBE[p.schwere]}><span className="mr-1.5 inline-block w-3 text-center font-bold">{ZEICHEN[p.schwere]}</span>{p.text}</li>)}
          </ul>
          <p className="mt-2 text-xs text-slate-500">Geprüft wird, ob die Unterlagen bearbeitet und als fertig markiert sind. Ob Erklärungen inhaltlich richtig angekreuzt sind, prüfst du selbst.</p>
        </div>
        <div>
          <h3 className="mb-1 text-sm font-semibold">Wird abgegeben</h3>
          {auswahl.einzeln.length + auswahl.paket.length === 0 ? <p className="text-sm text-slate-500">Noch keine Unterlage ist fertig.</p> : (
            <ul className="text-sm">
              {auswahl.einzeln.map((d) => <li key={d.id}>{d.name} <span className="text-xs text-slate-500">· getrennt hochladen</span></li>)}
              {auswahl.paket.map((d) => <li key={d.id}>{d.name} <span className="text-xs text-slate-500">· in der ZIP-Datei</span></li>)}
            </ul>
          )}
          <h3 className="mt-3 mb-1 text-sm font-semibold">Nachweise beilegen (optional)</h3>
          {nachweise.length === 0 ? <p className="text-sm text-slate-500">Keine Unternehmensdokumente mit Datei hinterlegt. <Link href="/unternehmensdokumente" className="text-blue-700 underline">Unternehmensdokumente öffnen</Link></p> : (
            <ul className="max-h-40 overflow-auto text-sm">
              {nachweise.map((n) => {
                const abgelaufen = !!n.gueltig_bis && n.gueltig_bis < heute
                return <li key={n.id}><label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!gewaehlt[n.id]} onChange={(e) => setGewaehlt({ ...gewaehlt, [n.id]: e.target.checked })} />{kategorieLabel(n.kategorie)}: {n.bezeichnung}{n.gueltig_bis && <span className={`text-xs ${abgelaufen ? 'font-semibold text-red-700' : 'text-slate-500'}`}>{abgelaufen ? 'abgelaufen am' : 'gültig bis'} {n.gueltig_bis.split('-').reverse().join('.')}</span>}</label></li>
              })}
            </ul>
          )}
        </div>
      </div>
      <div className="border-t border-slate-200 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={!!arbeit || auswahl.einzeln.length + auswahl.paket.length === 0} onClick={() => void erstelle()} className="rounded-md bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d9480f] disabled:opacity-50" data-testid="as-paket-erstellen">{arbeit || 'Abgabepaket erstellen'}</button>
          {!abgegeben && paket && <button type="button" onClick={onAbgegeben} className="rounded-md border border-green-300 px-4 py-2 text-sm text-green-800 hover:bg-green-50">Als abgegeben markieren</button>}
          {abgegeben && <span className="rounded bg-green-100 px-2 py-1 text-xs text-green-800">Diese Ausschreibung ist als abgegeben markiert.</span>}
        </div>
        {fehler && <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{fehler}</div>}
        {paket && (
          <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3" data-testid="as-paket">
            <p className="mb-2 text-sm font-semibold">Dateien für den Upload</p>
            <ul className="space-y-1 text-sm">
              {paket.links.map((l) => <li key={l.url}><a href={l.url} download={l.name} className="font-medium text-blue-700 underline">{l.name}</a> <span className="text-xs text-slate-500">· {groesseText(l.groesse)} · {l.art}</span></li>)}
            </ul>
            {paket.inhalt.length > 0 && <p className="mt-2 text-xs text-slate-600">In der ZIP-Datei: {paket.inhalt.join(', ')}</p>}
            {paket.hinweise.length > 0 && <ul className="mt-2 space-y-0.5 text-sm text-amber-700">{paket.hinweise.map((h, i) => <li key={i}>! {h}</li>)}</ul>}
            <p className="mt-2 text-xs text-slate-500">Das Paket zeigt den Stand von eben. Nach weiteren Änderungen bitte neu erstellen.</p>
          </div>
        )}
      </div>
    </section>
  )
}
