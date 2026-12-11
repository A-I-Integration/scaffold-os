'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { textAusDatei } from '@/lib/vorlage-datei'
import DateiDrop from '@/components/DateiDrop'
import { PLATZHALTER, VORLAGE_ARTEN, artLabel, fuelleVorlage, type PlatzhalterWerte } from '@/lib/vorlagen'
import { oeffneBriefPdf } from '@/lib/brief-pdf-client'

// ============================================================
// SCAFFOLD OS – Mitarbeiterakte, Reiter „Dokument erstellen“ (nur Chef)
// Vorlage wählen → Platzhalter aus den Daten des Mitarbeiters füllen → von Hand anpassen → in der Akte ablegen oder drucken.
// Die Texte der Vorlagen pflegt der Betrieb selbst; rechtliche Texte bitte vor der Nutzung fachlich prüfen lassen.
// ============================================================

interface Erstellt { id: string; art: string; titel: string; inhalt: string; created_at: string; fuer_mitarbeiter?: boolean; gesendet_am?: string | null; unterschrift_noetig?: boolean; unterschrieben_am?: string | null; unterschrift?: string | null; unterschrift_hash?: string | null }
const zeit = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })
const inputCls = 'w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm'
const btn = 'rounded-xl px-4 py-2 text-sm font-semibold'

