'use client'

import { useState } from 'react'
import { uploadVertragsdokument } from '@/lib/vertrag-upload-client'
import { ladeBildVerkleinert } from '@/lib/aufmassblatt-fotos'
import { erzeugeBesichtigungPdf } from '@/lib/besichtigung-pdf'
import { BESICHTIGUNG_MAX_FOTOS, BESICHTIGUNG_MAX_MASSE, MASS_EINHEITEN, besichtigungKurz, datumDe, type Besichtigung } from '@/lib/besichtigung'

// Besichtigungsprotokoll an der Anfrage: Termin vor Ort mit Maßen, Hinweisen und Fotos; als PDF ablegbar.

const eingabe = 'mt-1 w-full rounded-lg border border-black/15 bg-white px-2 py-1.5 text-sm'
const knopf = 'rounded-lg border border-black/10 bg-[#f5f5f7] px-3 py-1.5 text-sm hover:bg-black/5 disabled:opacity-50'
const knopfHaupt = 'rounded-lg bg-[#e8590c] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#d9480f] disabled:opacity-50'
const heute = () => new Date().toISOString().slice(0, 10)
const leer = (): Besichtigung => ({ id: '', datum: heute(), ort: '', anwesende: '', masse: [], hinweise: '', fotos: [], von: '', am: '' })

/** Verkleinert ein Foto auf höchstens 1600 px (JPEG); bei Fehler bleibt die Originaldatei. */
async function verkleinere(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file)
    const f = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * f)); c.height = Math.max(1, Math.round(bmp.height * f))
    const ctx = c.getContext('2d'); if (!ctx) return file
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height)
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82))
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : file
  } catch { return file }
}

