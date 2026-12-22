'use client'

import { useEffect, useMemo, useState } from 'react'
import { anzeigeKennung } from '@/lib/benutzername'
import { zufallsPasswort } from '@/lib/passwort'
import { anschriftZeilen, baueSerienbriefPdf } from '@/lib/serienbrief-pdf'
import { stelleLayoutSicher } from '@/lib/dokument-layout-client'
import { enthaelt, fuelle, kennungFuerMitarbeiter, mitarbeiterName, ohneZugang as filtereOhneZugang, PLATZHALTER, STANDARD_BETREFF, STANDARD_TEXT, unbekannte, type MitarbeiterOhneZugang } from '@/lib/serienbrief'

// ============================================================
// SCAFFOLD OS – Serienbrief an Mitarbeiter (Personal → Serienbrief)
// Text mit Platzhaltern, Zugänge auswählen, ein PDF mit einem Brief je Person. Steht {{Passwort}} im Text, bekommt jeder gewählte
// Zugang ein NEUES zufälliges Startpasswort (das bisherige gilt dann nicht mehr). Passwörter stehen nur im PDF, nirgends sonst.
// ============================================================

interface Zugang { id: string; name: string; email: string; rolle: string; ich: boolean; adresse?: string }
const feld = 'w-full rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm'
const heute = () => new Date().toLocaleDateString('de-DE')

