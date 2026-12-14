'use client'

import { Suspense, useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import DateiFeld from '@/components/portal/DateiFeld'
import { LAENDER_VORSCHLAG } from '@/lib/land'
import { MAX_DATEIEN, MAX_DATEI_BYTES, MAX_NACHTRAG, nachreichParameter, pruefeDateiAngaben } from '@/lib/anfragen'

// ============================================================
// SCAFFOLD OS – Kundenportal: Anfrage per Zugangslink (ohne Konto, ohne Login)
// Ablauf: Formular → „start“ (Anfrage als Entwurf + Upload-Adressen) → Dateien direkt in den privaten Speicher → „abschliessen“.
// ============================================================

interface Info { nachreichen?: { nummer: string | null; offen: boolean } | null; firma: { name: string | null; telefon: string | null; email: string | null } | null; kunde: { name: string | null; ansprechpartner: string | null; email: string | null; telefon: string | null } | null }
const eingabe = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[15px] text-slate-900 outline-none focus:border-amber-500'

function PortalInhalt() {
  const { token } = useParams<{ token: string }>()
  const np = nachreichParameter(useSearchParams().get('nachreichen'))
  const [info, setInfo] = useState<Info | null>(null)
  const [ladefehler, setLadefehler] = useState<string | null>(null)
  const [f, setF] = useState({ name: '', firma: '', email: '', telefon: '', baustelle_name: '', baustelle_adresse: '', land: '', wunschtermin: '', beschreibung: '', website: '' })
  const [dateien, setDateien] = useState<File[]>([])
  const [sendet, setSendet] = useState(false)
  const [schritt, setSchritt] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  const [fertig, setFertig] = useState<string | null>(null)
  // Nach dem Absenden: Link zum späteren Ergänzen; im Nachreich-Modus: Hinweistext und Erfolg
  const [nachreichLink, setNachreichLink] = useState<string | null>(null)
  const [zusatz, setZusatz] = useState('')
  const [ergaenzt, setErgaenzt] = useState(false)
  const [kopiert, setKopiert] = useState(false)

  useEffect(() => {
    fetch(`/api/public/anfrage?token=${encodeURIComponent(token)}${np ? `&nachreichen=${np.id}.${np.code}` : ''}`).then((r) => r.json()).then((j) => {
      if (!j.success) { setLadefehler(j.error || 'Der Link konnte nicht geladen werden.'); return }
      setInfo(j)
      if (j.kunde) setF((x) => ({ ...x, firma: j.kunde.name || '', name: j.kunde.ansprechpartner || '', email: j.kunde.email || '', telefon: j.kunde.telefon || '' }))
    }).catch(() => setLadefehler('Der Link konnte nicht geladen werden. Bitte später erneut versuchen.'))
  }, [token]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))

  function dateienWaehlen(liste: FileList | File[] | null) {
    if (!liste) return
    const neu = [...dateien, ...Array.from(liste)]
    const p = pruefeDateiAngaben(neu.map((d) => ({ name: d.name, type: d.type, size: d.size })))
    if (!p.ok) { setFehler(p.fehler); return }
    setFehler(null); setDateien(neu)
  }

  async function absenden(e: React.FormEvent) {
    e.preventDefault()
    if (sendet) return // Doppelklick
    setFehler(null); setSendet(true)
    try {
      setSchritt('Anfrage wird gespeichert …')
      const r1 = await fetch('/api/public/anfrage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'start', token, ...f, dateien: dateien.map((d) => ({ name: d.name, type: d.type, size: d.size })) }) })
      const j1 = await r1.json()
      if (!j1.success) throw new Error(j1.error || 'Die Anfrage konnte nicht gespeichert werden.')
      if (!j1.anfrage_id) { setFertig('(Eingang)'); return } // Bot-Feld: still beenden
      for (const u of j1.uploads as { index: number; url: string }[]) {
        const datei = dateien[u.index]
        setSchritt(`Datei ${u.index + 1} von ${dateien.length} wird hochgeladen …`)
        const fd = new FormData(); fd.append('cacheControl', '3600'); fd.append('', datei)
        const up = await fetch(u.url, { method: 'PUT', body: fd, headers: { 'x-upsert': 'false' } })
        if (!up.ok) throw new Error(`„${datei.name}“ konnte nicht hochgeladen werden. Bitte erneut versuchen.`)
      }
      setSchritt('Anfrage wird abgeschlossen …')
      const r2 = await fetch('/api/public/anfrage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'abschliessen', token, anfrage_id: j1.anfrage_id }) })
      const j2 = await r2.json()
      if (!j2.success) throw new Error(j2.error || 'Die Anfrage konnte nicht abgeschlossen werden.')
      setFertig(j2.nummer || '')
      if (j2.code && j1.anfrage_id) setNachreichLink(`${window.location.origin}/portal/${token}?nachreichen=${j1.anfrage_id}.${j2.code}`)
    } catch (err: any) { setFehler(err?.message || 'Fehler beim Senden.') } finally { setSendet(false); setSchritt('') }
  }

  async function nachreichen(e: React.FormEvent) {
    e.preventDefault()
    if (sendet || !np) return
    setFehler(null); setSendet(true)
    try {
      const p = pruefeDateiAngaben(dateien.map((d) => ({ name: d.name, type: d.type, size: d.size })))
      if (!p.ok) throw new Error(p.fehler)
      if (dateien.length === 0 && !zusatz.trim()) throw new Error('Bitte eine Datei auswählen oder einen Hinweis eintragen.')
      setSchritt('Wird vorbereitet …')
      const r1 = await fetch('/api/public/anfrage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'nachreichen_start', token, anfrage_id: np.id, code: np.code, dateien: dateien.map((d) => ({ name: d.name, type: d.type, size: d.size })) }) })
      const j1 = await r1.json()
      if (!j1.success) throw new Error(j1.error || 'Das Nachreichen ist fehlgeschlagen.')
      for (const u of j1.uploads as { index: number; url: string }[]) {
        const datei = dateien[u.index]
        setSchritt(`Datei ${u.index + 1} von ${dateien.length} wird hochgeladen …`)
        const fd = new FormData(); fd.append('cacheControl', '3600'); fd.append('', datei)
        const up = await fetch(u.url, { method: 'PUT', body: fd, headers: { 'x-upsert': 'false' } })
        if (!up.ok) throw new Error(`„${datei.name}“ konnte nicht hochgeladen werden. Bitte erneut versuchen.`)
      }
      setSchritt('Wird abgeschlossen …')
      const r2 = await fetch('/api/public/anfrage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'nachreichen_abschliessen', token, anfrage_id: np.id, code: np.code, zusatz }) })
      const j2 = await r2.json()
      if (!j2.success) throw new Error(j2.error || 'Das Nachreichen ist fehlgeschlagen.')
      setErgaenzt(true)
    } catch (err) { setFehler(err instanceof Error ? err.message : 'Fehler beim Senden.') } finally { setSendet(false); setSchritt('') }
  }
  async function linkKopieren() {
    if (!nachreichLink) return
    try { await navigator.clipboard.writeText(nachreichLink); setKopiert(true) } catch { setKopiert(false) }
  }

  const nachreichModus = !!np
  const firmenname = info?.firma?.name || 'Ihr Gerüstbauer'
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-2xl font-semibold">Anfrage an {firmenname}</h1>
        {ladefehler && <p className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 text-red-800">{ladefehler}</p>}
        {!ladefehler && !info && <p className="mt-6 text-slate-500">Wird geladen …</p>}
        {!nachreichModus && fertig !== null && (
          <div className="mt-6 rounded-lg border border-emerald-300 bg-emerald-50 p-5 text-emerald-900">
            <p className="text-lg font-semibold">Vielen Dank – Ihre Anfrage ist eingegangen.</p>
            {fertig && fertig !== '(Eingang)' && <p className="mt-1">Ihre Referenz: <strong>{fertig}</strong></p>}
            <p className="mt-2 text-sm">Wir melden uns bei Ihnen{info?.firma?.telefon ? ` oder erreichen Sie telefonisch unter ${info.firma.telefon}` : ''}.</p>
            {nachreichLink && (
              <div className="mt-4 rounded-lg border border-emerald-300 bg-white p-4 text-sm text-slate-800" data-testid="portal-nachreichen-hinweis">
                <p className="font-semibold">Etwas vergessen?</p>
                <p className="mt-1">Mit diesem persönlichen Link können Sie jederzeit weitere Dateien oder Hinweise zu dieser Anfrage nachreichen, solange wir sie noch nicht bearbeitet haben. Bitte speichern Sie sich den Link.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={nachreichLink} className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-900" data-testid="portal-nachreichen-jetzt">Jetzt nachreichen</a>
                  <button type="button" onClick={linkKopieren} className="rounded-lg border border-slate-300 px-4 py-2">{kopiert ? 'Link kopiert' : 'Link kopieren'}</button>
                </div>
              </div>
            )}
          </div>
        )}
        {info && !nachreichModus && fertig === null && (
          <form onSubmit={absenden} className="mt-6 space-y-4">
            <p className="text-slate-600">Beschreiben Sie Ihr Gerüstbau-Vorhaben und laden Sie gern Pläne, Fotos oder Leistungsverzeichnisse hoch. Ein Konto ist nicht nötig.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm">Ihr Name *<input className={eingabe} value={f.name} onChange={set('name')} required maxLength={120} autoComplete="name" /></label>
              <label className="text-sm">Firma<input className={eingabe} value={f.firma} onChange={set('firma')} maxLength={150} autoComplete="organization" /></label>
              <label className="text-sm">E-Mail<input type="email" className={eingabe} value={f.email} onChange={set('email')} maxLength={150} autoComplete="email" /></label>
              <label className="text-sm">Telefon<input type="tel" className={eingabe} value={f.telefon} onChange={set('telefon')} maxLength={50} autoComplete="tel" /></label>
            </div>
            <p className="-mt-2 text-xs text-slate-500">Bitte E-Mail oder Telefon angeben.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm">Baustelle / Objekt<input className={eingabe} value={f.baustelle_name} onChange={set('baustelle_name')} maxLength={150} placeholder="z. B. Wohnhaus Musterstraße" /></label>
              <label className="text-sm">Wunschtermin<input className={eingabe} value={f.wunschtermin} onChange={set('wunschtermin')} maxLength={100} placeholder="z. B. ab KW 14" /></label>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="text-sm sm:col-span-2">Adresse der Baustelle<input className={eingabe} value={f.baustelle_adresse} onChange={set('baustelle_adresse')} maxLength={250} placeholder="Straße, PLZ Ort" /></label>
              <label className="text-sm">Land<input className={eingabe} list="portal-laender" value={f.land} onChange={set('land')} maxLength={60} placeholder="Deutschland" /><datalist id="portal-laender">{LAENDER_VORSCHLAG.map((l) => <option key={l} value={l} />)}</datalist></label>
            </div>
            <label className="block text-sm">Beschreibung / Anmerkungen<textarea className={eingabe} rows={5} value={f.beschreibung} onChange={set('beschreibung')} maxLength={4000} placeholder="Was soll eingerüstet werden? Besonderheiten, Fristen …" /></label>
            <DateiFeld dateien={dateien} onHinzu={dateienWaehlen} onEntfernen={(i) => setDateien(dateien.filter((_, j) => j !== i))} hinweis={`bis ${MAX_DATEIEN} Dateien, je ${MAX_DATEI_BYTES / 1024 / 1024} MB`} disabled={sendet} />
            {/* Honeypot: für Menschen unsichtbar */}
            <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px' }}><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></label></div>
            {fehler && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{fehler}</p>}
            <button type="submit" disabled={sendet} className="rounded-lg bg-amber-500 px-6 py-3 font-semibold text-slate-900 disabled:opacity-60">{sendet ? schritt || 'Wird gesendet …' : 'Anfrage absenden'}</button>
            <p className="text-xs text-slate-500">Ihre Angaben und Dateien werden vertraulich behandelt und nur zur Bearbeitung Ihrer Anfrage verwendet.</p>
          </form>
        )}
        {info && nachreichModus && (
          <div className="mt-6" data-testid="portal-nachreichen">
            {!info.nachreichen?.nummer || !info.nachreichen.offen ? (
              <p className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-800">Diese Anfrage kann nicht mehr ergänzt werden, weil sie schon bearbeitet wurde oder der Link nicht passt.{info.firma?.telefon ? ` Bitte rufen Sie uns kurz an: ${info.firma.telefon}.` : ''}</p>
            ) : ergaenzt ? (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-5 text-emerald-900"><p className="text-lg font-semibold">Vielen Dank – Ihre Ergänzung ist eingegangen.</p><p className="mt-1">Referenz: <strong>{info.nachreichen.nummer}</strong></p><p className="mt-2 text-sm">Sie können mit diesem Link jederzeit noch mehr nachreichen, solange wir die Anfrage nicht bearbeitet haben.</p></div>
            ) : (
              <form onSubmit={nachreichen} className="space-y-4">
                <p className="text-slate-600">Ergänzung zu Ihrer Anfrage <strong>{info.nachreichen.nummer}</strong>: Laden Sie weitere Dateien hoch oder schreiben Sie uns einen Hinweis. Ihre bisherigen Angaben bleiben erhalten.</p>
                <label className="block text-sm">Hinweis (optional)<textarea className={eingabe} rows={4} maxLength={MAX_NACHTRAG} value={zusatz} onChange={(e) => setZusatz(e.target.value)} placeholder="z. B. Plan im Anhang, Link zu den Unterlagen …" /></label>
                <DateiFeld dateien={dateien} onHinzu={dateienWaehlen} onEntfernen={(i) => setDateien(dateien.filter((_, j) => j !== i))} hinweis={`bis ${MAX_DATEIEN} Dateien, je ${MAX_DATEI_BYTES / 1024 / 1024} MB`} disabled={sendet} />
                {fehler && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{fehler}</p>}
                <button type="submit" disabled={sendet} className="rounded-lg bg-amber-500 px-6 py-3 font-semibold text-slate-900 disabled:opacity-60" data-testid="portal-nachreichen-senden">{sendet ? schritt || 'Wird gesendet …' : 'Ergänzung absenden'}</button>
              </form>
            )}
          </div>
        )}
      </div>
    </main>
  )
}

export default function PortalSeite() {
  return <Suspense fallback={null}><PortalInhalt /></Suspense>
}