export default function BesichtigungProtokoll({ projektId, liste, onListe, kunde, adresse, projektName }: {
  projektId: string
  liste: Besichtigung[]
  onListe: (l: Besichtigung[]) => void
  kunde: string
  adresse?: string
  projektName?: string
}) {
  const [ed, setEd] = useState<Besichtigung | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  async function fotosWaehlen(dateien: FileList | null) {
    if (!dateien || !ed) return
    setLaeuft(true); setMeldung(null)
    try {
      const neu: Besichtigung['fotos'] = []
      for (const d of Array.from(dateien)) {
        if (!d.type.startsWith('image/')) continue
        if (ed.fotos.length + neu.length >= BESICHTIGUNG_MAX_FOTOS) { setMeldung({ ok: false, text: `Höchstens ${BESICHTIGUNG_MAX_FOTOS} Fotos je Protokoll.` }); break }
        const up = await uploadVertragsdokument(await verkleinere(d), projektId, 'besichtigung')
        neu.push({ url: up.url, file_name: d.name.slice(0, 120), text: '' })
      }
      setEd((e) => (e ? { ...e, fotos: [...e.fotos, ...neu] } : e))
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Foto konnte nicht hochgeladen werden.' }) }
    setLaeuft(false)
  }

  async function speichern() {
    if (!ed) return
    setLaeuft(true); setMeldung(null)
    try {
      const r = await fetch(`/api/anfragen/${projektId}/besichtigung`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ protokoll: { ...ed, id: ed.id || undefined } }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      onListe(j.besichtigungen as Besichtigung[]); setEd(null)
      setMeldung({ ok: true, text: 'Protokoll gespeichert.' })
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    setLaeuft(false)
  }

  async function loeschen(b: Besichtigung) {
    if (!window.confirm(`Besichtigungsprotokoll vom ${datumDe(b.datum)} löschen?`)) return
    setLaeuft(true); setMeldung(null)
    try {
      const r = await fetch(`/api/anfragen/${projektId}/besichtigung?id=${encodeURIComponent(b.id)}`, { method: 'DELETE' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      onListe(j.besichtigungen as Besichtigung[])
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Löschen fehlgeschlagen.' }) }
    setLaeuft(false)
  }

  /** Legt das PDF unter „Dokumente“ der Anfrage ab. */
  async function pdfAblegen(blob: Blob, dateiname: string, bezeichnung: string) {
    const up = await uploadVertragsdokument(new File([blob], dateiname, { type: 'application/pdf' }), projektId, 'besichtigung')
    const r = await fetch('/api/project-media', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projektId, storage_path: up.storage_path, file_name: up.file_name, file_type: up.file_type, metadata: { kind: 'dokument', bezeichnung, quelle: 'besichtigung' } }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.success === false) throw new Error(j.error || `Fehler ${r.status}`)
  }

  async function pdf(b: Besichtigung) {
    setLaeuft(true); setMeldung(null)
    try {
      let firma = null
      try { const j = await fetch('/api/company').then((r) => r.json()); if (j?.success) firma = j.company } catch { /* Firma optional */ }
      const fotos = []
      for (const f of b.fotos) { const x = await ladeBildVerkleinert(f.url, 900); if (x) fotos.push({ ...x, text: f.text }) }
      const doc = erzeugeBesichtigungPdf({ protokoll: b, kunde, adresse, projektName, firma, fotos })
      const name = `Besichtigung_${String(kunde || 'Kunde').replace(/[^\wäöüÄÖÜß-]+/g, '_')}_${b.datum}.pdf`
      doc.save(name)
      try {
        await pdfAblegen(doc.output('blob'), name, `Besichtigungsprotokoll vom ${datumDe(b.datum)}`)
        setMeldung({ ok: true, text: 'PDF heruntergeladen und unter „Dokumente“ der Anfrage gespeichert.' })
      } catch (e) { setMeldung({ ok: false, text: `PDF heruntergeladen, aber nicht abgelegt: ${e instanceof Error ? e.message : 'Fehler'}` }) }
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'PDF konnte nicht erstellt werden.' }) }
    setLaeuft(false)
  }

  const setMass = (i: number, p: Partial<Besichtigung['masse'][number]>) => setEd((e) => (e ? { ...e, masse: e.masse.map((m, k) => (k === i ? { ...m, ...p } : m)) } : e))

  return (
    <section className="space-y-3 rounded-xl border border-black/10 bg-white p-4" data-testid="anfrage-besichtigung">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Besichtigung vor Ort</h2>
        {!ed && <button type="button" className={knopfHaupt} onClick={() => { setEd(leer()); setMeldung(null) }} data-testid="besichtigung-neu">+ Neues Protokoll</button>}
      </div>
      {!ed && liste.length === 0 && <p className="text-sm text-[#86868b]">Noch kein Protokoll. Beim Termin vor Ort Maße, Hinweise und Fotos hier festhalten.</p>}
      {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`rounded-lg p-2 text-sm ${meldung.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`} data-testid="besichtigung-meldung">{meldung.text}</p>}

      {ed && (
        <div className="space-y-3 rounded-lg border border-[#e8590c]/30 bg-orange-50/40 p-3" data-testid="besichtigung-editor">
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs">Datum *<input type="date" className={eingabe} value={ed.datum} onChange={(e) => setEd({ ...ed, datum: e.target.value })} data-testid="besichtigung-datum" /></label>
            <label className="text-xs sm:col-span-2">Ort / Bereich<input className={eingabe} value={ed.ort} maxLength={200} placeholder="z. B. Nordfassade, Hof" onChange={(e) => setEd({ ...ed, ort: e.target.value })} data-testid="besichtigung-ort" /></label>
          </div>
          <label className="block text-xs">Anwesend<input className={eingabe} value={ed.anwesende} maxLength={300} placeholder="Wer war beim Termin dabei?" onChange={(e) => setEd({ ...ed, anwesende: e.target.value })} /></label>

          <div className="space-y-1">
            <p className="text-xs font-semibold">Maße</p>
            {ed.masse.map((m, i) => (
              <div key={i} className="flex gap-2" data-testid="besichtigung-mass">
                <input className={`${eingabe} mt-0`} value={m.bezeichnung} maxLength={80} placeholder="Bezeichnung (z. B. Traufhöhe)" onChange={(e) => setMass(i, { bezeichnung: e.target.value })} />
                <input className={`${eingabe} mt-0 w-24`} value={m.wert} maxLength={20} inputMode="decimal" placeholder="Wert" onChange={(e) => setMass(i, { wert: e.target.value })} />
                <select className={`${eingabe} mt-0 w-20`} value={m.einheit} onChange={(e) => setMass(i, { einheit: e.target.value })}>{MASS_EINHEITEN.map((u) => <option key={u} value={u}>{u}</option>)}</select>
                <button type="button" className={knopf} aria-label="Maß entfernen" onClick={() => setEd({ ...ed, masse: ed.masse.filter((_, k) => k !== i) })}>×</button>
              </div>
            ))}
            {ed.masse.length < BESICHTIGUNG_MAX_MASSE && <button type="button" className={knopf} onClick={() => setEd({ ...ed, masse: [...ed.masse, { bezeichnung: '', wert: '', einheit: 'm' }] })} data-testid="besichtigung-mass-neu">+ Maß</button>}
          </div>

          <label className="block text-xs">Hinweise<textarea className={eingabe} rows={4} value={ed.hinweise} maxLength={4000} placeholder="Besonderheiten vor Ort: Zufahrt, Untergrund, Hindernisse, Absprachen …" onChange={(e) => setEd({ ...ed, hinweise: e.target.value })} data-testid="besichtigung-hinweise" /></label>

          <div className="space-y-2">
            <p className="text-xs font-semibold">Fotos ({ed.fotos.length}/{BESICHTIGUNG_MAX_FOTOS})</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {ed.fotos.map((f, i) => (
                <div key={f.url} className="flex gap-2 rounded-lg border border-black/10 bg-white p-2" data-testid="besichtigung-foto">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt={f.file_name} className="h-16 w-16 rounded object-cover" />
                  <div className="flex-1 space-y-1">
                    <input className={`${eingabe} mt-0`} value={f.text} maxLength={200} placeholder="Bildunterschrift" onChange={(e) => setEd({ ...ed, fotos: ed.fotos.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} />
                    <button type="button" className="text-xs text-red-700 hover:underline" onClick={() => setEd({ ...ed, fotos: ed.fotos.filter((_, k) => k !== i) })}>Foto entfernen</button>
                  </div>
                </div>
              ))}
            </div>
            {ed.fotos.length < BESICHTIGUNG_MAX_FOTOS && <input type="file" accept="image/*" multiple capture="environment" disabled={laeuft} onChange={(e) => { void fotosWaehlen(e.target.files); e.target.value = '' }} className="text-sm" data-testid="besichtigung-fotos" />}
          </div>

          <div className="flex gap-2">
            <button type="button" className={knopfHaupt} disabled={laeuft} onClick={() => void speichern()} data-testid="besichtigung-speichern">Speichern</button>
            <button type="button" className={knopf} disabled={laeuft} onClick={() => { setEd(null); setMeldung(null) }}>Abbrechen</button>
          </div>
        </div>
      )}

      {liste.length > 0 && (
        <ul className="divide-y divide-black/5" data-testid="besichtigung-liste">
          {liste.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" data-testid="besichtigung-eintrag">
              <div>
                <p className="font-medium">{besichtigungKurz(b)}</p>
                {b.von && <p className="text-xs text-[#86868b]">Erfasst von {b.von}</p>}
              </div>
              <div className="flex gap-2">
                <button type="button" className={knopf} disabled={laeuft || !!ed} onClick={() => { setEd(structuredClone(b)); setMeldung(null) }}>Bearbeiten</button>
                <button type="button" className={knopf} disabled={laeuft} onClick={() => void pdf(b)} data-testid="besichtigung-pdf">PDF</button>
                <button type="button" className={knopf} disabled={laeuft} onClick={() => void loeschen(b)} data-testid="besichtigung-loeschen">Löschen</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
