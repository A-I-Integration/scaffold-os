'use client'

import NachweiseSendenDialog from '@/components/NachweiseSendenDialog'
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { STATUS, STATUS_LABEL, OFFEN, teileMitLinks, erkenneKunde, zusammenlegenHinweis } from '@/lib/anfragen'
import { abgabeStatus, abgabeText } from '@/lib/abgabetermine'
import NeueAnfrageDialog from '@/components/NeueAnfrageDialog'

// ============================================================
// SCAFFOLD OS – Externe Anfragen (intern, Admin + Disposition)
// Liste mit Filtern, Detail mit Dateien/Vorschau/Notiz/Verlauf, Übernahme A/B, Zurückstellen (C), Zugangslinks.
// ============================================================

interface Zeile { id: string; nummer: string | null; absender_email?: string | null; status: string; eingereicht_am: string | null; created_at: string; absender_name: string; absender_firma: string | null; baustelle_adresse: string | null; baustelle_name: string | null; abgabedatum?: string | null; abgabe_uhrzeit?: string | null; benachrichtigung_fehler: string | null; uebernommen_project_id: string | null }
interface Datei { id: string; dateiname: string; mime: string | null; groesse: number | null; url: string | null }
interface Eintrag { id: string; zeitpunkt: string; benutzer_name: string | null; aktion: string; von_status: string | null; nach_status: string | null; text: string | null }
interface Kunde { id: string; name: string; email?: string | null }

const knopf = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50'
const primaer = 'rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900 disabled:opacity-50'
const feld = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'
const dt = (s?: string | null) => (s ? new Date(s).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '–')
const farbe: Record<string, string> = { neu: 'bg-amber-100 text-amber-900', gelesen: 'bg-slate-100 text-slate-700', in_pruefung: 'bg-sky-100 text-sky-900', rueckfrage: 'bg-orange-100 text-orange-900', in_bearbeitung: 'bg-indigo-100 text-indigo-900', uebernommen: 'bg-emerald-100 text-emerald-900', abgelehnt: 'bg-red-100 text-red-800' }
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const deDatum = (iso: string) => iso.split('-').reverse().join('.')
const ABGABE_FARBE: Record<string, string> = { offen: 'bg-sky-100 text-sky-900', bald: 'bg-amber-100 text-amber-900', heute: 'bg-red-100 text-red-800', ueberschritten: 'bg-red-100 text-red-800' }
const AbgabeMarke = ({ datum, uhr, offen }: { datum?: string | null; uhr?: string | null; offen: boolean }) => {
  if (!datum) return null
  const a = abgabeStatus(datum, heuteIso())
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${offen ? ABGABE_FARBE[a.status] : 'bg-slate-100 text-slate-600'}`}>Abgabe {deDatum(datum)}{offen ? ` · ${abgabeText(a.tage, uhr)}` : ''}</span>
}
const Marke = ({ s }: { s: string }) => <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${farbe[s] || 'bg-slate-100'}`}>{STATUS_LABEL[s] || s}</span>

