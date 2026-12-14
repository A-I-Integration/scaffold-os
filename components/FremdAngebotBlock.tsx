'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { aufschlagWert, berechneAngebot, GRUND_TEXT, pruefGruende } from '@/lib/fremdangebot'
import { leseFremdangebot, type FremdHinweis, type FremdPosition } from '@/lib/fremdangebot-lesen'
import { holePdfZeilen } from '@/lib/fremdangebot-pdftext'
import { erzeugeFremdAngebotPdf } from '@/lib/fremdangebot-pdf'
import { speichereDokument } from '@/lib/dokument-layout-pdf'
import { stelleLayoutSicher } from '@/lib/dokument-layout-client'
import AbsenderWahl from '@/components/AbsenderWahl'
import DateiDrop from '@/components/DateiDrop'
import { absenderFeld } from '@/lib/mail-absender-wahl'
import { mailEntwurf, naechsterStatus, STATUS_TEXT, type FremdStatus, type StatusAktion } from '@/lib/fremdangebot-status'

// ============================================================
// SCAFFOLD OS – Angebote von Nachunternehmern (Reiter „Sub-Angebote“ der Baustelle)
// PDF einlesen (im Browser), Aufschlag wählen, Sätze mit Firmennamen/Beträgen prüfen, Angebot auf eigenem Papier als PDF erzeugen.
// Name, Nummern und Kopfdaten des Nachunternehmers werden nicht übernommen und nie gedruckt.
// ============================================================

interface Gespeichert { id: string; bezeichnung: string; positionen: FremdPosition[]; hinweise: FremdHinweis[]; aufschlag_prozent: number | string; angebotsnummer: string | null; zahlungsbedingung: string | null; gueltig_bis: string | null; file_name: string | null; created_at: string; status?: FremdStatus; beauftragt_am?: string | null; freigemeldet_am?: string | null }
interface Entwurf { id: string | null; bezeichnung: string; positionen: FremdPosition[]; hinweise: FremdHinweis[]; aufschlag: string; angebotsnummer: string; zahlungsbedingung: string; gueltigBis: string; datei: File | null; hatOriginal: boolean; status: FremdStatus; beauftragtAm: string | null; freigemeldetAm: string | null; anbieterName: string | null; warnungen: string[] }

