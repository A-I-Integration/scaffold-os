'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { jsPDF } from 'jspdf'
import { uploadVertragsdokument } from '@/lib/vertrag-upload-client'
import { KATEGORIEN, mappeUrl } from '@/lib/baustellenmappe'
import { MELDUNGS_ARTEN, type MeldungsArt } from '@/lib/baustellen-meldungen'
import Geruestabschnitte from '@/components/Geruestabschnitte'
import Verankerungsprotokoll from '@/components/Verankerungsprotokoll'
import Geruestpruefung from '@/components/Geruestpruefung'
import Pruefschild from '@/components/Pruefschild'
import Uebergabeprotokoll from '@/components/Uebergabeprotokoll'
import Aufbauvorbereitung from '@/components/Aufbauvorbereitung'
import Gefaehrdungsbeurteilung from '@/components/Gefaehrdungsbeurteilung'
import Unterweisung from '@/components/Unterweisung'
import { Pflichtenuebertragung, Betriebsanweisung } from '@/components/ArbeitsschutzFormulare'

// ============================================================
// SCAFFOLD OS – Baustellenmappe (Reiter in der Baustelle)
// Unterlagen je Baustelle ablegen, für die Mappe freigeben, QR-Code/Link für das
// Gerüst erzeugen (Aushang als PDF) und Firmen-Vorlagen übernehmen.
// ============================================================

interface Dok { id: string; name: string; typ: string | null; datum: string | null; url: string; bezeichnung: string | null; kategorie: string | null; inMappe: boolean }
interface Link { id: string; token: string; label: string | null; created_at: string; status: 'aktiv' | 'abgelaufen' | 'widerrufen' }

interface Meldung { id: string; art: string; text: string; created_at: string }
interface Reiter { id: string; name: string }
const feld = 'border border-[#d8cfc4] rounded-md px-2 py-1.5 bg-white text-black focus:outline-none focus:ring-2 focus:ring-[#e8590c]/30'
const knopf = 'rounded-md border border-[#d8cfc4] px-3 py-1.5 bg-[#faf6f1] text-black hover:bg-[#f3e9dc] disabled:opacity-50'
const knopfAkzent = 'rounded-md px-3 py-1.5 bg-[#e8590c] text-white hover:bg-[#c94a08] disabled:opacity-50'
const karte = 'rounded-xl border border-[#e6ddd2] bg-white p-4 shadow-sm'
// Zurückhaltende Reiterfarben (nur als kleine Akzente)
const FARBEN = ['#3b6ea5', '#4a8a5c', '#b9791f', '#7a5aa6', '#2f8a8a', '#b4546a']
const SONSTIGES = 'Sonstiges'
const istBild = (d: { typ: string | null; name: string }) => (d.typ || '').startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(d.name)
const istPdf = (d: { typ: string | null; name: string }) => d.typ === 'application/pdf' || /\.pdf$/i.test(d.name)

