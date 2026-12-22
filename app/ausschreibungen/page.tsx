'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  ABGABE_LABEL, istArchiviert, AUSSCHREIBUNG_STATUS_LABEL, BEHANDLUNG_LABEL, BEHANDLUNGEN, KATEGORIE_LABEL, fristLage, fristText, groesseText, kennzahlen, ordneEin, titelAus, LEERE_ECKDATEN, LIMITS,
  type AusschreibungStatus, type Behandlung, type DateiKurz, type Eckdaten,
} from '@/lib/ausschreibung'
import { mimeVon, type Paket, type PaketDatei } from '@/lib/ausschreibung-import'
import Bieterprofil from '@/components/ausschreibung/Bieterprofil'

// ============================================================
// SCAFFOLD OS – Ausschreibungsmanagement (Paket 1): Übersicht und Import
// Das Paket der Vergabeplattform (ZIP) wird im Browser entpackt, jede Datei eingeordnet, Fristen und Vergabenummer werden aus den
// Vergabetexten gelesen. Vor dem Import lässt sich alles prüfen und ändern.
// ============================================================

interface Zeile { id: string; titel: string; vergabenummer: string | null; auftraggeber: string | null; angebotsfrist: string | null; bindefrist: string | null; status: AusschreibungStatus; created_at: string; dateien: DateiKurz[] }
const jetztLokal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }
const LAGE_FARBE: Record<string, string> = { keine: 'bg-slate-100 text-slate-600', offen: 'bg-slate-100 text-slate-700', bald: 'bg-amber-100 text-amber-800', heute: 'bg-red-100 text-red-800', abgelaufen: 'bg-red-100 text-red-800' }
const feld = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm'