function ExterneAnfragenInhalt() {
  const [reiter, setReiter] = useState<'anfragen' | 'links'>('anfragen')
  const [liste, setListe] = useState<Zeile[]>([])
  const [filter, setFilter] = useState('')
  const [suche, setSuche] = useState('')
  const vorgabe = useSearchParams().get('id')
  const [offenId, setOffenId] = useState<string | null>(vorgabe)
  const [nachAbgabe, setNachAbgabe] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)
  const [warnung, setWarnung] = useState<string | null>(null)
  const [neueAnfrage, setNeueAnfrage] = useState(false)

  const laden = useCallback(async () => {
    const q = new URLSearchParams(); if (filter) q.set('status', filter); if (suche) q.set('suche', suche)
    const j = await fetch(`/api/anfragen?${q}`).then((r) => r.json()).catch(() => null)
    if (j?.success) { setListe(j.anfragen || []); setWarnung(j.warnung || null) } else setMeldung({ art: 'fehler', text: j?.error || 'Liste konnte nicht geladen werden.' })
  }, [filter, suche])
  useEffect(() => { const t = setTimeout(laden, 200); return () => clearTimeout(t) }, [laden])

  return (
    <div className="mx-auto max-w-6xl p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Anfragen</h1>
        <button onClick={() => setNeueAnfrage(true)} className={primaer} data-testid="neue-anfrage-oeffnen">+ Neue Anfrage</button>
      </div>
      {neueAnfrage && <NeueAnfrageDialog onZu={() => setNeueAnfrage(false)} />}
      <div className="mt-3 flex gap-2">
        {(['anfragen', 'links'] as const).map((r) => <button key={r} onClick={() => setReiter(r)} className={`${knopf} ${reiter === r ? 'border-amber-500 font-semibold' : ''}`}>{r === 'anfragen' ? 'Anfragen' : 'Zugangslinks'}</button>)}
      </div>
      {warnung && <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">{warnung}</p>}
      {meldung && <p role="status" className={`mt-3 rounded-lg border p-3 text-sm ${meldung.art === 'ok' ? 'border-emerald-300 bg-emerald-50' : 'border-red-300 bg-red-50'}`}>{meldung.text}</p>}
      {reiter === 'links' ? <Links onMeldung={setMeldung} /> : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <section>
            <div className="mb-2 flex gap-2">
              <input className={feld} placeholder="Suche (Nummer, Name, Adresse)" value={suche} onChange={(e) => setSuche(e.target.value)} />
              <select className={feld + ' max-w-48'} value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">Alle Status</option>{STATUS.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
            </div>
            <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={nachAbgabe} onChange={(e) => setNachAbgabe(e.target.checked)} /> nach Abgabetermin sortieren (nächster zuerst)</label>
            {liste.length === 0 && <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">Keine Anfragen gefunden.</p>}
            <ul className="space-y-2">
              {[...liste].sort((x, y) => (nachAbgabe ? (x.abgabedatum || '9999-12-31').localeCompare(y.abgabedatum || '9999-12-31') : 0)).map((z) => (
                <li key={z.id}><button onClick={() => setOffenId(z.id)} className={`w-full rounded-lg border bg-white p-3 text-left hover:border-amber-400 ${offenId === z.id ? 'border-amber-500' : 'border-slate-200'}`}>
                  <div className="flex items-center justify-between gap-2"><span className="font-medium">{z.nummer || '–'} · {z.absender_firma || z.absender_name}</span><Marke s={z.status} /></div>
                  <div className="mt-1 text-sm text-slate-600">{z.baustelle_name || z.baustelle_adresse || 'Keine Baustelle angegeben'}</div>
                  {z.abgabedatum && <div className="mt-1"><AbgabeMarke datum={z.abgabedatum} uhr={z.abgabe_uhrzeit} offen={OFFEN.includes(z.status)} /></div>}
                  <div className="mt-1 text-xs text-slate-500">{dt(z.eingereicht_am || z.created_at)}{z.benachrichtigung_fehler ? ' · ⚠ Benachrichtigung fehlgeschlagen' : ''}</div>
                </button></li>))}
            </ul>
          </section>
          <section>{offenId ? <Detail key={offenId} id={offenId} kandidaten={liste.filter((x) => x.id !== offenId && (OFFEN.includes(x.status) || x.status === 'uebernommen'))} onAenderung={laden} onGeloescht={() => { setOffenId(null); laden() }} onMeldung={setMeldung} /> : <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">Anfrage links auswählen.</p>}</section>
        </div>
      )}
    </div>
  )
}

function Detail({ id, kandidaten: alleKandidaten, onAenderung, onGeloescht, onMeldung }: { id: string; kandidaten: Zeile[]; onAenderung: () => void; onGeloescht: () => void; onMeldung: (m: { art: 'ok' | 'fehler'; text: string }) => void }) {
  const [d, setD] = useState<{ anfrage: any; dateien: Datei[]; protokoll: Eintrag[]; kunde: Kunde | null } | null>(null)
  const [notiz, setNotiz] = useState('')
  const [abgDatum, setAbgDatum] = useState('')
  const [abgUhr, setAbgUhr] = useState('')
  const [vorschau, setVorschau] = useState<Datei | null>(null)
  const [uebernahme, setUebernahme] = useState(false)
  const [nachweiseOffen, setNachweiseOffen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [mitId, setMitId] = useState('')

  const laden = useCallback(async () => {
    const j = await fetch(`/api/anfragen?id=${id}`).then((r) => r.json()).catch(() => null)
    if (j?.success) { setD(j); setNotiz(j.anfrage.interne_notiz || ''); setAbgDatum(j.anfrage.abgabedatum || ''); setAbgUhr(j.anfrage.abgabe_uhrzeit || ''); onAenderung() } else onMeldung({ art: 'fehler', text: j?.error || 'Anfrage konnte nicht geladen werden.' })
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { laden() }, [laden])

  async function patch(body: Record<string, unknown>, ok: string) {
    if (busy) return
    setBusy(true)
    const j = await fetch('/api/anfragen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...body }) }).then((r) => r.json()).catch(() => null)
    setBusy(false)
    onMeldung(j?.success ? { art: 'ok', text: ok } : { art: 'fehler', text: j?.error || 'Das hat nicht geklappt.' })
    laden()
  }

  async function loeschen() {
    if (busy || !d) return
    if (!window.confirm(`Anfrage ${d.anfrage.nummer || ''} von ${d.anfrage.absender_firma || d.anfrage.absender_name} wirklich löschen?\n\nDie Anfrage, ihre Dateien und der Verlauf werden entfernt. Das kann nicht rückgängig gemacht werden. Der Nachreich-Link des Kunden funktioniert danach nicht mehr.`)) return
    setBusy(true)
    const j = await fetch(`/api/anfragen?id=${id}`, { method: 'DELETE' }).then((r) => r.json()).catch(() => null)
    setBusy(false)
    if (j?.success) { onMeldung({ art: 'ok', text: `Anfrage ${j.nummer || ''} gelöscht.` }); onGeloescht() } else onMeldung({ art: 'fehler', text: j?.error || 'Löschen hat nicht geklappt.' })
  }
  async function zusammenlegen() {
    const q = kandidaten.find((k) => k.id === mitId)
    if (busy || !q || !d) return
    if (!window.confirm(`${q.nummer || 'Die gewählte Anfrage'} (${q.absender_firma || q.absender_name}) in ${d.anfrage.nummer || 'diese Anfrage'} aufnehmen?\n\nDateien, Text und Verlauf von ${q.nummer || 'der gewählten Anfrage'} wandern hierher. ${q.nummer || 'Sie'} wird danach gelöscht.${q.status === 'uebernommen' ? `\n\nDie Baustelle von ${q.nummer || 'dieser Anfrage'} bleibt bestehen. Lösche sie bei Bedarf unter „Kunden & Adressen“.` : ''}`)) return
    setMitId('')
    await patch({ aktion: 'zusammenlegen', quelle_id: q.id }, `${q.nummer || 'Die Anfrage'} wurde zusammengelegt.`)
  }

  if (!d) return <p className="text-sm text-slate-500">Wird geladen …</p>
  const a = d.anfrage
  const offen = OFFEN.includes(a.status)
  // Offene Anfragen kann man immer aufnehmen; eine schon übernommene nur in eine ebenfalls übernommene Anfrage
  const kandidaten = alleKandidaten.filter((k) => k.status !== 'uebernommen' || a.status === 'uebernommen')
  const hinweis = zusammenlegenHinweis(a.status, kandidaten.length)
  const bilder = d.dateien.filter((x) => /^image\//.test(x.mime || '') || /\.(png|jpe?g|webp)$/i.test(x.dateiname))
  const istPdf = (x: Datei) => /\.pdf$/i.test(x.dateiname)

  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{a.nummer} <Marke s={a.status} /></h2><span className="text-xs text-slate-500">eingegangen {dt(a.eingereicht_am)}</span></div>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        <dt className="text-slate-500">Name</dt><dd>{a.absender_name}</dd>
        <dt className="text-slate-500">Firma</dt><dd>{a.absender_firma || '–'}</dd>
        <dt className="text-slate-500">E-Mail</dt><dd>{a.absender_email ? <a className="text-sky-700 underline" href={`mailto:${a.absender_email}`}>{a.absender_email}</a> : '–'}</dd>
        <dt className="text-slate-500">Telefon</dt><dd>{a.absender_telefon || '–'}</dd>
        <dt className="text-slate-500">Baustelle</dt><dd>{a.baustelle_name || '–'}</dd>
        <dt className="text-slate-500">Adresse</dt><dd>{a.baustelle_adresse || '–'}{a.land ? `, ${a.land}` : ''}</dd>
        <dt className="text-slate-500">Wunschtermin</dt><dd>{a.wunschtermin || '–'}</dd>
        {d.kunde && <><dt className="text-slate-500">Kunde (Link)</dt><dd>{d.kunde.name}</dd></>}
      </dl>
      {a.beschreibung && <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm" data-testid="anfrage-beschreibung">{teileMitLinks(a.beschreibung).map((t, i) => ('url' in t ? <a key={i} href={t.url} target="_blank" rel="noopener noreferrer" className="break-all text-sky-700 underline">{t.url}</a> : <span key={i}>{t.text}</span>))}</p>}

      <div><Link className={knopf} href={`/aufgaben?bezug_art=anfrage&bezug_id=${a.id}&bezug_label=${encodeURIComponent([a.nummer, a.absender_firma || a.absender_name].filter(Boolean).join(' · ').slice(0, 120))}`} data-testid="aufgabe-zur-anfrage">+ Aufgabe zu dieser Anfrage</Link></div>

      <div><button className={knopf} onClick={() => setNachweiseOffen(true)} data-testid="nachweise-oeffnen">Nachweise senden</button></div>
      {nachweiseOffen && <NachweiseSendenDialog anfrage={a} onClose={() => setNachweiseOffen(false)} onGesendet={(t) => { onMeldung({ art: 'ok', text: t }); laden() }} />}

      <div className="rounded-lg border border-slate-200 p-3" data-testid="abgabe-feld">
        <h3 className="mb-1 text-sm font-semibold">Abgabetermin (Submission) <AbgabeMarke datum={a.abgabedatum} uhr={a.abgabe_uhrzeit} offen={offen} /></h3>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-500">Datum<input type="date" className={feld} value={abgDatum} onChange={(e) => setAbgDatum(e.target.value)} data-testid="abgabe-datum" /></label>
          <label className="text-xs text-slate-500">Uhrzeit (optional)<input type="time" className={feld} value={abgUhr} onChange={(e) => setAbgUhr(e.target.value)} /></label>
          <button className={knopf} disabled={busy || (abgDatum === (a.abgabedatum || '') && abgUhr === (a.abgabe_uhrzeit || ''))} onClick={() => patch({ aktion: 'abgabe', abgabedatum: abgDatum, abgabe_uhrzeit: abgUhr }, abgDatum ? 'Abgabetermin gespeichert.' : 'Abgabetermin entfernt.')}>Speichern</button>
        </div>
        <p className="mt-1 text-xs text-slate-500">Solange die Anfrage offen ist, kommt eine Erinnerung per E-Mail 14, 7 und 3 Tage vorher sowie am Abgabetag; sie steht auch im Dashboard.</p>
      </div>

      <div>
        <h3 className="mb-1 text-sm font-semibold">Dateien ({d.dateien.length})</h3>
        {d.dateien.length === 0 && <p className="text-sm text-slate-500">Keine Dateien.</p>}
        {bilder.length > 0 && <div className="mb-2 grid grid-cols-3 gap-2 sm:grid-cols-4">{bilder.map((b) => b.url && <button key={b.id} onClick={() => setVorschau(b)} className="aspect-square overflow-hidden rounded border border-slate-200"><img src={b.url} alt={b.dateiname} className="h-full w-full object-cover" /></button>)}</div>}
        <ul className="space-y-1 text-sm">{d.dateien.map((x) => (
          <li key={x.id} className="flex items-center justify-between rounded border border-slate-200 px-3 py-1.5"><span className="truncate">{x.dateiname}</span>
            <span className="ml-2 flex shrink-0 gap-2">{(istPdf(x) || bilder.includes(x)) && x.url && <button className="text-sky-700 underline" onClick={() => setVorschau(x)}>Vorschau</button>}{x.url && <a className="text-sky-700 underline" href={x.url} download={x.dateiname}>Download</a>}</span></li>))}</ul>
        {vorschau?.url && (
          <div className="mt-2 rounded border border-slate-300 p-2"><div className="mb-1 flex justify-between text-sm"><span>{vorschau.dateiname}</span><button onClick={() => setVorschau(null)} className="text-slate-600">Schließen</button></div>
            {istPdf(vorschau) ? <iframe src={vorschau.url} title={vorschau.dateiname} className="h-[480px] w-full" /> : <img src={vorschau.url} alt={vorschau.dateiname} className="max-h-[480px] w-full object-contain" />}</div>
        )}
      </div>

      {a.benachrichtigung_fehler && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">Die Benachrichtigung per E-Mail ist fehlgeschlagen ({a.benachrichtigung_fehler}). Die Anfrage ist gespeichert.
          <button className={knopf + ' ml-2'} disabled={busy} onClick={() => patch({ aktion: 'benachrichtigung' }, 'Benachrichtigung erneut gesendet.')}>Erneut senden</button></div>
      )}

      {a.status === 'uebernommen' ? (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm">Übernommen am {dt(a.uebernommen_am)} ({a.uebernommen_art === 'neu_kunde' ? 'neuer Kunde + Baustelle' : 'bestehender Kunde + neue Baustelle'}).{' '}
          <Link className="underline" href="/kunden">Zu den Kunden</Link></p>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {offen && <button className={primaer} disabled={busy} onClick={() => setUebernahme(true)}>Übernehmen …</button>}
            {offen && a.status !== 'in_pruefung' && <button className={knopf} disabled={busy} onClick={() => patch({ aktion: 'status', status: 'in_pruefung', text: 'Zurückgestellt' }, 'Zurückgestellt (In Prüfung).')}>Zurückstellen</button>}
            {offen && a.status !== 'rueckfrage' && <button className={knopf} disabled={busy} onClick={() => patch({ aktion: 'status', status: 'rueckfrage' }, 'Status: Rückfrage erforderlich.')}>Rückfrage erforderlich</button>}
            {offen && a.status !== 'in_bearbeitung' && <button className={knopf} disabled={busy} onClick={() => patch({ aktion: 'status', status: 'in_bearbeitung' }, 'Status: In Bearbeitung.')}>In Bearbeitung</button>}
            {offen && <button className={knopf + ' text-red-700'} disabled={busy} onClick={() => { const t = window.prompt('Grund der Ablehnung (optional):'); if (t !== null) patch({ aktion: 'status', status: 'abgelehnt', text: t }, 'Anfrage abgelehnt.') }}>Ablehnen</button>}
            {a.status === 'abgelehnt' && <button className={knopf} disabled={busy} onClick={() => patch({ aktion: 'status', status: 'in_pruefung', text: 'Wieder geöffnet' }, 'Wieder „In Prüfung“.')}>Wieder öffnen</button>}
          </div>
        </div>
      )}

        <div className="space-y-2 rounded-lg border border-slate-200 p-3" data-testid="anfrage-aufraeumen">
          <h3 className="text-sm font-semibold">Aufräumen</h3>
          {(offen || a.status === 'uebernommen') && kandidaten.length > 0 && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs text-slate-500">Eine andere Anfrage hier aufnehmen (doppelt eingegangen?)
                <select className={feld} value={mitId} onChange={(e) => setMitId(e.target.value)} data-testid="zusammenlegen-auswahl">
                  <option value="">Anfrage wählen …</option>
                  {[...kandidaten].sort((x, y) => Number((y.absender_email || '') === (a.absender_email || '') && !!a.absender_email) - Number((x.absender_email || '') === (a.absender_email || '') && !!a.absender_email)).map((k) => <option key={k.id} value={k.id}>{k.nummer} · {k.absender_firma || k.absender_name}{k.baustelle_name ? ` · ${k.baustelle_name}` : ''}{k.status === 'uebernommen' ? ' · übernommen' : ''}</option>)}
                </select></label>
              <button className={knopf} disabled={busy || !mitId} onClick={zusammenlegen} data-testid="zusammenlegen-los">Zusammenlegen</button>
            </div>
          )}
          {hinweis && <p className="text-xs text-slate-600" data-testid="zusammenlegen-hinweis">{hinweis}</p>}
          {a.status === 'uebernommen' && kandidaten.length > 0 && <p className="text-xs text-slate-600">Diese Anfrage ist schon übernommen. Dateien der aufgenommenen Anfrage kommen zusätzlich in die Baustellen-Dokumente.</p>}
          {a.status !== 'uebernommen' && <div><button className={knopf + ' text-red-700'} disabled={busy} onClick={loeschen} data-testid="anfrage-loeschen">Anfrage löschen</button></div>}
        </div>

      <div>
        <h3 className="mb-1 text-sm font-semibold">Interne Notiz (für den Kunden nicht sichtbar)</h3>
        <textarea className={feld} rows={3} value={notiz} onChange={(e) => setNotiz(e.target.value)} maxLength={4000} />
        <button className={knopf + ' mt-1'} disabled={busy || notiz === (a.interne_notiz || '')} onClick={() => patch({ aktion: 'notiz', notiz }, 'Notiz gespeichert.')}>Notiz speichern</button>
      </div>

      <div>
        <h3 className="mb-1 text-sm font-semibold">Verlauf</h3>
        <ul className="space-y-1 text-sm">{d.protokoll.map((p) => (
          <li key={p.id} className="rounded bg-slate-50 px-3 py-1.5"><span className="text-slate-500">{dt(p.zeitpunkt)} · {p.benutzer_name || 'Kunde/System'}</span><br />
            {p.von_status && p.nach_status ? `${STATUS_LABEL[p.von_status] || p.von_status} → ${STATUS_LABEL[p.nach_status] || p.nach_status}` : p.nach_status ? STATUS_LABEL[p.nach_status] : p.aktion}{p.text ? ` – ${p.text}` : ''}</li>))}</ul>
      </div>
      {uebernahme && <UebernahmeDialog anfrage={a} onZu={() => setUebernahme(false)} onFertig={(t) => { setUebernahme(false); onMeldung({ art: 'ok', text: t }); laden() }} onFehler={(t) => onMeldung({ art: 'fehler', text: t })} />}
    </div>
  )
}

function UebernahmeDialog({ anfrage: a, onZu, onFertig, onFehler }: { anfrage: any; onZu: () => void; onFertig: (t: string) => void; onFehler: (t: string) => void }) {
  // Kunde wird automatisch erkannt (E-Mail, Name); eine eigene Wahl der Person hat immer Vorrang
  const [artWahl, setArtWahl] = useState<'neu_kunde' | 'bestehender_kunde' | null>(a.customer_id ? 'bestehender_kunde' : null)
  const [kunden, setKunden] = useState<Kunde[]>([])
  const [kundeWahl, setKundeWahl] = useState<string>(a.customer_id || '')
  const erkannt = useMemo(() => (a.customer_id ? null : erkenneKunde(a, kunden)), [a, kunden])
  const art = artWahl ?? (erkannt?.eindeutig ? 'bestehender_kunde' : 'neu_kunde')
  const kundeId = kundeWahl || (art === 'bestehender_kunde' && erkannt?.eindeutig ? erkannt.eindeutig.id : '')
  const [kSuche, setKSuche] = useState('')
  const [k, setK] = useState({ name: a.absender_firma || a.absender_name || '', email: a.absender_email || '', phone: a.absender_telefon || '', contact_person: a.absender_firma ? a.absender_name : '', street: '', zip: '', city: '' })
  const [bs, setBs] = useState({ name: a.baustelle_name || '', adresse: a.baustelle_adresse || '', land: a.land || '' })
  const [busy, setBusy] = useState(false)
  const [aehnlich, setAehnlich] = useState<Kunde[] | null>(null)

  useEffect(() => { fetch('/api/kunden').then((r) => r.json()).then((j) => setKunden((j.kunden || j.customers || []).map((x: any) => ({ id: x.id, name: x.name, email: x.email })))).catch(() => {}) }, [])
  // Der gewählte (erkannte) Kunde steht immer in der Liste, auch wenn er nach der Auswahl der ersten 50 nicht dabei wäre
  const gefiltert = useMemo(() => {
    const liste = kunden.filter((x) => x.name?.toLowerCase().includes(kSuche.toLowerCase())).slice(0, 50)
    const gewaehlt = kunden.find((x) => x.id === kundeId)
    return gewaehlt && !liste.some((x) => x.id === gewaehlt.id) ? [gewaehlt, ...liste] : liste
  }, [kunden, kSuche, kundeId])

  async function senden(trotzdemNeu = false) {
    if (busy) return // Doppelklick
    setBusy(true)
    const j = await fetch('/api/anfragen/uebernahme', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a.id, art, customer_id: kundeId, kunde: { ...k, land: bs.land }, baustelle: bs, trotzdem_neu: trotzdemNeu }) }).then((r) => r.json()).catch(() => null)
    setBusy(false)
    if (j?.success) return onFertig(j.neuerKunde ? 'Übernommen: neuer Kunde und neue Baustelle angelegt.' : 'Übernommen: neue Baustelle für den bestehenden Kunden angelegt.')
    if (j?.aehnlich) { setAehnlich(j.aehnlich); return }
    onFehler(j?.error || 'Übernahme fehlgeschlagen.')
    if (j?.projectId) onZu()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Anfrage übernehmen">
      <div className="max-h-[90vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-xl bg-white p-5">
        <h3 className="text-lg font-semibold">Anfrage {a.nummer} übernehmen</h3>
        <div className="flex gap-2">
          <button className={`${knopf} ${art === 'neu_kunde' ? 'border-amber-500 font-semibold' : ''}`} onClick={() => { setArtWahl('neu_kunde'); setAehnlich(null) }}>A · Neuer Kunde + Baustelle</button>
          <button className={`${knopf} ${art === 'bestehender_kunde' ? 'border-amber-500 font-semibold' : ''}`} onClick={() => setArtWahl('bestehender_kunde')}>B · Bestehender Kunde + neue Baustelle</button>
        </div>
        {art === 'neu_kunde' ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm sm:col-span-2">Kundenname *<input className={feld} value={k.name} onChange={(e) => setK({ ...k, name: e.target.value })} /></label>
            <label className="text-sm">Ansprechpartner<input className={feld} value={k.contact_person} onChange={(e) => setK({ ...k, contact_person: e.target.value })} /></label>
            <label className="text-sm">E-Mail<input className={feld} value={k.email} onChange={(e) => setK({ ...k, email: e.target.value })} /></label>
            <label className="text-sm">Telefon<input className={feld} value={k.phone} onChange={(e) => setK({ ...k, phone: e.target.value })} /></label>
            <label className="text-sm">Straße<input className={feld} value={k.street} onChange={(e) => setK({ ...k, street: e.target.value })} /></label>
            <label className="text-sm">PLZ<input className={feld} value={k.zip} onChange={(e) => setK({ ...k, zip: e.target.value })} /></label>
            <label className="text-sm">Ort<input className={feld} value={k.city} onChange={(e) => setK({ ...k, city: e.target.value })} /></label>
          </div>
        ) : (
          <div>
            <input className={feld} placeholder="Kunde suchen …" value={kSuche} onChange={(e) => setKSuche(e.target.value)} />
            <select className={feld + ' mt-1'} size={6} value={kundeId} onChange={(e) => setKundeWahl(e.target.value)}>{gefiltert.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            {erkannt?.eindeutig && kundeId === erkannt.eindeutig.id && <p className="mt-1 text-sm text-emerald-800" data-testid="kunde-erkannt">Kunde erkannt ({erkannt.eindeutig.grund}): {erkannt.eindeutig.name}. Bitte kurz prüfen.</p>}
            {erkannt && !erkannt.eindeutig && erkannt.kandidaten.length > 0 && !kundeId && (
              <div className="mt-1 text-sm text-slate-700" data-testid="kunde-kandidaten">Mögliche Kunden: {erkannt.kandidaten.map((x) => <button key={x.id} type="button" className="mr-1 rounded-full border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50" onClick={() => setKundeWahl(x.id)}>{x.name}</button>)}</div>
            )}
            <p className="mt-1 text-xs text-slate-500">Es wird kein neuer Kunde angelegt.</p>
          </div>
        )}
        <fieldset className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-2"><legend className="px-1 text-sm font-semibold">Neue Baustelle</legend>
          <label className="text-sm">Name<input className={feld} value={bs.name} onChange={(e) => setBs({ ...bs, name: e.target.value })} /></label>
          <label className="text-sm">Land<input className={feld} value={bs.land} onChange={(e) => setBs({ ...bs, land: e.target.value })} placeholder="Deutschland" /></label>
          <label className="text-sm sm:col-span-2">Adresse<input className={feld} value={bs.adresse} onChange={(e) => setBs({ ...bs, adresse: e.target.value })} /></label>
        </fieldset>
        {aehnlich && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">Ähnlicher Kunde vorhanden: {aehnlich.map((x) => x.name).join(', ')}.
          <div className="mt-2 flex gap-2"><button className={knopf} onClick={() => { setArtWahl('bestehender_kunde'); setKundeWahl(aehnlich[0].id); setAehnlich(null) }}>Diesen verwenden (B)</button><button className={knopf} disabled={busy} onClick={() => senden(true)}>Trotzdem neu anlegen</button></div></div>}
        <div className="flex justify-end gap-2"><button className={knopf} onClick={onZu}>Abbrechen</button><button className={primaer} disabled={busy || (art === 'bestehender_kunde' && !kundeId)} onClick={() => senden(false)}>{busy ? 'Wird übernommen …' : 'Übernehmen'}</button></div>
      </div>
    </div>
  )
}