export default function Baustellenmappe({ projectId, projektName, adresse }: { projectId: string; projektName: string; adresse?: string | null }) {
  const [dok, setDok] = useState<Dok[]>([])
  const [vorlagen, setVorlagen] = useState<Dok[]>([])
  const [links, setLinks] = useState<Link[]>([])
  const [reiter, setReiter] = useState<Reiter[]>([])
  const [reiterFehlt, setReiterFehlt] = useState(false)
  const [tabelleFehlt, setTabelleFehlt] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fehler, setFehler] = useState('')
  const [label, setLabel] = useState('')
  const [meldungen, setMeldungen] = useState<Meldung[]>([])
  const [meldungFehlt, setMeldungFehlt] = useState(false)
  const [mArt, setMArt] = useState<MeldungsArt>('freigemeldet')
  const [mAm, setMAm] = useState('')
  const [mZum, setMZum] = useState('')
  const [mZusatz, setMZusatz] = useState('')
  const [qr, setQr] = useState<{ id: string; dataUrl: string; url: string } | null>(null)
  const [ansicht, setAnsicht] = useState<string>('uebersicht')
  const [neuerReiter, setNeuerReiter] = useState('')
  const [offen, setOffen] = useState<string | null>(null) // id des Dokuments im Seitenfeld

  const lade = useCallback(async () => {
    try {
      const r = await fetch(`/api/baustellenmappe?project_id=${projectId}`)
      const j = await r.json()
      if (!j.success) throw new Error(j.error)
      setDok(j.dokumente); setVorlagen(j.vorlagen); setLinks(j.links); setTabelleFehlt(!!j.linkTabelleFehlt); setMeldungen(j.meldungen || []); setMeldungFehlt(!!j.meldungenTabelleFehlt)
      setReiter(j.reiter || []); setReiterFehlt(!!j.reiterTabelleFehlt); setFehler('')
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen') }
  }, [projectId])
  useEffect(() => { void lade() }, [lade])

  useEffect(() => {
    if (!offen) return
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setOffen(null) }
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f)
  }, [offen])

  const lauf = async (f: () => Promise<void>) => { setBusy(true); setFehler(''); try { await f(); await lade() } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehlgeschlagen') } finally { setBusy(false) } }
  const post = async (body: Record<string, unknown>) => { const r = await fetch('/api/baustellenmappe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json(); if (!j.success) throw new Error(j.error); return j }
  const patch = async (body: Record<string, unknown>) => { const r = await fetch('/api/baustellenmappe', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json(); if (!j.success) throw new Error(j.error) }

  const hochladen = (dateien: File[], kategorie: string | null, alsVorlage = false) => lauf(async () => {
    for (const datei of dateien) {
      const up = await uploadVertragsdokument(datei, alsVorlage ? 'unzugeordnet' : projectId, alsVorlage ? 'vorlagen' : 'mappe')
      await post({ action: alsVorlage ? 'vorlage' : 'dokument', project_id: projectId, storage_path: up.storage_path, file_name: up.file_name, file_type: up.file_type, kategorie: kategorie && kategorie !== SONSTIGES ? kategorie : undefined })
    }
  })

  const linkAnlegen = () => lauf(async () => { await post({ action: 'link', project_id: projectId, label }); setLabel('') })
  const widerrufen = (id: string) => lauf(async () => {
    if (!confirm('Link widerrufen? Der QR-Code an der Baustelle funktioniert dann nicht mehr.')) return
    const r = await fetch(`/api/baustellenmappe?id=${id}`, { method: 'DELETE' }); const j = await r.json(); if (!j.success) throw new Error(j.error)
    if (qr?.id === id) setQr(null)
  })

  const zeigeQr = async (l: Link) => {
    const url = mappeUrl(window.location.origin, l.token)
    setQr({ id: l.id, url, dataUrl: await QRCode.toDataURL(url, { width: 600, margin: 2, color: { dark: '#000000', light: '#ffffff' } }) })
  }

  // Aushang für die Baustelle: QR-Code groß, mit Baustelle und Hinweis (A4, wetterfest laminierbar)
  const aushangPdf = () => {
    if (!qr) return
    const doc = new jsPDF()
    const w = doc.internal.pageSize.getWidth()
    doc.setFont('helvetica', 'bold'); doc.setFontSize(26); doc.text('Baustellenunterlagen', w / 2, 30, { align: 'center' })
    doc.setFontSize(18); doc.text(doc.splitTextToSize(projektName, w - 30), w / 2, 46, { align: 'center' })
    if (adresse) { doc.setFont('helvetica', 'normal'); doc.setFontSize(14); doc.text(doc.splitTextToSize(adresse, w - 30), w / 2, 62, { align: 'center' }) }
    doc.addImage(qr.dataUrl, 'PNG', (w - 130) / 2, 75, 130, 130)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('QR-Code mit dem Handy scannen', w / 2, 218, { align: 'center' })
    doc.setFont('helvetica', 'normal'); doc.setFontSize(12)
    doc.text('Prüfprotokoll, Kennzeichnung und weitere Unterlagen dieser Baustelle –', w / 2, 228, { align: 'center' })
    doc.text('immer aktuell, auch wenn Papier fehlt oder unleserlich ist.', w / 2, 235, { align: 'center' })
    doc.setFontSize(10); doc.text(qr.url, w / 2, 250, { align: 'center' })
    doc.save(`Aushang-Baustellenunterlagen-${projektName.replace(/[^\w\-]+/g, '_')}.pdf`)
  }

  const aktiveLinks = links.filter((l) => l.status === 'aktiv')

  // Reiter = angelegte Reiter + Einordnungen vorhandener Dokumente; „Sonstiges“ gibt es immer
  const reiterNamen = useMemo(() => {
    const namen: string[] = []
    const add = (n: string) => { if (n && !namen.some((x) => x.toLowerCase() === n.toLowerCase())) namen.push(n) }
    for (const r of reiter) add(r.name)
    for (const d of dok) add(d.kategorie || SONSTIGES)
    add(SONSTIGES)
    return namen
  }, [reiter, dok])
  const dokVon = (name: string) => dok.filter((d) => (d.kategorie || SONSTIGES).toLowerCase() === name.toLowerCase())
  const farbe = (name: string) => FARBEN[Math.max(0, reiterNamen.indexOf(name)) % FARBEN.length]
  const angelegt = (name: string) => reiter.find((r) => r.name.toLowerCase() === name.toLowerCase())
  const dokOffen = dok.find((d) => d.id === offen) || null
  const reiterAnlegen = () => lauf(async () => {
    const n = neuerReiter.trim(); if (!n) return
    await post({ action: 'reiter', project_id: projectId, name: n }); setNeuerReiter(''); setAnsicht('reiter:' + n)
  })

  const navKnopf = (id: string, text: string, opts?: { zahl?: number; punkt?: string }) => {
    const aktiv = ansicht === id
    return (
      <button key={id} type="button" onClick={() => setAnsicht(id)} aria-current={aktiv ? 'page' : undefined}
        className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left whitespace-nowrap transition-colors ${aktiv ? 'bg-[#fff1e6] text-[#b84406] font-semibold' : 'hover:bg-[#f6f0e8] text-black'}`}>
        <span className="flex items-center gap-2 min-w-0">
          {opts?.punkt && <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: opts.punkt }} />}
          <span className="truncate">{text}</span>
        </span>
        {opts?.zahl !== undefined && <span className={`text-xs rounded-full px-2 py-0.5 ${aktiv ? 'bg-[#e8590c] text-white' : 'bg-[#efe7dc] text-black/70'}`}>{opts.zahl}</span>}
      </button>
    )
  }
  const gruppe = (t: string) => <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-black/50">{t}</p>

  const dokKarte = (d: Dok) => {
    const k = d.kategorie || SONSTIGES
    return (
      <div key={d.id} className="flex items-center gap-3 rounded-lg border border-[#e6ddd2] bg-white px-3 py-2.5 hover:border-[#e8590c]/50" style={{ borderLeft: `4px solid ${farbe(k)}` }}>
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOffen(d.id)} aria-label={`${d.bezeichnung || d.name} ansehen`}>
          <span className="block truncate font-medium">{d.bezeichnung || d.name}</span>
          <span className="block text-xs text-black/60">{d.datum ? new Date(d.datum).toLocaleDateString('de-DE') : ''} · {istPdf(d) ? 'PDF' : istBild(d) ? 'Bild' : 'Datei'}</span>
        </button>
        <span className={`rounded-full px-2 py-0.5 text-xs ${d.inMappe ? 'bg-[#e3f2e8] text-[#2c6e45]' : 'bg-[#efe7dc] text-black/60'}`}>{d.inMappe ? 'im QR-Code' : 'intern'}</span>
        <button type="button" className={knopf} onClick={() => setOffen(d.id)}>Ansehen</button>
      </div>
    )
  }

  const aktuellerReiter = ansicht.startsWith('reiter:') ? ansicht.slice(7) : null

  return (
    <div className="text-[15px] text-black" data-testid="mappe-layout">
      {fehler && <p className="mb-3 text-red-600">❌ {fehler}</p>}
      {tabelleFehlt && <p className="mb-3 rounded border border-amber-400 bg-amber-50 px-3 py-2">Die Link-Tabelle fehlt noch. Bitte die SQL „phase-baustellenmappe.sql“ einmalig im Supabase SQL-Editor ausführen.</p>}

      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        {/* Navigation links */}
        <nav className="md:w-60 md:shrink-0 rounded-xl border border-[#e6ddd2] bg-[#fdfaf6] p-2 flex md:flex-col gap-1 overflow-x-auto md:overflow-visible" aria-label="Baustellenmappe">
          {navKnopf('uebersicht', 'Übersicht')}
          {gruppe('Gerüst')}
          {navKnopf('geruest', 'Gerüstabschnitte')}
          {navKnopf('meldungen', 'Meldungen', { zahl: meldungen.length })}
          {gruppe('Unterlagen')}
          {reiterNamen.map((n) => navKnopf('reiter:' + n, n, { zahl: dokVon(n).length, punkt: farbe(n) }))}
          {gruppe('Weiteres')}
          {navKnopf('formulare', 'Formulare erstellen')}
          {navKnopf('vorlagen', 'Vorlagen der Firma', { zahl: vorlagen.length })}
          {navKnopf('qr', 'QR-Code & Link', { zahl: aktiveLinks.length })}
        </nav>

        {/* Inhalt rechts */}
        <div className="min-w-0 flex-1 space-y-4">
          {ansicht === 'uebersicht' && (
            <div className="space-y-4">
              <div className={karte} style={{ borderTop: '4px solid #e8590c' }}>
                <h3 className="font-bold text-base">Baustellenmappe</h3>
                <p className="text-black/70">{projektName}{adresse ? ` · ${adresse}` : ''}</p>
                <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                  <button type="button" onClick={() => setAnsicht('reiter:' + SONSTIGES)} className="rounded-lg bg-[#eaf1f8] p-3 text-left"><span className="block text-2xl font-bold text-[#2f5d8a]">{dok.length}</span><span className="text-sm">Dokumente</span></button>
                  <div className="rounded-lg bg-[#e3f2e8] p-3"><span className="block text-2xl font-bold text-[#2c6e45]">{dok.filter((d) => d.inMappe).length}</span><span className="text-sm">im QR-Code sichtbar</span></div>
                  <button type="button" onClick={() => setAnsicht('meldungen')} className="rounded-lg bg-[#fdf1d9] p-3 text-left"><span className="block text-2xl font-bold text-[#8a5a12]">{meldungen.length}</span><span className="text-sm">aktive Meldung</span></button>
                  <button type="button" onClick={() => setAnsicht('qr')} className="rounded-lg bg-[#efe9f7] p-3 text-left"><span className="block text-2xl font-bold text-[#5d4690]">{aktiveLinks.length}</span><span className="text-sm">aktiver QR-Link</span></button>
                </div>
              </div>
              {meldungen.map((m) => <div key={m.id} className="rounded-xl border border-[#f0d9a8] bg-[#fff8e6] px-4 py-3 font-semibold">{m.text}</div>)}
              <div className={karte}>
                <h4 className="font-semibold mb-2">Zuletzt hinzugefügt</h4>
                <div className="space-y-2">
                  {dok.slice(0, 5).map(dokKarte)}
                  {dok.length === 0 && <p className="text-black/70">Noch keine Unterlagen. Links einen Reiter wählen und dort Dateien hochladen.</p>}
                </div>
              </div>
            </div>
          )}

          {ansicht === 'geruest' && <Geruestabschnitte projectId={projectId} onAbgelegt={() => void lade()} />}

          {ansicht === 'meldungen' && (
            <section className={`${karte} space-y-2`} data-testid="mappe-meldungen" style={{ borderTop: '4px solid #b9791f' }}>
              <h3 className="font-bold text-base">Meldungen an der Baustelle</h3>
              {meldungFehlt && <p className="rounded border border-amber-400 bg-amber-50 px-3 py-2">Die Meldungen-Tabelle fehlt noch. Bitte die SQL „phase-baustellen-meldungen.sql“ einmalig im Supabase SQL-Editor ausführen.</p>}
              {meldungen.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#f0d9a8] px-3 py-2 bg-[#fff8e6]">
                  <span className="font-semibold">{m.text}</span>
                  <button className={knopf} disabled={busy} onClick={() => lauf(async () => { await post({ action: 'meldung-beenden', id: m.id }) })}>Meldung beenden</button>
                </div>
              ))}
              {meldungen.length === 0 && !meldungFehlt && <p className="text-black/70">Aktuell ist keine Meldung gesetzt.</p>}
              <div className="flex flex-wrap items-center gap-2">
                <select className={feld} value={mArt} onChange={(e) => setMArt(e.target.value as MeldungsArt)} aria-label="Art der Meldung">{MELDUNGS_ARTEN.map((a) => <option key={a.art} value={a.art}>{a.label}</option>)}</select>
                {MELDUNGS_ARTEN.find((a) => a.art === mArt)?.mitDatum && <>
                  <label className="flex items-center gap-1">am <input type="date" className={feld} value={mAm} onChange={(e) => setMAm(e.target.value)} /></label>
                  {mArt === 'freigemeldet' && <label className="flex items-center gap-1">zum <input type="date" className={feld} value={mZum} onChange={(e) => setMZum(e.target.value)} /></label>}
                </>}
                <input className={feld} placeholder={mArt === 'hinweis' ? 'Text des Hinweises' : 'Zusatz (optional)'} value={mZusatz} onChange={(e) => setMZusatz(e.target.value)} maxLength={200} />
                <button className={knopfAkzent} disabled={busy || meldungFehlt} onClick={() => lauf(async () => { await post({ action: 'meldung', project_id: projectId, art: mArt, am: mAm || null, zum: mArt === 'freigemeldet' ? mZum || null : null, zusatz: mZusatz }); setMAm(''); setMZum(''); setMZusatz('') })}>Meldung setzen</button>
              </div>
              <p className="text-sm text-black/70">Die Meldung steht ganz oben auf der Seite, die der QR-Code am Gerüst öffnet. Es gilt immer die neueste Meldung. Du setzt sie selbst, sie ändert sich nicht automatisch.</p>
            </section>
          )}

          {aktuellerReiter !== null && (
            <section className={`${karte} space-y-3`} style={{ borderTop: `4px solid ${farbe(aktuellerReiter)}` }} data-testid="mappe-reiter">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-base">{aktuellerReiter}</h3>
                <div className="flex gap-2">
                  {angelegt(aktuellerReiter) && dokVon(aktuellerReiter).length === 0 && (
                    <button className={`${knopf} text-red-700`} disabled={busy} onClick={() => lauf(async () => { await post({ action: 'reiter-loeschen', id: angelegt(aktuellerReiter)!.id }); setAnsicht('uebersicht') })}>Reiter löschen</button>
                  )}
                  <label className={`${knopfAkzent} cursor-pointer`}>+ Datei in diesen Reiter
                    <input type="file" multiple accept="application/pdf,.pdf,.doc,.docx,image/*" className="hidden" disabled={busy} onChange={(e) => { const f = Array.from(e.target.files || []); if (f.length) void hochladen(f, aktuellerReiter); e.target.value = '' }} />
                  </label>
                </div>
              </div>
              <div className="space-y-2">
                {dokVon(aktuellerReiter).map(dokKarte)}
                {dokVon(aktuellerReiter).length === 0 && <p className="text-black/70">In diesem Reiter liegt noch nichts. Datei hochladen, sie wird hier gespeichert.</p>}
              </div>
              <p className="text-sm text-black/70">Klick auf ein Dokument öffnet es am rechten Rand in voller Ansicht. Nur Dokumente „im QR-Code“ sind über den Aushang sichtbar. Verträge und Preise bitte nicht freigeben.</p>
            </section>
          )}

          {ansicht === 'formulare' && (
            <div className="space-y-5">
              <Verankerungsprotokoll projectId={projectId} onAbgelegt={() => void lade()} />
              <Geruestpruefung projectId={projectId} onAbgelegt={() => void lade()} />
              <Pruefschild projectId={projectId} onAbgelegt={() => void lade()} />
              <Uebergabeprotokoll projectId={projectId} onAbgelegt={() => void lade()} />
              <Gefaehrdungsbeurteilung projectId={projectId} onAbgelegt={() => void lade()} />
              <Unterweisung projectId={projectId} onAbgelegt={() => void lade()} />
              <Pflichtenuebertragung projectId={projectId} onAbgelegt={() => void lade()} />
              <Betriebsanweisung projectId={projectId} onAbgelegt={() => void lade()} />
              <Aufbauvorbereitung projectId={projectId} onAbgelegt={() => void lade()} />
            </div>
          )}

          {ansicht === 'vorlagen' && (
            <section className={`${karte} space-y-2`} style={{ borderTop: '4px solid #7a5aa6' }}>
              <h3 className="font-bold text-base">Vorlagen der Firma</h3>
              <ul className="space-y-1">
                {vorlagen.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2 rounded-lg border border-[#e6ddd2] px-3 py-2">
                    <span>{v.bezeichnung || v.name}{v.kategorie ? ` · ${v.kategorie}` : ''}</span>
                    <span className="flex gap-2"><a href={v.url} target="_blank" rel="noreferrer" className="underline self-center">Öffnen</a>
                      <button className={knopf} disabled={busy} onClick={() => lauf(async () => { await post({ action: 'vorlage-zuordnen', project_id: projectId, media_id: v.id }) })}>Zur Baustelle hinzufügen</button></span>
                  </li>
                ))}
                {vorlagen.length === 0 && <li className="text-black/70">Noch keine Vorlagen. Z. B. leeres Prüfprotokoll oder „Plan für den Gebrauch“ einmal hochladen, dann bei jeder Baustelle mit einem Klick übernehmen.</li>}
              </ul>
              <label className={`${knopf} inline-block cursor-pointer`}>+ Vorlage hochladen
                <input type="file" accept="application/pdf,.pdf,.doc,.docx" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void hochladen([f], null, true); e.target.value = '' }} />
              </label>
            </section>
          )}

          {ansicht === 'qr' && (
            <section className={`${karte} space-y-2`} style={{ borderTop: '4px solid #5d4690' }}>
              <h3 className="font-bold text-base">QR-Code und Link für das Gerüst</h3>
              <div className="flex flex-wrap items-center gap-2">
                <input className={feld} placeholder="Bezeichnung, z. B. Aushang Nordseite" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} />
                <button className={knopfAkzent} disabled={busy || tabelleFehlt} onClick={linkAnlegen}>QR-Code / Link erstellen</button>
              </div>
              <ul className="space-y-1">
                {links.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e6ddd2] px-3 py-2">
                    <span>{l.label || 'Link'} · {new Date(l.created_at).toLocaleDateString('de-DE')} · {l.status === 'aktiv' ? 'aktiv' : 'widerrufen'}</span>
                    {l.status === 'aktiv' && <span className="flex gap-2">
                      <button className={knopf} onClick={() => zeigeQr(l)}>QR-Code anzeigen</button>
                      <button className={knopf} onClick={async () => { const u = mappeUrl(window.location.origin, l.token); try { await navigator.clipboard.writeText(u); alert('Link kopiert:\n' + u) } catch { prompt('Link bitte kopieren:', u) } }}>Link kopieren</button>
                      <button className={`${knopf} text-red-700`} disabled={busy} onClick={() => widerrufen(l.id)}>Widerrufen</button>
                    </span>}
                  </li>
                ))}
                {aktiveLinks.length === 0 && <li className="text-black/70">Noch kein aktiver Link.</li>}
              </ul>
              {qr && (
                <div className="rounded-lg border border-[#e6ddd2] p-4 inline-block bg-white">
                  <img src={qr.dataUrl} alt="QR-Code Baustellenunterlagen" width={240} height={240} />
                  <p className="text-sm mt-2 break-all max-w-[240px]">{qr.url}</p>
                  <button className={`${knopf} mt-2`} onClick={aushangPdf}>Aushang als PDF (A4)</button>
                </div>
              )}
              <p className="text-sm text-black/70">Der Link läuft nicht ab, damit ein gedruckter Code hält. Wer den Code scannt, sieht nur die freigegebenen Unterlagen dieser Baustelle. Bei Verlust oder Missbrauch den Link widerrufen und einen neuen erstellen.</p>
            </section>
          )}

          {/* Neuer Reiter, immer erreichbar */}
          <div className="rounded-xl border border-dashed border-[#d8cfc4] p-3">
            {reiterFehlt && <p className="mb-2 rounded border border-amber-400 bg-amber-50 px-3 py-2 text-sm">Für eigene Reiter bitte die SQL „phase-mappe-reiter.sql“ einmalig im Supabase SQL-Editor ausführen. Die festen Reiter funktionieren schon jetzt.</p>}
            <div className="flex flex-wrap items-center gap-2">
              <input className={feld} list="mappe-reiter-vorschlaege" placeholder="Neuer Reiter, z. B. Bauherr oder Fotos" value={neuerReiter} onChange={(e) => setNeuerReiter(e.target.value)} maxLength={60} onKeyDown={(e) => { if (e.key === 'Enter') void reiterAnlegen() }} />
              <datalist id="mappe-reiter-vorschlaege">{KATEGORIEN.map((k) => <option key={k} value={k} />)}</datalist>
              <button className={knopf} disabled={busy || !neuerReiter.trim() || reiterFehlt} onClick={() => void reiterAnlegen()}>+ Reiter anlegen</button>
            </div>
          </div>
        </div>
      </div>

      {/* Seitenfeld am rechten Rand: ganzes Dokument ansehen */}
      {dokOffen && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Dokument ansehen" data-testid="mappe-seitenfeld">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOffen(null)} />
          <aside className="absolute right-0 top-0 flex h-full w-full max-w-[720px] flex-col bg-white shadow-2xl" style={{ borderLeft: `4px solid ${farbe(dokOffen.kategorie || SONSTIGES)}` }}>
            <header className="flex items-start justify-between gap-3 border-b border-[#e6ddd2] bg-[#fdfaf6] px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-bold">{dokOffen.bezeichnung || dokOffen.name}</p>
                <p className="text-xs text-black/60">{dokOffen.datum ? new Date(dokOffen.datum).toLocaleDateString('de-DE') : ''}</p>
              </div>
              <button type="button" className={knopf} onClick={() => setOffen(null)} aria-label="Schließen">✕ Schließen</button>
            </header>
            <div className="flex flex-wrap items-center gap-3 border-b border-[#e6ddd2] px-4 py-2 text-sm">
              <label className="flex items-center gap-1">Reiter
                <select className={feld} value={dokOffen.kategorie || SONSTIGES} disabled={busy} onChange={(e) => lauf(() => patch({ media_id: dokOffen.id, kategorie: e.target.value === SONSTIGES ? null : e.target.value }))}>
                  {reiterNamen.map((n) => <option key={n}>{n}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={dokOffen.inMappe} disabled={busy} onChange={(e) => lauf(() => patch({ media_id: dokOffen.id, mappe: e.target.checked }))} /> im QR-Code sichtbar</label>
              <a className={`${knopf} ml-auto`} href={dokOffen.url} target="_blank" rel="noreferrer">In neuem Tab</a>
              <a className={knopf} href={dokOffen.url} download={dokOffen.name}>Herunterladen</a>
            </div>
            <div className="min-h-0 flex-1 bg-[#f1ece6]">
              {istPdf(dokOffen) && <iframe title="Dokument" src={dokOffen.url} className="h-full w-full border-0 bg-white" />}
              {istBild(dokOffen) && <div className="flex h-full items-start justify-center overflow-auto p-3"><img src={dokOffen.url} alt={dokOffen.bezeichnung || dokOffen.name} className="max-w-full" /></div>}
              {!istPdf(dokOffen) && !istBild(dokOffen) && <p className="p-6 text-black/70">Für diesen Dateityp gibt es keine Vorschau. Bitte „Herunterladen“ nutzen.</p>}
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}