export default function AusschreibungenSeite() {
  const router = useRouter()
  const [liste, setListe] = useState<Zeile[] | null>(null)
  const [fehler, setFehler] = useState('')
  const [archivZeigen, setArchivZeigen] = useState(false)
  const lade = useCallback(() => {
    fetch('/api/ausschreibungen', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (j.success) { setListe(j.ausschreibungen || []); setFehler('') } else setFehler(j.error || 'Die Ausschreibungen konnten nicht geladen werden.') })
      .catch(() => setFehler('Die Ausschreibungen konnten nicht geladen werden.'))
  }, [])
  useEffect(() => { lade() }, [lade])

  const [profilOffen, setProfilOffen] = useState(false)
  // ─── Löschen aus der Liste (Rückfrage in der Zeile) ───
  const [loeschId, setLoeschId] = useState<string | null>(null)
  const [loeschtId, setLoeschtId] = useState<string | null>(null)
  const [loeschFehler, setLoeschFehler] = useState('')
  async function loescheZeile(id: string) {
    setLoeschtId(id); setLoeschFehler('')
    try {
      const r = await fetch(`/api/ausschreibungen?id=${id}`, { method: 'DELETE' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) { setLoeschFehler(j.error || 'Löschen fehlgeschlagen.'); return }
      setListe((l) => (l ? l.filter((x) => x.id !== id) : l)); setLoeschId(null)
    } catch { setLoeschFehler('Löschen fehlgeschlagen.') }
    finally { setLoeschtId(null) }
  }
  // ─── Import ───
  const dateiRef = useRef<HTMLInputElement>(null)
  const [paketName, setPaketName] = useState('')
  const [paket, setPaket] = useState<Paket | null>(null)
  const [kopf, setKopf] = useState<Eckdaten & { titel: string }>({ titel: '', vergabenummer: '', massnahme: '', leistung: '', auftraggeber: '', angebotsfrist: '', bindefrist: '' })
  const [arbeit, setArbeit] = useState('')
  const [importFehler, setImportFehler] = useState('')
  const [fortschritt, setFortschritt] = useState<{ fertig: number; gesamt: number } | null>(null)

  /** Einzelne Dateien (z. B. ein Laserscan .e57) ohne ZIP: legen eine neue Ausschreibung nur mit diesen Dateien an. */
  async function waehleDateien(dateien: File[]) {
    setImportFehler(''); setPaket(null)
    const zuGross = dateien.find((d) => d.size > LIMITS.dateiBytes)
    if (zuGross) { setImportFehler(`„${zuGross.name}“ ist zu groß (höchstens 50 MB je Datei).`); return }
    if (dateien.reduce((t, d) => t + d.size, 0) > LIMITS.gesamtBytes) { setImportFehler('Die Dateien sind zu groß (höchstens 400 MB insgesamt).'); return }
    setArbeit('Dateien werden gelesen …')
    try {
      const liste: PaketDatei[] = []
      for (const f of dateien) liste.push({ ...ordneEin(f.name, '', 0), name: f.name, ordner: '', groesse: f.size, felder: 0, daten: new Uint8Array(await f.arrayBuffer()) })
      setPaket({ dateien: liste, eckdaten: { ...LEERE_ECKDATEN }, uebersprungen: [] })
      setPaketName(dateien.length === 1 ? dateien[0].name : `${dateien.length} Dateien`)
      setKopf({ ...LEERE_ECKDATEN, titel: dateien[0].name.replace(/\.[^.]+$/, '') })
    } catch (e) { setImportFehler((e as Error)?.message || 'Die Dateien konnten nicht gelesen werden.') }
    finally { setArbeit(''); if (dateiRef.current) dateiRef.current.value = '' }
  }
  async function waehle(zip: File) {
    setImportFehler(''); setPaket(null)
    if (!/\.zip$/i.test(zip.name)) { await waehleDateien([zip]); return }
    if (zip.size > 400 * 1024 * 1024) { setImportFehler('Die ZIP-Datei ist zu groß (höchstens 400 MB).'); return }
    setArbeit('Paket wird entpackt und eingeordnet …')
    try {
      await new Promise((r) => setTimeout(r, 30)) // Meldung zeigen, bevor das Entpacken den Browser kurz beschäftigt
      const { lesePaket } = await import('@/lib/ausschreibung-import')
      const p = await lesePaket(zip)
      if (!p.dateien.length) throw new Error('In der ZIP-Datei wurden keine Dateien gefunden.')
      setPaket(p); setPaketName(zip.name); setKopf({ ...p.eckdaten, titel: titelAus(p.eckdaten, zip.name) })
    } catch (e) { setImportFehler((e as Error)?.message || 'Die ZIP-Datei konnte nicht gelesen werden.') }
    finally { setArbeit(''); if (dateiRef.current) dateiRef.current.value = '' }
  }
  const aendereDatei = (i: number, behandlung: Behandlung) => setPaket((p) => (p ? { ...p, dateien: p.dateien.map((d, n) => (n === i ? { ...d, behandlung, abgabe: behandlung === 'lesen' ? 'keine' : d.abgabe === 'keine' ? 'pflicht' : d.abgabe, separat: behandlung === 'lesen' ? false : d.separat } : d)) } : p))

  async function importiere() {
    if (!paket) return
    if (!kopf.titel.trim()) { setImportFehler('Bitte einen Titel eintragen.'); return }
    setImportFehler(''); setArbeit('Ausschreibung wird angelegt …')
    let angelegt: string | null = null
    try {
      const r = await fetch('/api/ausschreibungen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'anlegen', kopf: { ...kopf, paket_name: paketName }, dateien: paket.dateien.map(({ daten: _d, ...rest }) => rest) }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Ausschreibung konnte nicht angelegt werden.')
      angelegt = j.id as string
      const uploads = j.uploads as { id: string; pfad: string; token: string }[]
      const speicher = createClient().storage.from(j.bucket)
      setFortschritt({ fertig: 0, gesamt: uploads.length }); setArbeit('Dateien werden hochgeladen …')
      const misslungen: string[] = []
      let naechste = 0, fertig = 0
      const laeufer = async () => {
        while (naechste < uploads.length) {
          const i = naechste++, u = uploads[i], d: PaketDatei = paket.dateien[i]
          let ok = false
          for (let versuch = 0; versuch < 2 && !ok; versuch++) {
            const { error } = await speicher.uploadToSignedUrl(u.pfad, u.token, new Blob([d.daten as BlobPart], { type: mimeVon(d.name) }), { contentType: mimeVon(d.name), upsert: true })
            ok = !error
          }
          if (ok) await fetch('/api/ausschreibungen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'hochgeladen', ids: [u.id] }) }).catch(() => undefined)
          else misslungen.push(d.name)
          setFortschritt({ fertig: ++fertig, gesamt: uploads.length })
        }
      }
      await Promise.all([laeufer(), laeufer(), laeufer()])
      if (misslungen.length) { window.alert(`Diese Dateien konnten nicht hochgeladen werden:\n${misslungen.join('\n')}\n\nDie Ausschreibung ist angelegt; die übrigen Dateien sind vorhanden.`) }
      router.push(`/ausschreibungen/${angelegt}`)
    } catch (e) {
      setImportFehler((e as Error)?.message || 'Der Import ist fehlgeschlagen.')
      if (angelegt) router.push(`/ausschreibungen/${angelegt}`)
    } finally { setArbeit(''); setFortschritt(null) }
  }

  const jetzt = jetztLokal()
  const zahl = (b: Behandlung) => paket?.dateien.filter((d) => d.behandlung === b).length ?? 0

  return (
    <main className="mx-auto max-w-6xl p-4 text-slate-900">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-bold">Ausschreibungsmanagement</h1>
          <p className="text-sm text-slate-600">Öffentliche Ausschreibungen ohne Papier: Paket der Vergabeplattform importieren, Unterlagen einordnen, Fristen im Blick behalten.</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={() => setProfilOffen((x) => !x)} className="rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50" data-testid="as-bieterprofil">{profilOffen ? 'Bieterprofil schließen' : 'Bieterprofil'}</button>
          <Link href="/gaeb" className="rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">Leistungsverzeichnis (GAEB) öffnen</Link>
          <input ref={dateiRef} type="file" multiple className="hidden" onChange={(e) => { const fs = Array.from(e.target.files || []); if (fs.length === 1) void waehle(fs[0]); else if (fs.length > 1) { if (fs.some((f) => /\.zip$/i.test(f.name))) setImportFehler('Bitte die ZIP-Datei einzeln wählen.'); else void waehleDateien(fs) } }} data-testid="as-zip" />
          <button type="button" disabled={!!arbeit} onClick={() => dateiRef.current?.click()} className="rounded-md bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d9480f] disabled:opacity-60" data-testid="as-import">Ausschreibung importieren (ZIP oder Datei)</button>
        </div>
      </div>

      {profilOffen && <section className="mb-6 rounded-lg border border-slate-300 bg-white p-4"><h2 className="mb-1 text-base font-semibold">Bieterprofil</h2><Bieterprofil /></section>}
      {arbeit && <div className="mb-4 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">{arbeit}{fortschritt ? ` ${fortschritt.fertig} von ${fortschritt.gesamt}` : ''}{fortschritt && <div className="mt-2 h-2 rounded bg-blue-100"><div className="h-2 rounded bg-blue-600" style={{ width: `${Math.round((fortschritt.fertig / Math.max(1, fortschritt.gesamt)) * 100)}%` }} /></div>}</div>}
      {importFehler && <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{importFehler}</div>}

      {paket && !fortschritt && (
        <section className="mb-6 rounded-lg border border-slate-300 bg-white p-4" data-testid="as-pruefen">
          <h2 className="text-base font-semibold">Import prüfen: {paketName}</h2>
          <p className="mb-3 text-sm text-slate-600">{paket.dateien.length} Dateien gefunden: {zahl('ausfuellen')} zum Ausfüllen, {zahl('gaeb')} Leistungsverzeichnis, {zahl('lesen')} nur Information. Die Angaben unten stammen aus den Vergabetexten; bitte prüfen und bei Bedarf ändern.</p>
          {paket.uebersprungen.length > 0 && <p className="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">Nicht übernommen: {paket.uebersprungen.join('; ')}</p>}
          <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="text-sm md:col-span-2">Titel<input className={feld} maxLength={200} value={kopf.titel} onChange={(e) => setKopf({ ...kopf, titel: e.target.value })} data-testid="as-titel" /></label>
            <label className="text-sm">Vergabenummer<input className={feld} value={kopf.vergabenummer} onChange={(e) => setKopf({ ...kopf, vergabenummer: e.target.value })} /></label>
            <label className="text-sm">Auftraggeber / Vergabestelle<input className={feld} value={kopf.auftraggeber} onChange={(e) => setKopf({ ...kopf, auftraggeber: e.target.value })} /></label>
            <label className="text-sm">Ablauf der Angebotsfrist<input type="datetime-local" className={feld} value={kopf.angebotsfrist} onChange={(e) => setKopf({ ...kopf, angebotsfrist: e.target.value })} /></label>
            <label className="text-sm">Bindefrist bis<input type="date" className={feld} value={kopf.bindefrist} onChange={(e) => setKopf({ ...kopf, bindefrist: e.target.value })} /></label>
          </div>
          <div className="max-h-[50vh] overflow-auto rounded border border-slate-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-slate-600"><tr><th className="px-3 py-2 font-medium">Datei</th><th className="px-3 py-2 font-medium">Art</th><th className="px-3 py-2 font-medium">Was ist zu tun?</th><th className="px-3 py-2 font-medium">Abgabe</th><th className="px-3 py-2 text-right font-medium">Größe</th></tr></thead>
              <tbody>
                {paket.dateien.map((d, i) => (
                  <tr key={`${d.ordner}/${d.name}`} className="border-t border-slate-100">
                    <td className="px-3 py-1.5"><span className="font-medium">{d.name}</span>{d.ordner && <span className="block text-xs text-slate-500">{d.ordner}</span>}{d.hinweis && <span className="block text-xs text-slate-500">{d.hinweis}</span>}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">{KATEGORIE_LABEL[d.kategorie]}{d.felder > 0 ? ` · ${d.felder} Felder` : ''}</td>
                    <td className="px-3 py-1.5"><select className="rounded border border-slate-300 bg-white px-2 py-1 text-sm" value={d.behandlung} onChange={(e) => aendereDatei(i, e.target.value as Behandlung)}>{BEHANDLUNGEN.map((b) => <option key={b} value={b}>{BEHANDLUNG_LABEL[b]}</option>)}</select></td>
                    <td className="px-3 py-1.5 whitespace-nowrap">{ABGABE_LABEL[d.abgabe]}{d.separat ? ' · getrennt hochladen' : ''}</td>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">{groesseText(d.groesse)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex gap-3">
            <button type="button" onClick={importiere} disabled={!!arbeit} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60" data-testid="as-importieren">Importieren</button>
            <button type="button" onClick={() => setPaket(null)} disabled={!!arbeit} className="rounded-md border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50">Abbrechen</button>
          </div>
        </section>
      )}

      {fehler && <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{fehler}</div>}
      {!fehler && liste === null && <p className="text-sm text-slate-500">Lade Ausschreibungen …</p>}
      {liste && liste.length === 0 && !paket && <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">Noch keine Ausschreibung importiert. Das Paket von der Vergabeplattform als ZIP-Datei herunterladen und hier importieren.</div>}
      {loeschFehler && <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{loeschFehler}</div>}
      {liste && liste.some((a) => istArchiviert(a.status)) && (
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={() => setArchivZeigen((v) => !v)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs hover:bg-slate-50" data-testid="as-archiv-umschalten">{archivZeigen ? 'Archiv ausblenden' : `Archiv anzeigen (${liste.filter((a) => istArchiviert(a.status)).length})`}</button>
        </div>
      )}
      {liste && liste.length > 0 && liste.every((a) => istArchiviert(a.status)) && !archivZeigen && <p className="mb-2 text-sm text-slate-600" data-testid="as-nur-archiv">Es gibt keine laufenden Ausschreibungen. Archivierte (Auftrag nicht erhalten) siehst Du über „Archiv anzeigen“.</p>}
      {liste && liste.length > 0 && !(liste.every((a) => istArchiviert(a.status)) && !archivZeigen) && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm" data-testid="as-liste">
            <thead className="bg-slate-50 text-left text-slate-600"><tr><th className="px-3 py-2 font-medium">Ausschreibung</th><th className="px-3 py-2 font-medium">Angebotsfrist</th><th className="px-3 py-2 font-medium">Bearbeitung</th><th className="px-3 py-2 font-medium">Dateien</th><th className="px-3 py-2 font-medium">Stand</th><th className="px-3 py-2 font-medium"><span className="sr-only">Aktionen</span></th></tr></thead>
            <tbody>
              {liste.filter((a) => archivZeigen || !istArchiviert(a.status)).map((a) => {
                const k = kennzahlen(a.dateien), f = fristLage(a.angebotsfrist, jetzt), laeuft = a.status === 'in_bearbeitung'
                return (
                  <tr key={a.id} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => router.push(`/ausschreibungen/${a.id}`)}>
                    <td className="px-3 py-2"><Link href={`/ausschreibungen/${a.id}`} className="font-medium text-blue-700 hover:underline" onClick={(e) => e.stopPropagation()}>{a.titel}</Link><span className="block text-xs text-slate-500">{[a.vergabenummer, a.auftraggeber].filter(Boolean).join(' · ') || '—'}</span></td>
                    <td className="px-3 py-2 whitespace-nowrap">{fristText(a.angebotsfrist)}{laeuft && f.lage !== 'keine' && <span className={`ml-2 rounded px-2 py-0.5 text-xs ${LAGE_FARBE[f.lage]}`}>{f.lage === 'abgelaufen' ? 'abgelaufen' : f.lage === 'heute' ? 'heute' : `noch ${f.tage} Tage`}</span>}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{k.fertig} von {k.zuBearbeiten} fertig ({k.fortschritt} %)</td>
                    <td className="px-3 py-2">{k.gesamt}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{AUSSCHREIBUNG_STATUS_LABEL[a.status]}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                      {loeschId === a.id ? (
                        <span className="inline-flex items-center gap-2 text-xs" data-testid="as-loeschen-frage">
                          <span className="text-slate-700">Mit allen {k.gesamt} Dateien endgültig löschen?</span>
                          <button type="button" disabled={loeschtId === a.id} onClick={() => void loescheZeile(a.id)} className="rounded-md bg-red-600 px-2 py-1 font-semibold text-white hover:bg-red-700 disabled:opacity-60" data-testid="as-loeschen-ja">{loeschtId === a.id ? 'Löscht …' : 'Ja, löschen'}</button>
                          <button type="button" disabled={loeschtId === a.id} onClick={() => setLoeschId(null)} className="rounded-md border border-slate-300 px-2 py-1 hover:bg-slate-50">Abbrechen</button>
                        </span>
                      ) : (
                        <button type="button" onClick={() => { setLoeschFehler(''); setLoeschId(a.id) }} className="rounded-md border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50" data-testid="as-loeschen">Löschen</button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  )
}