export default function Serienbrief() {
  const [zugaenge, setZugaenge] = useState<Zugang[] | null>(null)
  const [laedtFehler, setLaedtFehler] = useState('')
  const [betreff, setBetreff] = useState(STANDARD_BETREFF)
  const [text, setText] = useState(STANDARD_TEXT)
  const [auswahl, setAuswahl] = useState<Record<string, boolean>>({})
  const [neue, setNeue] = useState<MitarbeiterOhneZugang[]>([])
  const [auswahlNeu, setAuswahlNeu] = useState<Record<string, boolean>>({})
  const [stand, setStand] = useState(0)
  const [firma, setFirma] = useState({ name: '', ort: '' })
  const [firmaDaten, setFirmaDaten] = useState<Record<string, unknown>>({})
  const [busy, setBusy] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    fetch('/api/admin/users', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (j?.success) setNeue(filtereOhneZugang((j.employees || []) as MitarbeiterOhneZugang[])) })
      .catch(() => undefined)
    fetch('/api/admin/users/passwort', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (j.success) setZugaenge(j.zugaenge || []); else setLaedtFehler(j.error || 'Die Zugänge konnten nicht geladen werden.') })
      .catch(() => setLaedtFehler('Die Zugänge konnten nicht geladen werden.'))
    fetch('/api/company').then((r) => r.json()).then((j) => { if (j?.success && j.company) { setFirmaDaten(j.company as Record<string, unknown>); setFirma({ name: String(j.company.company_name || ''), ort: String(j.company.city || '') }) } }).catch(() => undefined)
  }, [stand])

  const mitPasswort = enthaelt(text, 'Passwort')
  const gewaehlt = useMemo(() => (zugaenge || []).filter((z) => auswahl[z.id] && !(mitPasswort && z.ich)), [zugaenge, auswahl, mitPasswort])
  const gewaehltNeu = useMemo(() => (mitPasswort ? neue.filter((e) => auswahlNeu[e.id]) : []), [neue, auswahlNeu, mitPasswort])
  const tippfehler = unbekannte(text)
  const adresse = typeof window !== 'undefined' ? window.location.origin : ''

  const werteFuer = (z: Zugang | null, pw: string) => ({
    Name: z?.name || 'Max Mustermann', Benutzername: z ? anzeigeKennung(z.email) : 'max.mustermann', Passwort: pw, Firma: firma.name, Datum: heute(), Adresse: adresse,
  })
  const vorschauZugang = (zugaenge || []).find((z) => auswahl[z.id]) || null
  const vorschau = fuelle(text, werteFuer(vorschauZugang, '(wird beim Erstellen neu vergeben)'))

  async function erstellen() {
    setMeldung(null)
    if (!betreff.trim() || !text.trim()) { setMeldung({ ok: false, text: 'Bitte Betreff und Text ausfüllen.' }); return }
    if (tippfehler.length) { setMeldung({ ok: false, text: `Unbekannter Platzhalter: ${tippfehler.map((t) => `{{${t}}}`).join(', ')}. Erlaubt sind: ${PLATZHALTER.map((p) => `{{${p}}}`).join(', ')}.` }); return }
    if (gewaehlt.length === 0 && gewaehltNeu.length === 0) { setMeldung({ ok: false, text: 'Bitte mindestens einen Empfänger auswählen.' }); return }
    if (mitPasswort && !window.confirm(`${gewaehlt.length ? `Für ${gewaehlt.length} ${gewaehlt.length === 1 ? 'Zugang wird' : 'Zugänge werden'} ein NEUES Passwort vergeben. Das bisherige Passwort gilt danach nicht mehr. ` : ''}${gewaehltNeu.length ? `Für ${gewaehltNeu.length} ${gewaehltNeu.length === 1 ? 'Mitarbeiter wird' : 'Mitarbeiter werden'} ein neuer Zugang (Rolle Mitarbeiter) angelegt. ` : ''}Die Passwörter stehen nur in der PDF, die jetzt erstellt wird. Fortfahren?`)) return
    setBusy(true)
    const briefe: { betreff: string; text: string; empfaenger: string[] }[] = []
    const fehlgeschlagen: string[] = []
    try {
      for (const z of gewaehlt) {
        let pw = ''
        if (mitPasswort) {
          pw = zufallsPasswort(12)
          const r = await fetch('/api/admin/users/passwort', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: z.id, password: pw }) }).then((x) => x.json()).catch(() => null)
          if (!r?.success) { fehlgeschlagen.push(`${z.name || anzeigeKennung(z.email)}${r?.error ? ` (${r.error})` : ''}`); continue }
        }
        const w = werteFuer(z, pw)
        briefe.push({ betreff: fuelle(betreff, w), text: fuelle(text, w), empfaenger: anschriftZeilen(z.name, z.adresse) })
      }
      let angelegt = 0
      for (const e of gewaehltNeu) {
        const pw = zufallsPasswort(12)
        let kennung = ''
        let letzter = ''
        for (let versuch = 0; versuch < 6; versuch++) {
          const k = kennungFuerMitarbeiter(e, versuch)
          if (!k) { letzter = 'Aus dem Namen lässt sich kein Benutzername bilden.'; break }
          const r = await fetch('/api/admin/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employee_id: e.id, email: k, password: pw, role: 'mitarbeiter' }) }).then((x) => x.json()).catch(() => null)
          if (r?.success) { kennung = k; break }
          letzter = String(r?.error || 'Zugang konnte nicht angelegt werden.')
          // nur bei bereits vergebener Kennung mit der nächsten Variante weiter, jeder andere Fehler gilt sofort
          if (!/already|registered|exists|vergeben|bereits/i.test(letzter)) break
        }
        if (!kennung) { fehlgeschlagen.push(`${mitarbeiterName(e)} (${letzter})`); continue }
        angelegt += 1
        const w = { Name: mitarbeiterName(e), Benutzername: anzeigeKennung(kennung), Passwort: pw, Firma: firma.name, Datum: heute(), Adresse: adresse }
        briefe.push({ betreff: fuelle(betreff, w), text: fuelle(text, w), empfaenger: anschriftZeilen(mitarbeiterName(e), e.home_address || undefined) })
      }
      if (angelegt) { setAuswahlNeu({}); setStand((n) => n + 1) }
      if (briefe.length) {
        await stelleLayoutSicher()
        const bytes = await baueSerienbriefPdf(briefe, firmaDaten, heute())
        const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }))
        const a = document.createElement('a'); a.href = url; a.download = `Serienbrief Mitarbeiter ${new Date().toISOString().slice(0, 10)}.pdf`; a.click()
        setTimeout(() => URL.revokeObjectURL(url), 10000)
      }
      const teile = [`${briefe.length} ${briefe.length === 1 ? 'Brief' : 'Briefe'} erstellt und als PDF heruntergeladen.`]
      if (mitPasswort && briefe.length) teile.push('Die neuen Passwörter stehen nur in dieser PDF, bitte sicher aufbewahren und nach dem Austeilen vernichten.')
      if (angelegt) teile.push(`${angelegt} neue ${angelegt === 1 ? 'Zugang' : 'Zugänge'} angelegt.`)
      if (fehlgeschlagen.length) teile.push(`Nicht erstellt: ${fehlgeschlagen.join('; ')}.`)
      setMeldung({ ok: fehlgeschlagen.length === 0, text: teile.join(' ') })
    } catch (e) {
      setMeldung({ ok: false, text: `Die PDF konnte nicht erstellt werden: ${e instanceof Error ? e.message : 'unbekannter Fehler'}.${mitPasswort ? ' Wurden schon Passwörter vergeben, bitte unter Zugänge neu setzen.' : ''}` })
    } finally { setBusy(false) }
  }

  const alleAn = !!zugaenge && zugaenge.length > 0 && zugaenge.filter((z) => !(mitPasswort && z.ich)).every((z) => auswahl[z.id])

  return (
    <section className="space-y-4" data-testid="serienbrief">
      <div className="rounded-2xl border border-black/10 bg-white p-4 space-y-3">
        <h2 className="text-lg font-semibold">✉️ Serienbrief an Mitarbeiter</h2>
        <p className="text-sm text-[#86868b]">Ein Text für alle: Die Platzhalter werden für jede Person ausgefüllt, am Ende gibt es eine PDF mit einem Brief je Mitarbeiter. Platzhalter: {PLATZHALTER.map((p) => `{{${p}}}`).join(' ')}</p>
        <div><label className="block text-sm text-[#86868b] mb-1">Betreff</label><input className={feld} value={betreff} onChange={(e) => setBetreff(e.target.value)} data-testid="serienbrief-betreff" /></div>
        <div><label className="block text-sm text-[#86868b] mb-1">Text</label><textarea rows={12} className={feld} value={text} onChange={(e) => setText(e.target.value)} data-testid="serienbrief-text" /></div>
        {tippfehler.length > 0 && <p className="text-sm text-red-700" data-testid="serienbrief-tippfehler">Unbekannter Platzhalter: {tippfehler.map((t) => `{{${t}}}`).join(', ')}</p>}
        {mitPasswort && <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="serienbrief-passwort-hinweis">Der Text enthält {'{{Passwort}}'}: Jeder gewählte Zugang bekommt beim Erstellen ein <strong>neues</strong> Startpasswort, das bisherige gilt danach nicht mehr. Das eigene Konto lässt sich hier nicht wählen.</p>}
      </div>

      <div className="rounded-2xl border border-black/10 bg-white p-4 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Empfänger</h3>
          {zugaenge && zugaenge.length > 0 && <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={alleAn} data-testid="serienbrief-alle" onChange={(e) => setAuswahl(Object.fromEntries(zugaenge.filter((z) => !(mitPasswort && z.ich)).map((z) => [z.id, e.target.checked])))} />Alle</label>}
        </div>
        {laedtFehler && <p className="text-sm text-red-700">{laedtFehler}</p>}
        {!zugaenge && !laedtFehler && <p className="text-sm text-[#86868b]">Lade …</p>}
        {zugaenge && zugaenge.length === 0 && <p className="text-sm text-[#86868b]">Noch keine Zugänge angelegt.</p>}
        <ul className="divide-y divide-black/5">
          {(zugaenge || []).map((z) => (
            <li key={z.id}>
              <label className="flex items-center gap-3 py-2 text-sm">
                <input type="checkbox" checked={!!auswahl[z.id] && !(mitPasswort && z.ich)} disabled={mitPasswort && z.ich} data-testid={`serienbrief-zeile-${z.id}`} onChange={(e) => setAuswahl((a) => ({ ...a, [z.id]: e.target.checked }))} />
                <span className="font-medium">{z.name || '(ohne Namen)'}</span>
                <span className="text-[#86868b]">{anzeigeKennung(z.email)} · {z.rolle}{z.ich ? ' · du' : ''}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>

      {neue.length > 0 && (
        <div className="rounded-2xl border border-black/10 bg-white p-4 space-y-2" data-testid="serienbrief-ohne-zugang">
          <h3 className="font-semibold">Mitarbeiter ohne Zugang</h3>
          <p className="text-sm text-[#86868b]">
            {mitPasswort ? 'Für die gewählten Mitarbeiter wird beim Erstellen ein Zugang mit der Rolle Mitarbeiter angelegt (Benutzername aus Vor- und Nachname, sonst die E-Mail) und das Startpasswort in den Brief eingesetzt.' : 'Zugänge lassen sich nur anlegen, wenn im Text {{Passwort}} steht.'}
          </p>
          <ul className="divide-y divide-black/5">
            {neue.map((e) => (
              <li key={e.id}>
                <label className="flex items-center gap-3 py-2 text-sm">
                  <input type="checkbox" checked={!!auswahlNeu[e.id] && mitPasswort} disabled={!mitPasswort} data-testid={`serienbrief-neu-${e.id}`} onChange={(ev) => setAuswahlNeu((a) => ({ ...a, [e.id]: ev.target.checked }))} />
                  <span className="font-medium">{mitarbeiterName(e)}</span>
                  <span className="text-[#86868b]">{e.email || 'ohne E-Mail'} · noch kein Zugang</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-2xl border border-black/10 bg-[#f5f5f7] p-4 space-y-1">
        <h3 className="font-semibold">Vorschau{vorschauZugang ? ` für ${vorschauZugang.name}` : ' (Beispiel)'}</h3>
        <p className="text-sm font-semibold">{fuelle(betreff, werteFuer(vorschauZugang, ''))}</p>
        <pre className="whitespace-pre-wrap text-sm font-sans" data-testid="serienbrief-vorschau">{vorschau}</pre>
      </div>

      <button type="button" onClick={() => void erstellen()} disabled={busy} className="rounded-xl bg-[#e8590c] px-5 py-3 text-sm font-semibold text-white disabled:opacity-60" data-testid="serienbrief-erstellen">{busy ? 'Briefe werden erstellt …' : `Briefe als PDF erstellen${gewaehlt.length + gewaehltNeu.length ? ` (${gewaehlt.length + gewaehltNeu.length})` : ''}`}</button>
      {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`rounded-xl border p-3 text-sm ${meldung.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`} data-testid="serienbrief-meldung">{meldung.text}</p>}
    </section>
  )
}
