'use client'
import { useState } from 'react'
import { PHASEN, PHASE_LABEL, PROTOKOLL_NAME, IST_LABEL, ZUSTAENDE, ZUSTAND_LABEL, MAX_FOTOS, abweichungen, abschlussFehlt, gleicheMitPositionenAb, type MietPruefungen, type Pruefung, type PruefPhase, type Zustand } from '@/lib/miet-pruefung'
import { erzeugePruefprotokollPdf } from '@/lib/miet-pruefung-pdf'
import type { VermietungPosition } from '@/lib/materialvermietung'

// ============================================================
// Übergabe- und Rückgabeprüfung einer Materialvermietung: Soll/Ist je Position, Zustand, Fotos, Protokoll als PDF.
// ============================================================

export interface PruefVermietung {
  id: string; nummer: string; status: string; customer_name: string; customer_address: string | null
  positions: VermietungPosition[]; pruefung?: MietPruefungen | null
}

const feld = 'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm'
const heute = () => new Date().toISOString().slice(0, 10)
const BUCKET = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''}/storage/v1/object/public/project-media/`

/** Verkleinert ein Foto im Browser (längste Seite 1600 px, JPEG): Handyfotos sind sonst für den Upload zu groß. */
async function verkleinere(datei: File, maxSeite = 1600, qualitaet = 0.82): Promise<string> {
  const bild = await new Promise<HTMLImageElement>((ok, nein) => {
    const url = URL.createObjectURL(datei)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); ok(img) }
    img.onerror = () => { URL.revokeObjectURL(url); nein(new Error('Das Foto konnte nicht gelesen werden.')) }
    img.src = url
  })
  const faktor = Math.min(1, maxSeite / Math.max(bild.naturalWidth, bild.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(bild.naturalWidth * faktor)); c.height = Math.max(1, Math.round(bild.naturalHeight * faktor))
  c.getContext('2d')!.drawImage(bild, 0, 0, c.width, c.height)
  const daten = c.toDataURL('image/jpeg', qualitaet)
  // Base64 ist ca. ein Drittel größer als die Bytes; bei Überschreitung noch einmal kleiner
  return daten.length > 3_000_000 && maxSeite > 900 ? verkleinere(datei, 1100, 0.7) : daten
}

function Karte({ v, phase, onAktualisiert }: { v: PruefVermietung; phase: PruefPhase; onAktualisiert: (neu: Partial<PruefVermietung>) => void }) {
  const [p, setP] = useState<Pruefung>(() => gleicheMitPositionenAb(v.pruefung?.[phase], v.positions, heute()))
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [laedt, setLaedt] = useState(false)
  const gespeichert = !!v.pruefung?.[phase]
  const abw = abweichungen(p)

  async function senden(body: Record<string, unknown>): Promise<{ vermietung?: PruefVermietung; error?: string; ok: boolean }> {
    const r = await fetch('/api/materialvermietung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: v.id, phase, ...body }) })
    const j = await r.json().catch(() => ({}))
    return { ok: r.ok && j?.success, vermietung: j?.vermietung, error: j?.error }
  }
  const uebernehmen = (neu?: PruefVermietung) => { if (neu) { onAktualisiert({ pruefung: neu.pruefung, status: neu.status }); setP((alt) => ({ ...alt, fotos: neu.pruefung?.[phase]?.fotos ?? alt.fotos, abgeschlossen: !!neu.pruefung?.[phase]?.abgeschlossen })) } }

  async function speichern(abschliessen: boolean) {
    if (abschliessen) {
      const f = abschlussFehlt(p)
      if (f.length) { setMeldung({ ok: false, text: `Zum Abschließen fehlt noch: ${f.join(', ')}.` }); return }
      const hinweis = phase === 'rueckgabe' ? 'Rückgabe abschließen? Die Vermietung gilt dann als „Zurück im Lager“. Der Lagerbestand wird dabei nicht automatisch geändert.' : 'Übergabe abschließen?'
      if (!window.confirm(hinweis)) return
    }
    setLaedt(true); setMeldung(null)
    try {
      const r = await senden({ aktion: 'pruefung_speichern', datum: p.datum, zeilen: p.zeilen, bemerkung: p.bemerkung, geprueft_von: p.geprueft_von, abschliessen })
      if (!r.ok) { setMeldung({ ok: false, text: r.error || 'Nicht gespeichert.' }); return }
      uebernehmen(r.vermietung)
      setMeldung({ ok: true, text: abschliessen ? `${PHASE_LABEL[phase]} abgeschlossen.` : 'Gespeichert.' })
    } catch { setMeldung({ ok: false, text: 'Nicht gespeichert: keine Verbindung.' }) } finally { setLaedt(false) }
  }

  async function fotosHochladen(dateien: FileList | null) {
    if (!dateien || dateien.length === 0) return
    setLaedt(true); setMeldung(null)
    try {
      let nr = 0
      for (const d of Array.from(dateien)) {
        if (!d.type.startsWith('image/')) { setMeldung({ ok: false, text: `${d.name}: Das ist kein Foto.` }); continue }
        const daten = await verkleinere(d)
        const r = await senden({ aktion: 'foto_hochladen', name: d.name, daten })
        if (!r.ok) { setMeldung({ ok: false, text: r.error || 'Foto nicht hochgeladen.' }); break }
        uebernehmen(r.vermietung); nr++
      }
      if (nr > 0) setMeldung({ ok: true, text: nr === 1 ? 'Foto gespeichert.' : `${nr} Fotos gespeichert.` })
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Foto nicht hochgeladen.' }) } finally { setLaedt(false) }
  }

  async function fotoLoeschen(pfad: string) {
    if (!window.confirm('Foto löschen?')) return
    setLaedt(true)
    try { const r = await senden({ aktion: 'foto_loeschen', pfad }); if (!r.ok) setMeldung({ ok: false, text: r.error || 'Nicht gelöscht.' }); else { uebernehmen(r.vermietung); setP((a) => ({ ...a, fotos: a.fotos.filter((f) => f.pfad !== pfad) })) } } finally { setLaedt(false) }
  }

  async function protokoll() {
    setLaedt(true)
    try {
      const firma = await fetch('/api/company').then((r) => r.json()).then((j) => (j?.success ? j.company : null)).catch(() => null)
      const doc = erzeugePruefprotokollPdf({ phase, nummer: v.nummer, kundeName: v.customer_name, kundeAdresse: v.customer_address, pruefung: p, firma })
      doc.save(`${PROTOKOLL_NAME[phase]}_${v.nummer.replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`)
    } catch (e) { setMeldung({ ok: false, text: 'Protokoll konnte nicht erstellt werden: ' + (e instanceof Error ? e.message : String(e)) }) } finally { setLaedt(false) }
  }

  const setZeile = (i: number, teil: Partial<Pruefung['zeilen'][number]>) => setP((a) => ({ ...a, zeilen: a.zeilen.map((z, j) => (j === i ? { ...z, ...teil } : z)) }))

  return (
    <details className="rounded-lg border border-slate-200 bg-white" data-testid={`pruefung-${phase}`} open={!gespeichert}>
      <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-slate-900">
        {PHASE_LABEL[phase]}{p.abgeschlossen ? ' · abgeschlossen' : gespeichert ? ' · gespeichert' : ' · noch nicht erfasst'}
        {p.fotos.length > 0 && <span className="ml-2 font-normal text-slate-500">{p.fotos.length} {p.fotos.length === 1 ? 'Foto' : 'Fotos'}</span>}
      </summary>
      <div className="space-y-3 px-3 pb-3">
        {p.zeilen.length === 0 ? <p className="text-xs text-slate-600">Die Vermietung hat noch keine Positionen mit Menge und Bezeichnung.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-left text-slate-600"><th className="py-1 pr-2">Pos.</th><th className="py-1 pr-2">Bezeichnung</th><th className="py-1 pr-2 text-right">Soll</th><th className="py-1 pr-2">{IST_LABEL[phase]}</th><th className="py-1 pr-2">Zustand</th><th className="py-1">Notiz</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {p.zeilen.map((z, i) => (
                  <tr key={z.pos} data-testid={`pruefung-${phase}-zeile`}>
                    <td className="py-1 pr-2">{z.pos}</td>
                    <td className="py-1 pr-2">{z.bezeichnung}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{z.soll.toLocaleString('de-DE', { maximumFractionDigits: 3 })} {z.einheit}</td>
                    <td className="py-1 pr-2"><div className="flex items-center gap-1"><input type="number" min={0} step="any" inputMode="decimal" aria-label={`${IST_LABEL[phase]} Position ${z.pos}`} className={feld + ' w-20'} value={z.ist ?? ''} onChange={(e) => setZeile(i, { ist: e.target.value === '' ? null : Number(e.target.value) })} /><button type="button" className="text-[11px] text-slate-600 underline" onClick={() => setZeile(i, { ist: z.soll })}>= Soll</button></div></td>
                    <td className="py-1 pr-2"><select aria-label={`Zustand Position ${z.pos}`} className={feld} value={z.zustand} onChange={(e) => setZeile(i, { zustand: e.target.value as Zustand })}>{ZUSTAENDE.map((s) => <option key={s} value={s}>{ZUSTAND_LABEL[s]}</option>)}</select></td>
                    <td className="py-1"><input className={feld + ' w-40'} maxLength={200} aria-label={`Notiz Position ${z.pos}`} value={z.notiz} onChange={(e) => setZeile(i, { notiz: e.target.value })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button type="button" className="mt-2 text-xs text-slate-700 underline" onClick={() => setP((a) => ({ ...a, zeilen: a.zeilen.map((z) => (z.ist === null ? { ...z, ist: z.soll } : z)) }))}>Alle offenen Mengen auf Soll setzen</button>
          </div>
        )}
        {abw.length > 0 && <ul className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900" data-testid={`pruefung-${phase}-abweichungen`}>{abw.map((a) => <li key={a}>• {a}</li>)}</ul>}
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="block text-xs font-medium text-slate-600">Datum<input type="date" className={feld + ' w-full'} value={p.datum} onChange={(e) => setP((a) => ({ ...a, datum: e.target.value }))} /></label>
          <label className="block text-xs font-medium text-slate-600 sm:col-span-2">Geprüft von<input className={feld + ' w-full'} maxLength={120} value={p.geprueft_von} onChange={(e) => setP((a) => ({ ...a, geprueft_von: e.target.value }))} /></label>
          <label className="block text-xs font-medium text-slate-600 sm:col-span-3">Bemerkung<textarea rows={2} className={feld + ' w-full'} maxLength={1000} value={p.bemerkung} onChange={(e) => setP((a) => ({ ...a, bemerkung: e.target.value }))} /></label>
        </div>
        <div>
          <p className="mb-1 text-xs font-medium text-slate-600">Fotos ({p.fotos.length} von {MAX_FOTOS})</p>
          <div className="flex flex-wrap gap-2">
            {p.fotos.map((f) => (
              <div key={f.pfad} className="relative">
                <a href={BUCKET + f.pfad} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={BUCKET + f.pfad} alt={f.name} className="h-20 w-20 rounded-lg border border-slate-200 object-cover" />
                </a>
                <button type="button" aria-label="Foto löschen" disabled={laedt} onClick={() => void fotoLoeschen(f.pfad)} className="absolute -right-1 -top-1 h-6 w-6 rounded-full bg-white text-xs text-red-700 shadow ring-1 ring-slate-300">×</button>
              </div>
            ))}
          </div>
          <label className="mt-2 inline-block cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800">
            Fotos aufnehmen oder auswählen
            <input type="file" accept="image/*" multiple className="sr-only" disabled={laedt || p.fotos.length >= MAX_FOTOS} data-testid={`pruefung-${phase}-foto`} onChange={(e) => { void fotosHochladen(e.target.files); e.target.value = '' }} />
          </label>
        </div>
        {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`rounded-lg border p-2 text-xs ${meldung.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{meldung.text}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={laedt} onClick={() => void speichern(false)} className="h-9 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white disabled:opacity-50">Speichern</button>
          {!p.abgeschlossen && <button type="button" disabled={laedt || p.zeilen.length === 0} onClick={() => void speichern(true)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 disabled:opacity-50">{PHASE_LABEL[phase]} abschließen</button>}
          <button type="button" disabled={laedt || p.zeilen.length === 0} onClick={() => void protokoll()} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 disabled:opacity-50">Protokoll (PDF)</button>
        </div>
      </div>
    </details>
  )
}

export default function MietPruefung({ vermietung, onAktualisiert }: { vermietung: PruefVermietung; onAktualisiert: (neu: Partial<PruefVermietung>) => void }) {
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2" data-testid="vermietung-pruefung">
      <p className="text-sm font-semibold text-slate-900">Übergabe und Rückgabe</p>
      <p className="text-xs text-slate-600">Materialliste mit Stückzahlen und Zustand, dazu Fotos. Das Protokoll gibt es als PDF. Die Positionen stammen aus dem gespeicherten Stand der Vermietung.</p>
      {PHASEN.map((ph) => <Karte key={ph + vermietung.id + vermietung.positions.length} v={vermietung} phase={ph} onAktualisiert={onAktualisiert} />)}
    </div>
  )
}