export default function AkteErstellen({ employeeId }: { employeeId: string }) {
  const [vorlagen, setVorlagen] = useState<Record<string, string>>({})
  const [werte, setWerte] = useState<PlatzhalterWerte>({})
  const [erstellt, setErstellt] = useState<Erstellt[]>([])
  const [art, setArt] = useState<string>(VORLAGE_ARTEN[0].value)
  const [text, setText] = useState('')
  const [titel, setTitel] = useState('')
  const [vorlageOffen, setVorlageOffen] = useState(false)
  const [vorlageText, setVorlageText] = useState('')
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [geladen, setGeladen] = useState(false)
  const [opt, setOpt] = useState<Record<string, { unt: boolean; mail: boolean }>>({})
  const o = (id: string) => opt[id] ?? { unt: false, mail: true }
  const vorlageRef = useRef<HTMLTextAreaElement>(null)

  const lade = useCallback(async () => {
    try {
      const r = await fetch(`/api/dokument-vorlagen?employee_id=${employeeId}&t=${Date.now()}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Laden fehlgeschlagen.' }); return }
      const v: Record<string, string> = {}
      for (const x of j.vorlagen as { art: string; inhalt: string }[]) v[x.art] = x.inhalt
      setVorlagen(v); setWerte(j.werte || {}); setErstellt(j.erstellt || []); setGeladen(true)
    } catch { setMeldung({ ok: false, text: 'Laden fehlgeschlagen.' }) }
  }, [employeeId])
  useEffect(() => { void lade() }, [lade])

  const vorlage = vorlagen[art] || ''
  const befuellt = useMemo(() => fuelleVorlage(vorlage, werte), [vorlage, werte])
  // Beim Wechsel der Art oder nach dem Laden den Entwurf neu aus der Vorlage bauen
  useEffect(() => { setText(befuellt.text); setTitel(`${artLabel(art)} – ${[werte.name].filter(Boolean).join('')}`.replace(/ – $/, '')); setVorlageText(vorlage) }, [art, geladen]) // eslint-disable-line react-hooks/exhaustive-deps

  async function dateiEinlesen(datei: File | undefined) {
    if (!datei) return
    setMeldung(null)
    try {
      const t = await textAusDatei(datei)
      if (vorlageText.trim() && !window.confirm('Der bisherige Text der Vorlage wird durch den Text aus der Datei ersetzt. Fortfahren?')) return
      setVorlageText(t)
      setMeldung({ ok: true, text: `Text aus „${datei.name}“ eingelesen. Bitte prüfen, an den Stellen, die sich je Mitarbeiter ändern, Platzhalter einsetzen und dann „Vorlage speichern“.` })
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message || 'Die Datei konnte nicht gelesen werden.' }) }
  }
  async function vorlageSpeichern() {
    setMeldung(null)
    const r = await fetch('/api/dokument-vorlagen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'vorlage', art, inhalt: vorlageText, employee_id: employeeId }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen.' }); return }
    setVorlagen((v) => ({ ...v, [art]: vorlageText })); setText(fuelleVorlage(vorlageText, werte).text)
    setMeldung({ ok: true, text: 'Vorlage gespeichert. Der Entwurf wurde neu aus der Vorlage gebaut.' })
  }
  // Öffnet das Schreiben als PDF auf dem Briefpapier aus Einstellungen → Dokumente (dort Drucken oder Speichern)
  async function drucken(titelText: string, inhalt: string, unterschrift?: { bild: string; am: string; hash?: string | null }) {
    setMeldung(null)
    try { await oeffneBriefPdf(titelText, inhalt, unterschrift) } catch { setMeldung({ ok: false, text: 'Das PDF konnte nicht erstellt werden.' }) }
  }
  async function ablegen() {
    setMeldung(null)
    const r = await fetch('/api/dokument-vorlagen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'erstellen', employee_id: employeeId, art, titel, inhalt: text }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Ablegen fehlgeschlagen.' }); return }
    setMeldung({ ok: true, text: 'In der Akte abgelegt.' }); await lade()
  }
  async function loeschen(id: string) {
    if (!window.confirm('Dieses Dokument wirklich löschen?')) return
    const r = await fetch(`/api/dokument-vorlagen?id=${id}`, { method: 'DELETE' })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Löschen fehlgeschlagen.' }); return }
    await lade()
  }
  async function freigeben(d: Erstellt) {
    setMeldung(null)
    const r = await fetch('/api/dokument-vorlagen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'freigeben', id: d.id, unterschrift_noetig: o(d.id).unt, mail: o(d.id).mail }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Freigeben fehlgeschlagen.' }); return }
    const mailText: Record<string, string> = { gesendet: ' Die Mail wurde gesendet.', kein_versand: ' Es wurde keine Mail gesendet, weil der Mailversand nicht eingerichtet ist.', fehler: ' Die Mail konnte nicht gesendet werden.', keine_adresse: ' Es wurde keine Mail gesendet, weil beim Mitarbeiter keine E-Mail-Adresse hinterlegt ist.', nicht_gewuenscht: '' }
    setMeldung({ ok: j.mail !== 'fehler', text: `Für den Mitarbeiter bereitgestellt (unter „Meine Dokumente“).${mailText[j.mail] ?? ''}` }); await lade()
  }
  async function zurueckziehen(id: string) {
    setMeldung(null)
    const r = await fetch('/api/dokument-vorlagen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'zurueckziehen', id }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Zurückziehen fehlgeschlagen.' }); return }
    await lade()
  }
  function platzhalterEinfuegen(k: string) {
    const el = vorlageRef.current; const ins = `{{${k}}}`
    if (!el) { setVorlageText((t) => t + ins); return }
    const a = el.selectionStart, b = el.selectionEnd
    setVorlageText(vorlageText.slice(0, a) + ins + vorlageText.slice(b))
    setTimeout(() => { el.focus(); el.selectionStart = el.selectionEnd = a + ins.length }, 0)
  }

  return (
    <div className="space-y-6" data-testid="akte-erstellen">
      <div className="grid md:grid-cols-2 gap-3">
        <label className="text-xs text-[#86868b]">Dokumentart
          <select value={art} onChange={(e) => setArt(e.target.value)} className={inputCls} data-testid="erstellen-art">{VORLAGE_ARTEN.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</select>
        </label>
        <label className="text-xs text-[#86868b]">Titel in der Akte<input value={titel} onChange={(e) => setTitel(e.target.value)} maxLength={200} className={inputCls} data-testid="erstellen-titel" /></label>
      </div>

      {geladen && !vorlage.trim() && (
        <p className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm px-4 py-3" data-testid="erstellen-keine-vorlage">Für „{artLabel(art)}“ ist noch kein Text hinterlegt. Bitte unten unter „Vorlage bearbeiten“ den Text mit Platzhaltern einfügen.</p>
      )}
      {(befuellt.fehlend.length > 0 || befuellt.unbekannt.length > 0) && (
        <p className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm px-4 py-3" data-testid="erstellen-hinweis">
          {befuellt.fehlend.length > 0 && <>Beim Mitarbeiter fehlt noch: {befuellt.fehlend.join(', ')}. Diese Stellen sind als ________ markiert; im Personalstamm ergänzen oder unten von Hand eintragen. </>}
          {befuellt.unbekannt.length > 0 && <>Von Hand auszufüllen: {befuellt.unbekannt.join(', ')}.</>}
        </p>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-[#424245]">Dokument (hier noch änderbar)</h3>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={16} className={`${inputCls} font-mono`} data-testid="erstellen-text" />
        <div className="flex flex-wrap gap-3 items-center">
          <button type="button" onClick={ablegen} className={`${btn} bg-[#e8590c] hover:bg-[#d9480f] text-white`} data-testid="erstellen-ablegen">In der Akte ablegen</button>
          <button type="button" onClick={() => drucken(titel || artLabel(art), text)} className={`${btn} bg-black/5 hover:bg-black/10 text-[#1d1d1f]`} data-testid="erstellen-drucken">Drucken</button>
          <button type="button" onClick={() => setText(befuellt.text)} className="text-sm underline text-[#6e6e73]">Neu aus Vorlage bauen</button>
        </div>
        {meldung && <p className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`} data-testid="erstellen-meldung">{meldung.text}</p>}
      </section>

      <section className="space-y-2">
        <button type="button" onClick={() => setVorlageOffen((o) => !o)} className="text-sm font-semibold text-[#424245] underline" data-testid="vorlage-toggle">{vorlageOffen ? 'Vorlage verbergen' : 'Vorlage bearbeiten'}</button>
        {vorlageOffen && (
          <div className="space-y-2 rounded-xl border border-black/10 bg-white p-4" data-testid="vorlage-bereich">
            <p className="text-xs text-[#86868b]">Die Vorlage gilt für „{artLabel(art)}“ und für alle Mitarbeiter. Platzhalter anklicken, um sie an der Cursorstelle einzufügen. Rechtliche Texte bitte vor der Nutzung fachlich prüfen lassen.</p>
            <div className="flex flex-wrap gap-1.5">
              {PLATZHALTER.map((p) => <button key={p.key} type="button" onClick={() => platzhalterEinfuegen(p.key)} title={p.label} className="rounded-full bg-black/5 hover:bg-black/10 px-2.5 py-1 text-xs" data-testid={`ph-${p.key}`}>{p.label}</button>)}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <DateiDrop accept=".docx,.pdf,.txt" mehrere={false} testId="vorlage-drop" onFiles={(f) => { void dateiEinlesen(f[0]) }}>
                <label className="rounded-xl bg-black/5 hover:bg-black/10 px-4 py-2 font-semibold cursor-pointer inline-block">Aus Datei einlesen (Word, PDF, Text)
                  <input type="file" accept=".docx,.pdf,.txt" className="hidden" onChange={(e) => { void dateiEinlesen(e.target.files?.[0]); e.target.value = '' }} data-testid="vorlage-datei" />
                </label>
              </DateiDrop>
              <span className="text-xs text-[#86868b]">Übernommen wird nur der Text. Formatierung, Kopf- und Fußzeilen und Bilder gehen verloren. Die Datei bleibt auf deinem Gerät.</span>
            </div>
            <textarea ref={vorlageRef} value={vorlageText} onChange={(e) => setVorlageText(e.target.value)} rows={14} className={`${inputCls} font-mono`} data-testid="vorlage-text" />
            <button type="button" onClick={vorlageSpeichern} className={`${btn} bg-[#e8590c] hover:bg-[#d9480f] text-white`} data-testid="vorlage-speichern">Vorlage speichern</button>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-[#424245]">Erstellte Dokumente</h3>
        <p className="text-xs text-[#86868b]">Der Mitarbeiter sieht bereitgestellte Dokumente in seinem Bereich „Meine Dokumente“ und kann sie dort mit einer gezeichneten Unterschrift unterschreiben. Das ist eine einfache elektronische Unterschrift mit Zeitpunkt und Prüfsumme; sie ersetzt keine gesetzlich vorgeschriebene Schriftform (z. B. Kündigung, befristeter Arbeitsvertrag).</p>
        {erstellt.length === 0 ? <p className="text-sm text-[#86868b]">Noch keine Dokumente erstellt.</p> : (
          <ul className="divide-y divide-black/5 rounded-xl border border-black/10 bg-white overflow-hidden">
            {erstellt.map((d) => (
              <li key={d.id} className="px-3 py-2 space-y-2 text-sm" data-testid="erstellt-zeile">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="font-semibold">{d.titel}</span><span className="text-[#86868b]">{zeit(d.created_at)}</span>
                  {d.unterschrieben_am ? <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-xs font-semibold" data-testid="erstellt-status">Unterschrieben am {zeit(d.unterschrieben_am)}</span>
                    : d.fuer_mitarbeiter ? <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-semibold" data-testid="erstellt-status">{d.unterschrift_noetig ? 'Beim Mitarbeiter, Unterschrift offen' : 'Beim Mitarbeiter bereitgestellt'}</span>
                    : <span className="rounded-full bg-black/5 text-[#424245] px-2 py-0.5 text-xs font-semibold" data-testid="erstellt-status">Nur im Büro</span>}
                  <span className="flex gap-3 text-xs font-medium ml-auto">
                    {!d.unterschrieben_am && <button type="button" className="underline" onClick={() => { setArt(d.art); setTitel(d.titel); setText(d.inhalt); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>In den Entwurf laden</button>}
                    <button type="button" className="underline" onClick={() => drucken(d.titel, d.inhalt, d.unterschrieben_am && d.unterschrift ? { bild: d.unterschrift, am: zeit(d.unterschrieben_am), hash: d.unterschrift_hash } : undefined)}>Drucken</button>
                    {!d.unterschrieben_am && <button type="button" className="text-red-700 underline" onClick={() => loeschen(d.id)}>Löschen</button>}
                  </span>
                </div>
                {!d.unterschrieben_am && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#424245]">
                    {!d.fuer_mitarbeiter && <>
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={o(d.id).unt} onChange={(e) => setOpt((x) => ({ ...x, [d.id]: { ...o(d.id), unt: e.target.checked } }))} data-testid="freigabe-unterschrift" /> Unterschrift erforderlich</label>
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={o(d.id).mail} onChange={(e) => setOpt((x) => ({ ...x, [d.id]: { ...o(d.id), mail: e.target.checked } }))} data-testid="freigabe-mail" /> Mitarbeiter per Mail informieren</label>
                      <button type="button" onClick={() => freigeben(d)} className="rounded-lg bg-[#e8590c] hover:bg-[#d9480f] text-white px-3 py-1.5 font-semibold" data-testid="freigabe-senden">An Mitarbeiter bereitstellen</button>
                    </>}
                    {d.fuer_mitarbeiter && <button type="button" className="underline" onClick={() => zurueckziehen(d.id)}>Wieder verbergen</button>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