const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const eur = (cent: number) => (cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const feld = 'w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm'
const knopf = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50'

export default function FremdAngebotBlock({ projectId, kundeName, kundeAdresse, baustelleName, baustelleAdresse }: { projectId: string; kundeName: string; kundeAdresse: string | null; baustelleName: string | null; baustelleAdresse: string | null }) {
  const [liste, setListe] = useState<Gespeichert[]>([])
  const [ladefehler, setLadefehler] = useState('')
  const [e, setE] = useState<Entwurf | null>(null)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const dateiRef = useRef<HTMLInputElement>(null)
  const [aktion, setAktion] = useState<{ art: 'beauftragen' | 'freimelden'; to: string; betreff: string; nachricht: string } | null>(null)
  const datum = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }) : '')

  function aktionOeffnen(art: 'beauftragen' | 'freimelden') {
    if (!e?.id) return
    setMeldung(null)
    const m = mailEntwurf(art, { bezeichnung: e.bezeichnung, baustelle: [baustelleName, baustelleAdresse].filter(Boolean).join(', ') || null, angebotsnummer: null })
    setAktion({ art, to: '', betreff: m.betreff, nachricht: m.nachricht })
  }

  async function statusSetzen(art: StatusAktion, mitMail: boolean) {
    if (!e?.id) return
    if (mitMail && aktion && !aktion.to.trim()) { setMeldung({ ok: false, text: 'Bitte die E-Mail-Adresse des Empfängers eintragen.' }); return }
    if (art === 'zuruecksetzen' && !window.confirm('Status wirklich auf „Entwurf“ zurücksetzen?')) return
    setBusy(true); setMeldung(null)
    try {
      const body = { id: e.id, aktion: art, ...(mitMail && aktion ? { to: aktion.to.trim(), betreff: aktion.betreff, nachricht: aktion.nachricht, ...absenderFeld('sonstiges') } : {}) }
      const j = await fetch('/api/fremdangebote/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => null)
      if (!j?.success) { setMeldung({ ok: false, text: j?.error || 'Der Status konnte nicht gesetzt werden.' }); return }
      setE((x) => (x ? { ...x, status: j.angebot.status, beauftragtAm: j.angebot.beauftragt_am, freigemeldetAm: j.angebot.freigemeldet_am } : x))
      setAktion(null)
      setMeldung({ ok: true, text: `${j.mailGesendet ? 'Mail gesendet. ' : ''}Status: ${STATUS_TEXT[j.angebot.status as FremdStatus]}.` })
      await laden()
    } finally { setBusy(false) }
  }

  const laden = useCallback(async () => {
    const j = await fetch(`/api/fremdangebote?project_id=${projectId}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null)
    if (j?.success) { setListe(j.angebote || []); setLadefehler('') } else setLadefehler(j?.error || 'Angebote konnten nicht geladen werden.')
  }, [projectId])
  useEffect(() => { void Promise.resolve().then(laden) }, [laden])

  async function einlesen(datei: File) {
    setMeldung(null); setBusy(true)
    try {
      if (datei.type !== 'application/pdf' && !/\.pdf$/i.test(datei.name)) throw new Error('Bitte eine PDF-Datei wählen.')
      if (datei.size > 10 * 1024 * 1024) throw new Error('Die Datei ist größer als 10 MB.')
      const r = leseFremdangebot(await holePdfZeilen(datei))
      setE({
        id: null, bezeichnung: '', positionen: r.positionen, hinweise: r.hinweise, aufschlag: '10', angebotsnummer: '', zahlungsbedingung: '', gueltigBis: '', datei, hatOriginal: false, status: 'entwurf', beauftragtAm: null, freigemeldetAm: null,
        anbieterName: r.anbieterName, warnungen: [...r.warnungen, ...(r.nichtUebernommen.some((t) => /^(Zahlungsbedingung|Bindungsfrist)/i.test(t)) ? ['Zahlungsbedingung und Bindungsfrist des Anbieters werden nicht übernommen. Trage deine eigene Zahlungsbedingung unten ein.'] : [])],
      })
    } catch (err) { setMeldung({ ok: false, text: err instanceof Error ? err.message : 'Die PDF konnte nicht gelesen werden.' }) }
    finally { setBusy(false); if (dateiRef.current) dateiRef.current.value = '' }
  }

  function oeffne(g: Gespeichert) {
    setMeldung(null)
    setE({ id: g.id, bezeichnung: g.bezeichnung, positionen: g.positionen, hinweise: g.hinweise, aufschlag: String(Number(g.aufschlag_prozent)), angebotsnummer: g.angebotsnummer || '', zahlungsbedingung: g.zahlungsbedingung || '', gueltigBis: g.gueltig_bis || '', datei: null, hatOriginal: !!g.file_name, status: g.status || 'entwurf', beauftragtAm: g.beauftragt_am || null, freigemeldetAm: g.freigemeldet_am || null, anbieterName: null, warnungen: [] })
  }

  const summen = useMemo(() => (e ? berechneAngebot(e.positionen, aufschlagWert(e.aufschlag)) : null), [e])
  const markiert = useMemo(() => {
    if (!e) return 0
    return e.positionen.filter((p) => pruefGruende(p.text, e.anbieterName).length).length + e.hinweise.filter((h) => pruefGruende(h.text, e.anbieterName).length).length
  }, [e])

  const setPos = (i: number, teil: Partial<FremdPosition>) => setE((x) => (x ? { ...x, positionen: x.positionen.map((p, k) => (k === i ? { ...p, ...teil } : p)) } : x))
  const num = (s: string) => (s.trim() === '' ? 0 : Number(s.replace(',', '.')))

  async function speichern() {
    if (!e) return
    setMeldung(null)
    if (!e.bezeichnung.trim()) { setMeldung({ ok: false, text: 'Bitte eine Bezeichnung eintragen, z. B. „Personenauffangnetze“.' }); return }
    setBusy(true)
    try {
      let res: Response
      const daten = { positionen: e.positionen, hinweise: e.hinweise, aufschlag_prozent: aufschlagWert(e.aufschlag), bezeichnung: e.bezeichnung.trim(), angebotsnummer: e.angebotsnummer, zahlungsbedingung: e.zahlungsbedingung, gueltig_bis: e.gueltigBis }
      if (e.id) res = await fetch('/api/fremdangebote', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: e.id, ...daten }) })
      else {
        const fd = new FormData()
        fd.set('project_id', projectId); fd.set('bezeichnung', daten.bezeichnung); fd.set('positionen', JSON.stringify(e.positionen)); fd.set('hinweise', JSON.stringify(e.hinweise)); fd.set('aufschlag_prozent', String(daten.aufschlag_prozent))
        if (e.datei) fd.set('file', e.datei)
        res = await fetch('/api/fremdangebote', { method: 'POST', body: fd })
      }
      const j = await res.json().catch(() => ({}))
      if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen' }); return }
      const neuId: string = j.angebot.id
      // Neu angelegt: Angebotsnummer, Zahlungsbedingung und Gültigkeit stehen noch nicht in der Anlage → direkt nachtragen
      if (!e.id && (e.angebotsnummer || e.zahlungsbedingung || e.gueltigBis)) {
        await fetch('/api/fremdangebote', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: neuId, angebotsnummer: e.angebotsnummer, zahlungsbedingung: e.zahlungsbedingung, gueltig_bis: e.gueltigBis }) })
      }
      setE((x) => (x ? { ...x, id: neuId, hatOriginal: x.hatOriginal || !!x.datei, datei: null } : x))
      setMeldung({ ok: true, text: 'Gespeichert.' })
      await laden()
    } catch (err) { setMeldung({ ok: false, text: err instanceof Error ? err.message : 'Speichern fehlgeschlagen' }) }
    finally { setBusy(false) }
  }

  async function pdf() {
    if (!e) return
    if (!e.bezeichnung.trim()) { setMeldung({ ok: false, text: 'Bitte eine Bezeichnung eintragen.' }); return }
    if (markiert > 0 && !window.confirm(`${markiert} Satz/Sätze sind noch als „bitte prüfen“ markiert (Firmenname, Betrag, Lager oder Link). Das Angebot trotzdem erzeugen?`)) return
    setBusy(true); setMeldung(null)
    try {
      await stelleLayoutSicher()
      const firma = await fetch('/api/company').then((r) => r.json()).then((j) => j.company ?? null).catch(() => null)
      const doc = erzeugeFremdAngebotPdf({
        nummer: e.angebotsnummer.trim() || null, datum: heuteIso(), gueltigBis: e.gueltigBis || null, kundeName, kundeAdresse,
        baustelle: [baustelleName, baustelleAdresse].filter(Boolean).join(', ') || null, bezeichnung: e.bezeichnung.trim(),
        positionen: e.positionen, allgemeinProzent: aufschlagWert(e.aufschlag), hinweise: e.hinweise.filter((h) => h.text.trim()), zahlungsbedingung: e.zahlungsbedingung.trim() || null, ustSatz: 19, firma,
      })
      await speichereDokument(doc, 'angebot', `Angebot_${e.bezeichnung.trim().replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 60) || 'Angebot'}.pdf`)
    } catch (err) { setMeldung({ ok: false, text: err instanceof Error ? err.message : 'Das Angebot konnte nicht erstellt werden.' }) }
    finally { setBusy(false) }
  }

  async function original(id: string) {
    const j = await fetch(`/api/fremdangebote?id=${id}`).then((r) => r.json()).catch(() => null)
    if (j?.success) window.open(j.url, '_blank', 'noopener'); else setMeldung({ ok: false, text: j?.error || 'Die Datei konnte nicht geöffnet werden.' })
  }

  async function loeschen(id: string) {
    if (!window.confirm('Dieses Angebot samt Original-PDF wirklich löschen?')) return
    const j = await fetch(`/api/fremdangebote?id=${id}`, { method: 'DELETE' }).then((r) => r.json()).catch(() => null)
    if (!j?.success) { setMeldung({ ok: false, text: j?.error || 'Löschen fehlgeschlagen' }); return }
    if (e?.id === id) setE(null)
    await laden()
  }

  return (
    <div className="space-y-4" data-testid="fremdangebot">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-[#1d1d1f]">Angebote von Nachunternehmern</h2>
        <p className="mt-1 text-xs text-[#86868b]">PDF des Nachunternehmers einlesen, Aufschlag wählen, Texte prüfen und das Angebot auf deinem Papier ausgeben. Name, Nummern und Kopfdaten des Nachunternehmers kommen nicht aufs Angebot.</p>
        <DateiDrop accept="application/pdf,.pdf" mehrere={false} disabled={busy} testId="fremd-drop" className="mt-3" onFiles={(f) => { if (f[0]) void einlesen(f[0]) }}>
          <div className="flex flex-wrap items-center gap-3">
            <label className={`${knopf} cursor-pointer`}>
              {busy && !e ? 'Liest …' : 'PDF einlesen'}
              <input ref={dateiRef} type="file" accept="application/pdf" className="hidden" data-testid="fremd-datei" onChange={(ev) => { const f = ev.target.files?.[0]; if (f) void einlesen(f) }} />
            </label>
          </div>
        </DateiDrop>
        {ladefehler && <p className="mt-2 rounded-lg border border-red-300 bg-red-50 p-2 text-sm text-red-800" data-testid="fremd-ladefehler">{ladefehler}</p>}
        {meldung && <p role="status" className={`mt-2 rounded-lg border p-2 text-sm ${meldung.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-red-300 bg-red-50 text-red-800'}`} data-testid="fremd-meldung">{meldung.text}</p>}
        {liste.length > 0 && (
          <ul className="mt-3 space-y-1.5" data-testid="fremd-liste">
            {liste.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <span><b>{g.bezeichnung}</b> · {g.positionen.length} Positionen · Aufschlag {Number(g.aufschlag_prozent)} % · <span data-testid="fremd-status-liste">{STATUS_TEXT[g.status || 'entwurf']}</span></span>
                <span className="flex gap-3 text-xs font-medium">
                  <button onClick={() => oeffne(g)} className="underline" data-testid="fremd-oeffnen">Öffnen</button>
                  {g.file_name && <button onClick={() => original(g.id)} className="underline">Original ansehen</button>}
                  <button onClick={() => loeschen(g.id)} className="text-red-700 underline">Löschen</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {e && summen && (
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4" data-testid="fremd-editor">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">{e.id ? 'Angebot bearbeiten' : 'Eingelesen – noch nicht gespeichert'}</h3>
            <button onClick={() => setE(null)} className="text-xs underline">Schließen</button>
          </div>
          {e.warnungen.map((w) => <p key={w} className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900" data-testid="fremd-warnung">{w}</p>)}

          <div className="grid gap-3 md:grid-cols-4">
            <label className="text-xs text-slate-500 md:col-span-2">Bezeichnung *<input className={feld} value={e.bezeichnung} placeholder="z. B. Personenauffangnetze" onChange={(ev) => setE({ ...e, bezeichnung: ev.target.value })} data-testid="fremd-bezeichnung" /></label>
            <label className="text-xs text-slate-500">Aufschlag allgemein (%)<input className={feld} inputMode="decimal" value={e.aufschlag} onChange={(ev) => setE({ ...e, aufschlag: ev.target.value })} data-testid="fremd-aufschlag" /></label>
            <label className="text-xs text-slate-500">Angebots-Nr. (optional)<input className={feld} value={e.angebotsnummer} onChange={(ev) => setE({ ...e, angebotsnummer: ev.target.value })} /></label>
            <label className="text-xs text-slate-500 md:col-span-3">Zahlungsbedingung (optional, eigene)<input className={feld} value={e.zahlungsbedingung} onChange={(ev) => setE({ ...e, zahlungsbedingung: ev.target.value })} /></label>
            <label className="text-xs text-slate-500">Gültig bis (optional)<input type="date" className={feld} value={e.gueltigBis} onChange={(ev) => setE({ ...e, gueltigBis: ev.target.value })} /></label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="fremd-positionen">
              <thead><tr className="text-left text-xs text-slate-500"><th className="p-1">Pos.</th><th className="p-1">Überschrift und Text</th><th className="p-1">Menge</th><th className="p-1">Einh.</th><th className="p-1">Einkauf</th><th className="p-1">Aufschlag %</th><th className="p-1 text-right">Verkauf Einzel</th><th className="p-1 text-right">Verkauf Gesamt</th></tr></thead>
              <tbody>
                {e.positionen.map((p, i) => {
                  const z = summen.zeilen[i]
                  const gruende = pruefGruende(p.text, e.anbieterName)
                  return (
                    <tr key={i} className="border-t border-slate-100 align-top" data-testid="fremd-zeile">
                      <td className="p-1">{p.pos}</td>
                      <td className="min-w-[280px] p-1">
                        <input className={`${feld} mb-1 font-semibold`} placeholder="Überschrift (optional)" value={p.ueberschrift || ''} onChange={(ev) => setPos(i, { ueberschrift: ev.target.value || null })} />
                        <textarea rows={3} className={feld} value={p.text} onChange={(ev) => setPos(i, { text: ev.target.value })} />
                        {gruende.length > 0 && <p className="mt-0.5 text-xs text-amber-800" data-testid="fremd-pruefen">Bitte prüfen: {gruende.map((g) => GRUND_TEXT[g]).join(', ')}.</p>}
                        {p.eventual && <p className="text-xs text-slate-500">Eventualposition: nicht in der Summe.</p>}
                      </td>
                      <td className="p-1"><input className={`${feld} w-20`} inputMode="decimal" value={String(p.menge)} onChange={(ev) => setPos(i, { menge: num(ev.target.value) })} /></td>
                      <td className="p-1"><input className={`${feld} w-16`} value={p.einheit} onChange={(ev) => setPos(i, { einheit: ev.target.value })} /></td>
                      <td className="p-1"><input className={`${feld} w-24`} inputMode="decimal" value={String(p.ep)} onChange={(ev) => setPos(i, { ep: num(ev.target.value) })} /></td>
                      <td className="p-1"><input className={`${feld} w-20`} inputMode="decimal" placeholder={String(aufschlagWert(e.aufschlag))} value={p.prozent === null || p.prozent === undefined ? '' : String(p.prozent)} onChange={(ev) => setPos(i, { prozent: ev.target.value.trim() === '' ? null : num(ev.target.value) })} data-testid="fremd-pos-prozent" /></td>
                      <td className="p-1 text-right">{eur(z.vkEpCent)}</td>
                      <td className="p-1 text-right">{z.eventual ? 'Eventual' : eur(z.vkGesamtCent ?? 0)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="ml-auto max-w-sm space-y-0.5 text-sm" data-testid="fremd-summen">
            <div className="flex justify-between"><span>Einkauf netto</span><span>{eur(summen.ekNettoCent)}</span></div>
            <div className="flex justify-between"><span>Verkauf netto</span><b>{eur(summen.vkNettoCent)}</b></div>
            <div className="flex justify-between"><span>Marge</span><span>{eur(summen.margeCent)}{summen.margeProzent !== null ? ` (${summen.margeProzent.toLocaleString('de-DE')} %)` : ''}</span></div>
            <div className="flex justify-between"><span>USt 19 %</span><span>{eur(summen.ustCent)}</span></div>
            <div className="flex justify-between"><span>Verkauf brutto</span><span>{eur(summen.bruttoCent)}</span></div>
          </div>

          <div>
            <h4 className="mb-1 text-sm font-semibold">Hinweise und Bedingungen auf dem Angebot</h4>
            {e.hinweise.length === 0 && <p className="text-xs text-slate-500">Keine Hinweise übernommen.</p>}
            <ul className="space-y-1.5" data-testid="fremd-hinweise">
              {e.hinweise.map((h, i) => {
                const gruende = pruefGruende(h.text, e.anbieterName)
                return (
                  <li key={i} className={`flex items-start gap-2 rounded-lg border p-2 ${gruende.length ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}>
                    <span className="mt-2 w-14 text-xs text-slate-500">{h.art === 'ueberschrift' ? 'Titel' : 'Punkt'}</span>
                    <div className="flex-1">
                      <textarea rows={h.art === 'ueberschrift' ? 1 : 2} className={feld} value={h.text} onChange={(ev) => setE({ ...e, hinweise: e.hinweise.map((x, k) => (k === i ? { ...x, text: ev.target.value } : x)) })} />
                      {gruende.length > 0 && <p className="text-xs text-amber-800" data-testid="fremd-pruefen">Bitte prüfen: {gruende.map((g) => GRUND_TEXT[g]).join(', ')}.</p>}
                    </div>
                    <button className="mt-1 text-xs text-red-700 underline" onClick={() => setE({ ...e, hinweise: e.hinweise.filter((_, k) => k !== i) })}>Entfernen</button>
                  </li>
                )
              })}
            </ul>
            <button className={`${knopf} mt-2`} onClick={() => setE({ ...e, hinweise: [...e.hinweise, { art: 'punkt', text: '' }] })}>+ Hinweis</button>
          </div>

          {e.id ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3" data-testid="fremd-status">
              <p className="text-sm"><b>Status: <span data-testid="fremd-status-text">{STATUS_TEXT[e.status]}</span></b>
                {e.beauftragtAm && <span className="text-slate-600"> · beauftragt am {datum(e.beauftragtAm)}</span>}
                {e.freigemeldetAm && <span className="text-slate-600"> · freigemeldet am {datum(e.freigemeldetAm)}</span>}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {naechsterStatus(e.status, 'beauftragen').ok && <button className={knopf} disabled={busy} onClick={() => aktionOeffnen('beauftragen')} data-testid="fremd-beauftragen">Jetzt beauftragen</button>}
                {naechsterStatus(e.status, 'freimelden').ok && <button className={knopf} disabled={busy} onClick={() => aktionOeffnen('freimelden')} data-testid="fremd-freimelden">Jetzt freimelden</button>}
                {naechsterStatus(e.status, 'zuruecksetzen').ok && <button className="text-xs underline" disabled={busy} onClick={() => statusSetzen('zuruecksetzen', false)}>Status zurücksetzen</button>}
              </div>
              {aktion && (
                <div className="mt-3 space-y-2 rounded-lg border border-slate-300 bg-white p-3" data-testid="fremd-aktion">
                  <p className="text-sm font-semibold">{aktion.art === 'beauftragen' ? 'Beauftragung an den Nachunternehmer' : 'Freimeldung an den Nachunternehmer'}</p>
                  <p className="text-xs text-slate-500">Die Mail wird erst nach deinem Klick gesendet. Das Original-Angebot hängt als PDF an. Ohne E-Mail-Adresse kannst du nur den Status setzen.</p>
                  <label className="block text-xs text-slate-500">E-Mail des Nachunternehmers<input className={feld} type="email" value={aktion.to} onChange={(ev) => setAktion({ ...aktion, to: ev.target.value })} data-testid="fremd-aktion-to" /></label>
                  <label className="block text-xs text-slate-500">Betreff<input className={feld} value={aktion.betreff} onChange={(ev) => setAktion({ ...aktion, betreff: ev.target.value })} /></label>
                  <label className="block text-xs text-slate-500">Text<textarea rows={7} className={feld} value={aktion.nachricht} onChange={(ev) => setAktion({ ...aktion, nachricht: ev.target.value })} /></label>
                  <AbsenderWahl zweck="sonstiges" />
                  <div className="flex flex-wrap gap-2">
                    <button className="rounded-xl bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy} onClick={() => statusSetzen(aktion.art, true)} data-testid="fremd-aktion-senden">Mail senden und {aktion.art === 'beauftragen' ? 'beauftragen' : 'freimelden'}</button>
                    <button className={knopf} disabled={busy} onClick={() => statusSetzen(aktion.art, false)} data-testid="fremd-aktion-nur-status">Nur Status setzen, ohne Mail</button>
                    <button className="text-xs underline" onClick={() => setAktion(null)}>Abbrechen</button>
                  </div>
                </div>
              )}
            </div>
          ) : <p className="text-xs text-slate-500">Beauftragen und Freimelden gehen, sobald das Angebot gespeichert ist.</p>}

          <div className="flex flex-wrap items-center gap-3">
            <button className="rounded-xl bg-[#e8590c] px-5 py-2 font-semibold text-white disabled:opacity-50" onClick={speichern} disabled={busy} data-testid="fremd-speichern">{busy ? 'Bitte warten …' : 'Speichern'}</button>
            <button className={knopf} onClick={pdf} disabled={busy} data-testid="fremd-pdf">Angebot als PDF</button>
            {e.id && e.hatOriginal && <button className={knopf} onClick={() => original(e.id as string)}>Original ansehen</button>}
            {markiert > 0 && <span className="text-xs text-amber-800" data-testid="fremd-markiert">{markiert} Satz/Sätze zum Prüfen markiert</span>}
          </div>
        </div>
      )}
    </div>
  )
}
