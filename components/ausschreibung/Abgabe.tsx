'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { darfAbgeben, fasseZusammen, formblattNr, pruefeAbgabe, waehleDateien, type AbgabeDatei, type Abgabepaket } from '@/lib/ausschreibung-abgabe'
import { pruefeInhalt, pruefeNachweise, type FormularStand } from '@/lib/ausschreibung-inhalt'
import { endung, fristText, groesseText } from '@/lib/ausschreibung'
import type { Feld } from '@/lib/word-formular'
import { createClient } from '@/lib/supabase/client'
import { kategorieLabel } from '@/lib/firmen-dokumente'

// ============================================================
// SCAFFOLD OS – Ausschreibung, Paket 4: Vollständigkeitsprüfung und Abgabepaket
// Prüft, ob alles fertig ist, und erzeugt die Dateien für den Upload auf der Vergabeplattform: getrennt hochzuladende Unterlagen
// einzeln, alles Übrige als ZIP-Datei. Unternehmensdokumente (Nachweise) lassen sich beilegen.
// Paket 5: zusätzlich inhaltliche Prüfung der Formblätter, Freigabe durch die Geschäftsführung, Abgabepaket nur ohne Fehler und mit
// Freigabe (sonst Entwurf zur Ansicht), Adresse der Vergabeplattform, Upload-Liste zum Abhaken und Abgabebeleg.
// ============================================================

interface Nachweis { id: string; kategorie: string; bezeichnung: string; gueltig_bis: string | null; file_name: string | null }
const jetztLokal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }
const FARBE = { fehler: 'text-red-700', warnung: 'text-amber-700', ok: 'text-green-700' } as const
const ZEICHEN = { fehler: '✕', warnung: '!', ok: '✓' } as const

export interface AbgabeKopf {
  id: string; titel: string; vergabenummer: string | null; angebotsfrist: string | null; bindefrist: string | null
  plattform_url?: string | null; freigabe_von?: string | null; freigabe_am?: string | null; beleg_name?: string | null; abgegeben_am?: string | null
}
const zeitText = (iso: string | null | undefined) => { if (!iso) return ''; const d = new Date(iso); return fristText(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)) }