function Links({ onMeldung }: { onMeldung: (m: { art: 'ok' | 'fehler'; text: string }) => void }) {
  const [zugaenge, setZugaenge] = useState<any[]>([])
  const [kunden, setKunden] = useState<Kunde[]>([])
  const [kundeId, setKundeId] = useState('')
  const [bez, setBez] = useState('')
  const [ap, setAp] = useState({ name: '', email: '', telefon: '' })
  const [kontakte, setKontakte] = useState<{ id: string; name: string; bezeichnung: string | null; email: string | null; phone: string | null; mobil?: string | null }[]>([])
  const [busy, setBusy] = useState(false)
  const laden = useCallback(async () => { const j = await fetch('/api/anfragen?zugaenge=1').then((r) => r.json()).catch(() => null); if (j?.success) setZugaenge(j.zugaenge || []) }, [])
  useEffect(() => { laden(); fetch('/api/kunden').then((r) => r.json()).then((j) => setKunden((j.kunden || j.customers || []).map((x: any) => ({ id: x.id, name: x.name })))).catch(() => {}) }, [laden])
  // Kontakte des gewählten Kunden für die Auswahl „Ansprechpartner“ (Dropdown statt Abtippen)
  useEffect(() => {
    if (!kundeId) return
    let aktiv = true
    fetch(`/api/kunden-kontakte?customer_id=${kundeId}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktiv) setKontakte(j?.success ? (j.contacts || []) : []) }).catch(() => { if (aktiv) setKontakte([]) })
    return () => { aktiv = false }
  }, [kundeId])
  const kontakteDesKunden = kundeId ? kontakte : []
  const kontaktWaehlen = (id: string) => {
    const k = kontakteDesKunden.find((x) => x.id === id)
    setAp(k ? { name: k.name || '', email: k.email || '', telefon: k.phone || k.mobil || '' } : { name: '', email: '', telefon: '' })
  }
  const url = (t: string) => `${window.location.origin}/portal/${t}`
  async function neu() {
    if (busy) return; setBusy(true)
    const j = await fetch('/api/anfragen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'zugang', customer_id: kundeId || null, bezeichnung: bez, ansprechpartner: ap.name, ansprechpartner_email: ap.email, ansprechpartner_telefon: ap.telefon }) }).then((r) => r.json()).catch(() => null)
    setBusy(false); onMeldung(j?.success ? { art: 'ok', text: 'Zugangslink angelegt.' } : { art: 'fehler', text: j?.error || 'Link konnte nicht angelegt werden.' }); if (j?.success) { setBez(''); setAp({ name: '', email: '', telefon: '' }); laden() }
  }
  async function widerrufen(id: string) {
    if (!window.confirm('Link widerrufen? Er funktioniert danach nicht mehr.')) return
    await fetch('/api/anfragen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'zugang_widerrufen', zugang_id: id }) }); laden()
  }
  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-2 font-semibold">Neuen Zugangslink erstellen</h2>
        <p className="mb-2 text-sm text-slate-600">Der Kunde öffnet den Link, ohne Konto und ohne Anmeldung, und schickt seine Anfrage samt Dateien. Mit Kundenauswahl sind seine Daten vorausgefüllt.</p>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <select className={feld} value={kundeId} onChange={(e) => setKundeId(e.target.value)}><option value="">Allgemeiner Link (kein bestimmter Kunde)</option>{kunden.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <input className={feld} placeholder="Bezeichnung (optional)" value={bez} onChange={(e) => setBez(e.target.value)} maxLength={120} />
          <button className={primaer} disabled={busy} onClick={neu}>Link erstellen</button>
        </div>
        <p className="mb-1 mt-3 text-sm font-medium text-slate-700">Eigener Ansprechpartner für diesen Link (optional)</p>
        <p className="mb-2 text-sm text-slate-600">Zum Beispiel ein Link je Bauleiter des Kunden: Name, E-Mail und Telefon vom Link ersetzen im Formular die Angaben aus den Kundendaten. Die Bestätigung mit der Referenznummer geht an diese E-Mail-Adresse.</p>
        {kundeId && (
          <select className={feld + ' mb-2'} defaultValue="" key={kundeId} onChange={(e) => kontaktWaehlen(e.target.value)} data-testid="link-ansprechpartner-auswahl" aria-label="Ansprechpartner aus den Kontakten des Kunden wählen">
            <option value="">{kontakteDesKunden.length ? 'Ansprechpartner aus den Kontakten des Kunden wählen …' : 'Für diesen Kunden sind keine Ansprechpartner hinterlegt'}</option>
            {kontakteDesKunden.map((k) => <option key={k.id} value={k.id}>{k.name}{k.bezeichnung ? ` (${k.bezeichnung})` : ''}</option>)}
          </select>
        )}
        <div className="grid gap-2 sm:grid-cols-3" data-testid="link-ansprechpartner">
          <input className={feld} placeholder="Name des Ansprechpartners" value={ap.name} onChange={(e) => setAp({ ...ap, name: e.target.value })} maxLength={100} aria-label="Name des Ansprechpartners" />
          <input className={feld} type="email" placeholder="E-Mail" value={ap.email} onChange={(e) => setAp({ ...ap, email: e.target.value })} maxLength={150} aria-label="E-Mail des Ansprechpartners" />
          <input className={feld} placeholder="Telefon" value={ap.telefon} onChange={(e) => setAp({ ...ap, telefon: e.target.value })} maxLength={50} aria-label="Telefon des Ansprechpartners" />
        </div>
      </div>
      <ul className="space-y-2">{zugaenge.map((z) => (
        <li key={z.id} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{z.kunde || 'Allgemein'}{z.bezeichnung ? ` · ${z.bezeichnung}` : ''}{z.ansprechpartner ? ` · Ansprechpartner: ${z.ansprechpartner}${z.ansprechpartner_email ? ` (${z.ansprechpartner_email})` : ''}` : ''}</span><span className={z.status === 'aktiv' ? 'text-emerald-700' : 'text-slate-500'}>{z.status}{z.expires_at ? ` · bis ${dt(z.expires_at)}` : ''}</span></div>
          {z.status === 'aktiv' && <div className="mt-2 flex gap-2"><input readOnly className={feld} value={url(z.token)} onFocus={(e) => e.target.select()} />
            <button className={knopf} onClick={() => navigator.clipboard?.writeText(url(z.token)).then(() => onMeldung({ art: 'ok', text: 'Link kopiert.' }))}>Kopieren</button>
            <button className={knopf + ' text-red-700'} onClick={() => widerrufen(z.id)}>Widerrufen</button></div>}
        </li>))}</ul>
    </div>
  )
}

export default function ExterneAnfragen() {
  return <Suspense fallback={null}><ExterneAnfragenInhalt /></Suspense>
}