export default function Abgabe({ ausschreibung, dateien, abgegeben, istAdmin, onKopf, onAktualisiert }: {
  ausschreibung: AbgabeKopf
  dateien: AbgabeDatei[]
  abgegeben: boolean
  /** Freigeben darf nur die Geschäftsführung */
  istAdmin: boolean
  /** speichert Kopfdaten der Ausschreibung (Status, Adresse der Vergabeplattform, Freigabe) */
  onKopf: (werte: Record<string, unknown>) => Promise<boolean>
  /** nach dem Hochladen des Abgabebelegs: neuer Stand der Ausschreibung */
  onAktualisiert: (a: AbgabeKopf) => void
}) {
  const auswahl = useMemo(() => waehleDateien(dateien), [dateien])
  const entwurfAuswahl = useMemo(() => waehleDateien(dateien, true), [dateien])
  const [nachweise, setNachweise] = useState<Nachweis[]>([])
  const [gewaehlt, setGewaehlt] = useState<Record<string, boolean>>({})
  const [arbeit, setArbeit] = useState('')
  const [fehler, setFehler] = useState('')
  const [paket, setPaket] = useState<(Abgabepaket & { entwurf: boolean; links: { name: string; url: string; groesse: number; art: string }[] }) | null>(null)
  const [erledigt, setErledigt] = useState<Record<string, boolean>>({})
  const [adresse, setAdresse] = useState(ausschreibung.plattform_url || '')
  const [felderJe, setFelderJe] = useState<Record<string, Feld[]>>({})
  const [inhaltFehler, setInhaltFehler] = useState('')
  const geladen = useRef(new Set<string>())
  const belegEingabe = useRef<HTMLInputElement>(null)

  // Formblätter, die abgegeben werden: einmal laden und die Felder lesen (für die inhaltliche Prüfung)
  const zuLesen = useMemo(() => [...auswahl.einzeln, ...auswahl.paket].filter((d) => d.behandlung === 'ausfuellen' && endung(d.name) === 'docx' && d.felder > 0), [auswahl])
  useEffect(() => {
    const offen = zuLesen.filter((d) => !geladen.current.has(d.id))
    if (!offen.length) return
    offen.forEach((d) => geladen.current.add(d.id))
    void (async () => {
      const { leseDocx } = await import('@/lib/word-formular-datei')
      for (const d of offen) {
        try {
          const bytes = await hole(`/api/ausschreibungen?datei=${d.id}`)
          const f = leseDocx(bytes).felder
          setFelderJe((alt) => ({ ...alt, [d.id]: f }))
        } catch { geladen.current.delete(d.id); setInhaltFehler(`„${d.name}“ konnte für die inhaltliche Prüfung nicht gelesen werden.`) }
      }
    })()
  }, [zuLesen])
  const inhaltBereit = zuLesen.every((d) => felderJe[d.id])

  const pruefung = useMemo(() => {
    const heute = jetztLokal().slice(0, 10)
    const formulare: FormularStand[] = zuLesen.filter((d) => felderJe[d.id]).map((d) => ({ dateiId: d.id, name: d.name, formblatt: formblattNr(d), felder: felderJe[d.id], werte: d.werte }))
    const dabei = [...auswahl.einzeln, ...auswahl.paket]
    const lv = dateien.filter((d) => d.behandlung === 'gaeb' && d.summe_netto != null && Number(d.summe_netto) > 0)
    const inhalt = pruefeInhalt(formulare, {
      vergabenummer: ausschreibung.vergabenummer, summeNetto: lv.length ? lv.reduce((s, d) => s + Number(d.summe_netto), 0) : null,
      beiliegend: dabei.map((d) => formblattNr(d)).filter((n): n is string => !!n), lvLiegtBei: dabei.some((d) => d.behandlung === 'gaeb'),
    })
    return fasseZusammen(pruefeAbgabe(ausschreibung, dateien, jetztLokal()).punkte, inhalt, pruefeNachweise(nachweise.filter((n) => gewaehlt[n.id]), heute, ausschreibung))
  }, [ausschreibung, dateien, auswahl, zuLesen, felderJe, nachweise, gewaehlt])
  const erlaubnis = inhaltBereit ? darfAbgeben(pruefung, ausschreibung.freigabe_am) : { ok: false, grund: 'Die Formblätter werden noch geprüft.' }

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

  async function erstelle(entwurf: boolean) {
    setFehler('')
    // Das Abgabepaket gibt es nur ohne Fehler und mit Freigabe; sonst nur den Entwurf zur Ansicht
    if (!entwurf && !erlaubnis.ok) { setFehler(erlaubnis.grund); return }
    setArbeit(entwurf ? 'Entwurf wird erstellt …' : 'Abgabepaket wird erstellt …')
    try {
      const { bauePaket } = await import('@/lib/ausschreibung-abgabe')
      const anlagen: { name: string; daten: Uint8Array }[] = []
      for (const n of nachweise.filter((x) => gewaehlt[x.id])) anlagen.push({ name: n.file_name as string, daten: await hole(`/api/firmen-dokumente/signed-url?id=${n.id}`) })
      const p = await bauePaket(ausschreibung, dateien, (id, aus) => hole(`/api/ausschreibungen?datei=${id}${aus ? '&fassung=ausgefuellt' : ''}`), anlagen, entwurf)
      const link = (f: { name: string; daten: Uint8Array }, art: string) => ({ name: f.name, url: URL.createObjectURL(new Blob([f.daten as BlobPart])), groesse: f.daten.length, art })
      setErledigt({})
      setPaket({ ...p, entwurf, links: [...p.einzeln.map((f) => link(f, 'getrennt hochladen')), ...(p.zip ? [link(p.zip, `ZIP mit ${p.inhalt.length} Dateien`)] : [])] })
    } catch (e) { setFehler((e as Error).message || 'Das Abgabepaket konnte nicht erstellt werden.') } finally { setArbeit('') }
  }

  async function ladeBelegHoch(datei: File) {
    setFehler('')
    setArbeit('Abgabebeleg wird hochgeladen …')
    try {
      const post = async (body: Record<string, unknown>) => {
        const r = await fetch('/api/ausschreibungen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.success) throw new Error(j.error || 'Der Abgabebeleg konnte nicht gespeichert werden.')
        return j
      }
      const j = await post({ aktion: 'beleg', id: ausschreibung.id, name: datei.name, groesse: datei.size })
      const { error } = await createClient().storage.from(j.bucket).uploadToSignedUrl(j.pfad, j.token, datei, { contentType: datei.type || 'application/octet-stream', upsert: true })
      if (error) throw new Error('Der Abgabebeleg konnte nicht hochgeladen werden.')
      const fertig = await post({ aktion: 'beleg_fertig', id: ausschreibung.id, pfad: j.pfad, name: datei.name })
      onAktualisiert(fertig.ausschreibung)
    } catch (e) { setFehler((e as Error).message) } finally { setArbeit(''); if (belegEingabe.current) belegEingabe.current.value = '' }
  }
  async function oeffneBeleg() {
    const fenster = window.open('', '_blank')
    try {
      const j = await fetch(`/api/ausschreibungen?beleg=${ausschreibung.id}`, { cache: 'no-store' }).then((r) => r.json())
      if (!j.success) throw new Error(j.error || 'Der Abgabebeleg konnte nicht geöffnet werden.')
      if (fenster) fenster.location.replace(j.url); else window.location.assign(j.url)
    } catch (e) { fenster?.close(); setFehler((e as Error).message) }
  }
  const adresseGueltig = /^https:\/\/\S+$/.test(adresse.trim())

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
          {!inhaltBereit && <p className="mt-2 text-xs text-slate-500">Die fertigen Formblätter werden gelesen und inhaltlich geprüft …</p>}
          {inhaltFehler && <p className="mt-2 text-xs text-red-700">{inhaltFehler}</p>}
          <p className="mt-2 text-xs text-slate-500">Geprüft wird: Unterlagen fertig, Pflichtangaben in den Formblättern (Firma, Ort, Datum, Name des Erklärenden, Angebotssumme), widersprüchliche Kreuze, Angebotssumme gegen das Leistungsverzeichnis, Vergabenummer, angekreuzte Anlagen und die Gültigkeit der Nachweise. Ob eine Erklärung sachlich zutrifft, prüfst du selbst.</p>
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
      <div className="border-t border-slate-200 px-4 py-3" data-testid="as-freigabe">
        <h3 className="mb-1 text-sm font-semibold">Freigabe</h3>
        {ausschreibung.freigabe_am ? (
          <p className="text-sm text-green-800">✓ Freigegeben von {ausschreibung.freigabe_von || 'der Geschäftsführung'} am {zeitText(ausschreibung.freigabe_am)}.{istAdmin && <button type="button" className="ml-3 text-xs text-slate-600 underline" onClick={() => void onKopf({ freigabe: false })}>Freigabe zurücknehmen</button>}</p>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-slate-700">Noch nicht freigegeben. Das Abgabepaket gibt es erst nach der Freigabe.</span>
            {istAdmin ? <button type="button" disabled={!inhaltBereit || pruefung.fehler > 0} onClick={() => void onKopf({ freigabe: true })} className="rounded-md border border-green-400 px-3 py-1.5 text-sm font-semibold text-green-800 hover:bg-green-50 disabled:opacity-50" data-testid="as-freigeben">Angebot freigeben</button> : <span className="text-xs text-slate-500">Freigeben kann nur die Geschäftsführung (Rolle Admin).</span>}
            {istAdmin && pruefung.fehler > 0 && <span className="text-xs text-slate-500">Erst möglich, wenn die Prüfung keine Fehler mehr meldet.</span>}
          </div>
        )}
        <p className="mt-1 text-xs text-slate-500">Jede spätere Änderung an einer Unterlage hebt die Freigabe wieder auf.</p>
      </div>
      <div className="border-t border-slate-200 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={!!arbeit || !erlaubnis.ok || auswahl.einzeln.length + auswahl.paket.length === 0} onClick={() => void erstelle(false)} className="rounded-md bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d9480f] disabled:opacity-50" data-testid="as-paket-erstellen">{arbeit || 'Abgabepaket erstellen'}</button>
          <button type="button" disabled={!!arbeit || entwurfAuswahl.einzeln.length + entwurfAuswahl.paket.length === 0} onClick={() => void erstelle(true)} className="rounded-md border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50" data-testid="as-entwurf-erstellen">Entwurf zur Ansicht erstellen</button>
          {!erlaubnis.ok && <span className="text-xs text-slate-600">{erlaubnis.grund} Bis dahin gibt es nur den Entwurf.</span>}
        </div>
        {fehler && <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{fehler}</div>}
        {paket && (
          <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3" data-testid="as-paket">
            {paket.entwurf && <p className="mb-2 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-900">Entwurf zur Ansicht. Nicht zur Abgabe: Die Dateinamen beginnen mit „ENTWURF“.</p>}
            <p className="mb-2 text-sm font-semibold">{paket.entwurf ? 'Dateien des Entwurfs' : 'Upload-Liste: in dieser Reihenfolge auf der Vergabeplattform hochladen und abhaken'}</p>
            <ol className="space-y-1 text-sm">
              {paket.links.map((l, i) => <li key={l.url} className="flex flex-wrap items-center gap-2">
                {!paket.entwurf && <input type="checkbox" aria-label={`${l.name} hochgeladen`} checked={!!erledigt[l.url]} onChange={(e) => setErledigt({ ...erledigt, [l.url]: e.target.checked })} />}
                <span className="text-slate-500">{i + 1}.</span><a href={l.url} download={l.name} className="font-medium text-blue-700 underline">{l.name}</a> <span className="text-xs text-slate-500">· {groesseText(l.groesse)} · {l.art}</span>
              </li>)}
            </ol>
            {paket.inhalt.length > 0 && <p className="mt-2 text-xs text-slate-600">In der ZIP-Datei: {paket.inhalt.join(', ')}</p>}
            {paket.hinweise.length > 0 && <ul className="mt-2 space-y-0.5 text-sm text-amber-700">{paket.hinweise.map((h, i) => <li key={i}>! {h}</li>)}</ul>}
            <p className="mt-2 text-xs text-slate-500">Das Paket zeigt den Stand von eben. Nach weiteren Änderungen bitte neu erstellen.</p>
          </div>
        )}
      </div>
      <div className="border-t border-slate-200 px-4 py-3" data-testid="as-plattform">
        <h3 className="mb-1 text-sm font-semibold">Vergabeplattform und Abgabebeleg</h3>
        <div className="flex flex-wrap items-center gap-2">
          <input type="url" inputMode="url" placeholder="https://… (Adresse dieser Ausschreibung auf der Vergabeplattform)" aria-label="Adresse auf der Vergabeplattform" className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm" value={adresse} maxLength={500} onChange={(e) => setAdresse(e.target.value)} />
          {adresse.trim() !== (ausschreibung.plattform_url || '') && <button type="button" disabled={!!adresse.trim() && !adresseGueltig} onClick={() => void onKopf({ plattform_url: adresse.trim() })} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50">Adresse speichern</button>}
          {ausschreibung.plattform_url && <a href={ausschreibung.plattform_url} target="_blank" rel="noopener noreferrer" className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700" data-testid="as-plattform-oeffnen">Vergabeplattform öffnen</a>}
        </div>
        {!!adresse.trim() && !adresseGueltig && <p className="mt-1 text-xs text-red-700">Die Adresse muss mit https:// beginnen.</p>}
        <p className="mt-1 text-xs text-slate-500">Hochgeladen und abgeschickt wird auf der Vergabeplattform von Hand. Danach die Eingangsbestätigung der Plattform hier ablegen: Damit gilt die Ausschreibung als abgegeben.</p>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <input ref={belegEingabe} type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void ladeBelegHoch(f) }} />
          <button type="button" disabled={!!arbeit} onClick={() => belegEingabe.current?.click()} className="rounded-md border border-green-300 px-3 py-1.5 text-sm text-green-800 hover:bg-green-50 disabled:opacity-50" data-testid="as-beleg-hochladen">{ausschreibung.beleg_name ? 'Abgabebeleg ersetzen' : 'Abgabebeleg hochladen (PDF oder Bild)'}</button>
          {ausschreibung.beleg_name && <button type="button" onClick={() => void oeffneBeleg()} className="text-blue-700 underline">{ausschreibung.beleg_name}</button>}
          {!abgegeben && !ausschreibung.beleg_name && <button type="button" onClick={() => void onKopf({ status: 'abgegeben' })} className="text-xs text-slate-600 underline">Ohne Beleg als abgegeben markieren</button>}
          {abgegeben && <span className="rounded bg-green-100 px-2 py-1 text-xs text-green-800">Abgegeben{ausschreibung.abgegeben_am ? ` am ${zeitText(ausschreibung.abgegeben_am)}` : ''}{ausschreibung.beleg_name ? '' : ' (ohne Beleg)'}</span>}
        </div>
      </div>
    </section>
  )
}
