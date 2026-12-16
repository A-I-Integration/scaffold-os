'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import AbsenderWahl from '@/components/AbsenderWahl';
import { absenderFeld } from '@/lib/mail-absender-wahl';
import { erzeugeMaterialAngebotPdf, standardGueltigBis } from '@/lib/materialangebot-pdf'
import type { VerkaufPosition } from '@/lib/materialverkauf'
import { stelleLayoutSicher } from '@/lib/dokument-layout-client'
import { felderNachWechsel, type PanelQuelle } from '@/lib/angebot-panel-felder'
import { generateAbPdf } from '@/lib/ab-pdf'
import { abMailEntwurf } from '@/lib/freies-angebot'
import { abArt, vorlageFuer, waehleArt } from '@/lib/belegvorlage-maker'
import { dataUriMitAgb, dokumentBlob, speichereDokument } from '@/lib/dokument-layout-pdf'

export interface AngebotVerkauf {
  id?: string
  nummer: string
  status: 'entwurf' | 'abrechnung' | 'abgerechnet'
  customer_name: string
  customer_address: string | null
  ansprechpartner: string | null
  verkaufsdatum: string
  tax_rate: number | string
  bemerkung: string | null
  positions: VerkaufPosition[] | null
  lieferzeit?: string | null
  hinweise?: string | null
}

/** Reiter „Angebote“ im Materialverkauf: Angebot als PDF aus den Positionen und Preisen des Verkaufs. */
export default function MaterialAngebotPanel({ verkauf, kunde, onGesendet, auftrag = false }: { verkauf: AngebotVerkauf; /** Auftragsfall (Kunde hat angenommen): zeigt den Versand der Aufbau- und Verwendungsanleitung */ auftrag?: boolean; kunde: { id: string; email: string | null }; /** nach erfolgreichem Mailversand (z. B. Herstellerverkauf: Stand „versendet“ setzen) */ onGesendet?: () => void }) {
  const heute = new Date().toISOString().slice(0, 10)
  const [gueltigBis, setGueltigBis] = useState(standardGueltigBis(heute))
  const [firma, setFirma] = useState<Record<string, string | null> | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const positionen = verkauf.positions ?? []
  const [empfaenger, setEmpfaenger] = useState(kunde.email ?? '')
  const [betreff, setBetreff] = useState(`Angebot ${verkauf.nummer}`)
  const [text, setText] = useState('Guten Tag,\n\nanbei erhalten Sie unser Angebot.\n\nBei Fragen melden Sie sich gerne.\n\nMit freundlichen Grüßen')
  // Datenblätter (PDF), die mit dem Angebot an den Kunden gehen; sie werden nicht gespeichert und müssen vor dem Senden gewählt werden
  const [blaetter, setBlaetter] = useState<{ name: string; content: string; groesse: number }[]>([])
  const blattWaehlen = async (dateien: FileList | null) => {
    if (!dateien) return
    const neu: { name: string; content: string; groesse: number }[] = []
    for (const d of Array.from(dateien)) {
      if (!/\.pdf$/i.test(d.name)) { setMeldung({ ok: false, text: `„${d.name}“ ist keine PDF-Datei.` }); continue }
      const bytes = new Uint8Array(await d.arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      neu.push({ name: d.name, content: btoa(bin), groesse: d.size })
    }
    setBlaetter((l) => [...l, ...neu].slice(0, 8))
  }
  // Datenblätter-Ablage: einmal hochladen, hier auswählen; sie gehen als Download-Links in der Mail mit
  type Ablage = { id: string; bezeichnung: string; file_name: string; groesse_bytes: number | null; url: string; art?: 'datenblatt' | 'anleitung' }
  const [ablage, setAblage] = useState<Ablage[]>([])
  const [gewaehlt, setGewaehlt] = useState<string[]>([])
  const [gewaehltAnl, setGewaehltAnl] = useState<string[]>([])
  const [ablageFehler, setAblageFehler] = useState<string | null>(null)
  const [ablageLaeuft, setAblageLaeuft] = useState(false)
  const ablageLaden = async () => {
    try {
      const r = await fetch('/api/datenblaetter'); const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.error || 'Datenblätter konnten nicht geladen werden.')
      setAblage(j.datenblaetter ?? []); setAblageFehler(null)
    } catch (e) { setAblageFehler(e instanceof Error ? e.message : 'Datenblätter konnten nicht geladen werden.') }
  }
  useEffect(() => { void ablageLaden() }, [])
  const ablageHochladen = async (dateien: FileList | null, art: 'datenblatt' | 'anleitung' = 'datenblatt') => {
    if (!dateien || !dateien.length) return
    setAblageLaeuft(true); setAblageFehler(null)
    try {
      for (const d of Array.from(dateien)) {
        if (!/\.pdf$/i.test(d.name)) throw new Error(`„${d.name}“ ist keine PDF-Datei.`)
        if (d.size > 50 * 1024 * 1024) throw new Error(`„${d.name}“ ist größer als 50 MB.`)
        const post = async (b: Record<string, unknown>) => { const r = await fetch('/api/datenblaetter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok || !j.success) throw new Error(j.error || 'Fehler beim Hochladen.'); return j }
        const { path, token } = await post({ aktion: 'upload-url', file_name: d.name, size: d.size })
        const { error } = await createClient().storage.from('datenblaetter').uploadToSignedUrl(path, token, d, { contentType: 'application/pdf' })
        if (error) throw new Error(`„${d.name}“ konnte nicht hochgeladen werden: ${error.message}`)
        await post({ aktion: 'eintragen', path, file_name: d.name, size: d.size, bezeichnung: d.name.replace(/\.pdf$/i, ''), art })
      }
    } catch (e) { setAblageFehler(e instanceof Error ? e.message : 'Hochladen fehlgeschlagen.') }
    finally { setAblageLaeuft(false); void ablageLaden() }
  }
  const datenblaetter = ablage.filter((b) => b.art !== 'anleitung')
  const anleitungen = ablage.filter((b) => b.art === 'anleitung')
  const ablageLoeschen = async (b: Ablage) => {
    if (!window.confirm(`„${b.bezeichnung}“ aus der Ablage löschen? Bereits versendete Links funktionieren danach nicht mehr.`)) return
    const r = await fetch(`/api/datenblaetter?id=${b.id}`, { method: 'DELETE' }); const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setAblageFehler(j.error || 'Löschen fehlgeschlagen.'); return }
    setGewaehlt((g) => g.filter((x) => x !== b.id)); setGewaehltAnl((g) => g.filter((x) => x !== b.id)); void ablageLaden()
  }
  const [sendet, setSendet] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  // Kunde oder Verkauf gewechselt: Empfänger und Betreff folgen (sonst bliebe die Adresse des vorigen Kunden stehen)
  const quelle: PanelQuelle = { kundeId: kunde.id, kundeEmail: kunde.email, nummer: verkauf.nummer }
  const [vorherQuelle, setVorherQuelle] = useState<PanelQuelle>(quelle)
  const neu = felderNachWechsel(vorherQuelle, quelle, { empfaenger, betreff })
  if (neu) { setVorherQuelle(quelle); setEmpfaenger(neu.empfaenger); setBetreff(neu.betreff); setMeldung(null) }

  useEffect(() => {
    fetch('/api/company').then((r) => r.json()).then((j) => setFirma(j.company ?? null)).catch(() => setFirma(null))
  }, [])

  const baue = () => erzeugeMaterialAngebotPdf({
    nummer: verkauf.nummer, datum: heute, gueltigBis, kundeName: verkauf.customer_name, kundeAdresse: verkauf.customer_address,
    ansprechpartner: verkauf.ansprechpartner, taxRate: Number(verkauf.tax_rate), positions: positionen, bemerkung: verkauf.bemerkung, lieferzeit: verkauf.lieferzeit, hinweise: verkauf.hinweise, firma,
  })

  const senden = async () => {
    setMeldung(null)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empfaenger.trim())) { setMeldung({ ok: false, text: 'Bitte eine gültige Empfänger-Adresse eingeben.' }); return }
    if (!window.confirm(`Angebot ${verkauf.nummer} jetzt an ${empfaenger.trim()} senden?`)) return
    setSendet(true)
    try {
      await stelleLayoutSicher()
      const pdfBase64 = (await dataUriMitAgb(baue().output('datauristring'), 'angebot')).split(',')[1]
      const res = await fetch(`/api/kunden/${kunde.id}/mail`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: empfaenger.trim(), subject: betreff.trim(), text, pdfBase64, pdfName: `Angebot_${verkauf.nummer}.pdf`, materialAngebot: true, zweck: 'angebot', zusatzAnhaenge: blaetter.map((b) => ({ name: b.name, content: b.content })), datenblattLinks: ablage.filter((b) => b.art !== 'anleitung' && gewaehlt.includes(b.id)).map((b) => ({ name: b.bezeichnung, url: b.url })), ...absenderFeld('angebot') }),
      })
      const j = await res.json().catch(() => ({}))
      if (!j.success) throw new Error(j.error || 'Senden fehlgeschlagen')
      onGesendet?.()
      setMeldung({ ok: true, text: j.protokolliert === false ? `Angebot an ${empfaenger.trim()} gesendet, konnte aber nicht im Mail-Verlauf gespeichert werden.` : `Angebot an ${empfaenger.trim()} gesendet. Es steht im Mail-Verlauf des Kunden.` })
    } catch (e) {
      setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Senden fehlgeschlagen' })
    } finally { setSendet(false) }
  }

  // Auftragsfall: Aufbau- und Verwendungsanleitung als Download-Links an den Kunden
  const [anlSendet, setAnlSendet] = useState(false)
  const [anlMeldung, setAnlMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const anleitungSenden = async () => {
    setAnlMeldung(null)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empfaenger.trim())) { setAnlMeldung({ ok: false, text: 'Bitte oben unter „Per E-Mail senden“ eine gültige Empfänger-Adresse eingeben.' }); return }
    if (!window.confirm(`Aufbau- und Verwendungsanleitung jetzt an ${empfaenger.trim()} senden?`)) return
    setAnlSendet(true)
    try {
      const res = await fetch(`/api/kunden/${kunde.id}/mail`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: empfaenger.trim(), subject: `Aufbau- und Verwendungsanleitung zu ${verkauf.nummer}`, text: 'Guten Tag,\n\nvielen Dank für Ihren Auftrag. Anbei erhalten Sie die Aufbau- und Verwendungsanleitung zu Ihrem Gerüst.\n\nBei Fragen melden Sie sich gerne.\n\nMit freundlichen Grüßen', materialAngebot: true, zweck: 'angebot', datenblattTitel: 'anleitung', datenblattLinks: ablage.filter((b) => b.art === 'anleitung' && gewaehltAnl.includes(b.id)).map((b) => ({ name: b.bezeichnung, url: b.url })), ...absenderFeld('angebot') }),
      })
      const j = await res.json().catch(() => ({}))
      if (!j.success) throw new Error(j.error || 'Senden fehlgeschlagen')
      setAnlMeldung({ ok: true, text: `Anleitung an ${empfaenger.trim()} gesendet.` })
    } catch (e) {
      setAnlMeldung({ ok: false, text: e instanceof Error ? e.message : 'Senden fehlgeschlagen' })
    } finally { setAnlSendet(false) }
  }

  // Auftragsbestätigung (Auftragsfall): Nummer vom Server, PDF mit der Belegvorlage, Versand auf ausdrücklichen Klick
  const [abSendet, setAbSendet] = useState(false)
  const [abMeldung, setAbMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const baueAb = async (): Promise<{ doc: ReturnType<typeof generateAbPdf>; nr: string }> => {
    if (!verkauf.id) throw new Error('Bitte zuerst den Verkauf speichern.')
    const r = await fetch('/api/materialverkauf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'ab_nummer', id: verkauf.id }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) throw new Error(j.error || 'Die Nummer der Auftragsbestätigung konnte nicht vergeben werden.')
    await stelleLayoutSicher()
    const f = firma || {}
    const satz = Number(verkauf.tax_rate)
    const pos = positionen.map((p) => ({ beschreibung: p.bezeichnung, menge: p.menge, einheit: p.einheit, einzelpreisEur: p.einzelpreis, gesamtpreisEur: p.alternativ ? 0 : Math.round(p.menge * p.einzelpreis * 100) / 100, ...(p.alternativ ? { eventual: true } : {}) }))
    const nettoEur = Math.round(pos.filter((p) => !(p as { eventual?: boolean }).eventual).reduce((s, p) => s + p.gesamtpreisEur, 0) * 100) / 100
    const ustEur = Math.round(nettoEur * satz) / 100
    const doc = generateAbPdf({
      abNummer: j.ab_nummer, bestellnummer: null, kundenNr: null, objekt: null, datum: heute, kundenname: verkauf.customer_name, ansprechpartner: verkauf.ansprechpartner,
      kundenadresse: (verkauf.customer_address || '').split('\n').map((x) => x.trim()).filter(Boolean),
      positionen: pos, nettoEur, ustSatz: satz, ustEur, bruttoEur: Math.round((nettoEur + ustEur) * 100) / 100, zahlungsziel: null, rechnungen: [], firma: f, vorlage: vorlageFuer(waehleArt(abArt(''), f), f),
    })
    return { doc, nr: j.ab_nummer as string }
  }
  // Angehakte Anleitungen gehen immer mit der Auftragsbestätigung raus: neu abgelegte Anleitungen sind zunächst angehakt
  const [anlVorbelegt, setAnlVorbelegt] = useState<string[]>([])
  useEffect(() => {
    const neu = anleitungen.map((b) => b.id).filter((x) => !anlVorbelegt.includes(x))
    if (neu.length === 0) return
    setAnlVorbelegt((v) => [...v, ...neu])
    setGewaehltAnl((g) => [...g, ...neu])
  }, [anleitungen, anlVorbelegt])
  const abSenden = async () => {
    setAbMeldung(null)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empfaenger.trim())) { setAbMeldung({ ok: false, text: 'Bitte oben unter „Per E-Mail senden“ eine gültige Empfänger-Adresse eingeben.' }); return }
    if (!window.confirm(`Auftragsbestätigung jetzt an ${empfaenger.trim()} senden${gewaehltAnl.length ? ` (mit ${gewaehltAnl.length} Anleitung${gewaehltAnl.length === 1 ? '' : 'en'})` : ''}?`)) return
    setAbSendet(true)
    try {
      const { doc, nr } = await baueAb()
      const m = abMailEntwurf({ abNummer: nr, objekt: null, ansprechpartner: verkauf.ansprechpartner })
      const pdfBase64 = (await dataUriMitAgb(doc.output('datauristring'), 'auftragsbestaetigung')).split(',')[1]
      const res = await fetch(`/api/kunden/${kunde.id}/mail`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: empfaenger.trim(), subject: m.betreff, text: m.nachricht, pdfBase64, pdfName: `Auftragsbestaetigung_${nr}.pdf`, zweck: 'angebot', materialAngebot: true, datenblattTitel: 'anleitung', datenblattLinks: ablage.filter((b) => b.art === 'anleitung' && gewaehltAnl.includes(b.id)).map((b) => ({ name: b.bezeichnung, url: b.url })), ...absenderFeld('angebot') }) })
      const j = await res.json().catch(() => ({}))
      if (!j.success) throw new Error(j.error || 'Senden fehlgeschlagen')
      setAbMeldung({ ok: true, text: `Auftragsbestätigung ${nr} an ${empfaenger.trim()} gesendet.` })
    } catch (e) { setAbMeldung({ ok: false, text: e instanceof Error ? e.message : 'Senden fehlgeschlagen' }) }
    finally { setAbSendet(false) }
  }
  const abLaden = async () => {
    setAbMeldung(null)
    try { const { doc, nr } = await baueAb(); await speichereDokument(doc, 'auftragsbestaetigung', `Auftragsbestaetigung-${nr}.pdf`) }
    catch (e) { setAbMeldung({ ok: false, text: e instanceof Error ? e.message : 'Die Auftragsbestätigung konnte nicht erstellt werden.' }) }
  }

  // Vorschau: dasselbe PDF, das auch gesendet oder heruntergeladen wird, in einem Fenster ansehen
  const [vorschau, setVorschau] = useState<string | null>(null)
  const [vorschauLaedt, setVorschauLaedt] = useState(false)
  const schliesseVorschau = () => setVorschau((alt) => { if (alt) URL.revokeObjectURL(alt); return null })
  const ansehen = async () => {
    setFehler(null); setVorschauLaedt(true)
    try {
      await stelleLayoutSicher()
      const blob = await dokumentBlob(baue(), 'angebot')
      setVorschau((alt) => { if (alt) URL.revokeObjectURL(alt); return URL.createObjectURL(blob) })
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Die Vorschau konnte nicht erstellt werden.')
    } finally { setVorschauLaedt(false) }
  }

  const laden = async () => {
    setFehler(null)
    try {
      await stelleLayoutSicher()
      await speichereDokument(baue(), 'angebot', `Angebot-${verkauf.nummer}.pdf`)
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Das Angebot konnte nicht erstellt werden.')
    }
  }

  return (
    <div className="bg-white border border-[#b8b8b8] p-4 space-y-3 max-w-xl" data-testid="mv-angebot">
      <h3 className="text-sm font-semibold text-[#1d1d1f]">Angebot zu {verkauf.nummer}</h3>
      <p className="text-xs text-[#86868b]">
        Das Angebot nutzt die Positionen und Preise dieses Materialverkaufs. Es bucht nichts aus dem Lager und erzeugt keine Rechnung.
        {verkauf.status === 'abgerechnet' ? ' Dieser Verkauf ist schon abgerechnet.' : ''}
      </p>
      {positionen.length === 0 && <p className="text-sm text-amber-800">Im Reiter „Materialverkauf“ zuerst Material und Preise eintragen und speichern.</p>}
      <label className="block text-xs text-[#86868b]">Gültig bis
        <input type="date" value={gueltigBis} onChange={(e) => setGueltigBis(e.target.value)} className="block mt-1 border border-[#b8b8b8] px-2 py-1 text-sm" />
      </label>
      {fehler && <p className="text-sm text-red-700">{fehler}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={ansehen} disabled={positionen.length === 0 || !gueltigBis || vorschauLaedt} className="px-3 py-1.5 text-sm border border-[#b8b8b8] bg-white disabled:opacity-50" data-testid="mv-angebot-vorschau">{vorschauLaedt ? 'Vorschau wird erstellt …' : 'Angebot ansehen (Vorschau)'}</button>
        <button type="button" onClick={laden} disabled={positionen.length === 0 || !gueltigBis} className="px-3 py-1.5 text-sm text-white bg-[#e8590c] disabled:opacity-50" data-testid="mv-angebot-pdf">Angebot als PDF herunterladen</button>
      </div>

      <div className="border-t border-black/10 pt-3 space-y-2">
        <h4 className="text-sm font-semibold text-[#1d1d1f]">Per E-Mail senden</h4>
        <input value={empfaenger} onChange={(e) => setEmpfaenger(e.target.value)} placeholder="E-Mail des Kunden" aria-label="Empfänger" className="w-full border border-[#b8b8b8] px-2 py-1 text-sm" />
        <input value={betreff} onChange={(e) => setBetreff(e.target.value)} aria-label="Betreff" className="w-full border border-[#b8b8b8] px-2 py-1 text-sm" />
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} aria-label="Nachricht" className="w-full border border-[#b8b8b8] px-2 py-1 text-sm" />
        <div className="space-y-1 border border-[#d2d2d7] p-2" data-testid="mv-datenblatt-ablage">
          <p className="text-sm font-medium">Datenblätter aus der Ablage (als Download-Link in der Mail)</p>
          {datenblaetter.length === 0 && !ablageFehler && <p className="text-xs text-[#86868b]">Noch keine Datenblätter abgelegt. Mit „PDFs in die Ablage hochladen“ einmal einspielen.</p>}
          {datenblaetter.map((b) => (
            <div key={b.id} className="flex items-center gap-2 text-sm">
              <label className="flex items-center gap-1.5 flex-1 min-w-0"><input type="checkbox" checked={gewaehlt.includes(b.id)} onChange={(e) => setGewaehlt((g) => e.target.checked ? [...g, b.id] : g.filter((x) => x !== b.id))} /><span className="truncate">{b.bezeichnung}</span>{b.groesse_bytes ? <span className="text-xs text-[#86868b] whitespace-nowrap">{(b.groesse_bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB</span> : null}</label>
              <a href={b.url} target="_blank" rel="noreferrer" className="text-xs underline">ansehen</a>
              <button type="button" className="text-xs underline" onClick={() => void ablageLoeschen(b)}>löschen</button>
            </div>
          ))}
          <label className="inline-block px-3 py-1.5 text-sm border border-[#b8b8b8] bg-white cursor-pointer">
            {ablageLaeuft ? 'Lädt hoch …' : 'PDFs in die Ablage hochladen'}
            <input type="file" accept="application/pdf,.pdf" multiple disabled={ablageLaeuft} className="sr-only" aria-label="Datenblätter in die Ablage hochladen" onChange={(e) => { void ablageHochladen(e.target.files); e.target.value = '' }} />
          </label>
          {ablageFehler && <p className="text-xs text-red-700" role="alert">{ablageFehler}</p>}
        </div>
        <div className="space-y-1" data-testid="mv-datenblaetter">
          <label className="inline-block px-3 py-1.5 text-sm border border-[#b8b8b8] bg-white cursor-pointer">
            Einzelne PDF direkt anhängen (nur kleine Dateien)
            <input type="file" accept="application/pdf,.pdf" multiple className="sr-only" aria-label="Datenblätter als PDF auswählen" onChange={(e) => { void blattWaehlen(e.target.files); e.target.value = '' }} />
          </label>
          {blaetter.map((b, i) => <p key={`${b.name}-${i}`} className="text-xs text-[#1d1d1f]">{b.name} ({(b.groesse / 1024 / 1024).toFixed(1).replace('.', ',')} MB) <button type="button" className="underline ml-2" onClick={() => setBlaetter((l) => l.filter((_, j) => j !== i))}>entfernen</button></p>)}
          <p className="text-xs text-[#86868b]">Die Datenblätter gehen als weitere Anhänge mit dem Angebot an den Kunden (höchstens 8 Dateien, zusammen ca. 10 MB).</p>
        </div>
        <AbsenderWahl zweck="angebot" className="max-w-sm" />
        {meldung && <p role="status" className={`text-sm ${meldung.ok ? 'text-green-800' : 'text-red-700'}`}>{meldung.text}</p>}
        <button type="button" onClick={senden} disabled={sendet || positionen.length === 0 || !gueltigBis || !betreff.trim() || !text.trim()} className="px-3 py-1.5 text-sm text-white bg-slate-800 disabled:opacity-50" data-testid="mv-angebot-mail">{sendet ? 'Sendet …' : 'Angebot per E-Mail senden'}</button>
        <button type="button" onClick={ansehen} disabled={positionen.length === 0 || !gueltigBis || vorschauLaedt} className="ml-2 px-3 py-1.5 text-sm border border-[#b8b8b8] bg-white disabled:opacity-50" data-testid="mv-angebot-vorschau-mail">Vorschau vor dem Senden</button>
      </div>
      {auftrag && (
        <div className="border-t border-black/10 pt-3 space-y-2" data-testid="mv-auftrag-anleitung">
          <h4 className="text-sm font-semibold text-[#1d1d1f]">Auftragsbestätigung</h4>
          <p className="text-xs text-[#86868b]">Der Kunde hat angenommen. Die Auftragsbestätigung geht als PDF an die Adresse oben unter „Per E-Mail senden“. Die unten angehakten Aufbau- und Verwendungsanleitungen gehen als Download-Link automatisch mit.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={abSenden} disabled={abSendet || positionen.length === 0} className="px-3 py-1.5 text-sm text-white bg-slate-800 disabled:opacity-50" data-testid="mv-ab-senden">{abSendet ? 'Sendet …' : 'Auftragsbestätigung per E-Mail senden'}</button>
            <button type="button" onClick={abLaden} disabled={abSendet || positionen.length === 0} className="px-3 py-1.5 text-sm border border-[#b8b8b8] bg-white disabled:opacity-50" data-testid="mv-ab-pdf">Auftragsbestätigung als PDF</button>
          </div>
          {abMeldung && <p role="status" className={`text-sm ${abMeldung.ok ? 'text-green-800' : 'text-red-700'}`}>{abMeldung.text}</p>}
        </div>
      )}
      {auftrag && (
        <div className="border-t border-black/10 pt-3 space-y-2">
          <h4 className="text-sm font-semibold text-[#1d1d1f]">Auftrag: Aufbau- und Verwendungsanleitung senden</h4>
          <p className="text-xs text-[#86868b]">Der Kunde hat angenommen. Die Anleitungen gehen als Download-Links in der Mail an die Adresse oben unter „Per E-Mail senden“.</p>
          {anleitungen.length === 0 && !ablageFehler && <p className="text-xs text-[#86868b]">Noch keine Anleitungen abgelegt. Mit „Anleitungen in die Ablage hochladen“ einmal einspielen.</p>}
          {anleitungen.map((b) => (
            <div key={b.id} className="flex items-center gap-2 text-sm">
              <label className="flex items-center gap-1.5 flex-1 min-w-0"><input type="checkbox" checked={gewaehltAnl.includes(b.id)} onChange={(e) => setGewaehltAnl((g) => e.target.checked ? [...g, b.id] : g.filter((x) => x !== b.id))} /><span className="truncate">{b.bezeichnung}</span></label>
              <a href={b.url} target="_blank" rel="noreferrer" className="text-xs underline">ansehen</a>
              <button type="button" className="text-xs underline" onClick={() => void ablageLoeschen(b)}>löschen</button>
            </div>
          ))}
          <label className="inline-block px-3 py-1.5 text-sm border border-[#b8b8b8] bg-white cursor-pointer">
            {ablageLaeuft ? 'Lädt hoch …' : 'Anleitungen in die Ablage hochladen'}
            <input type="file" accept="application/pdf,.pdf" multiple disabled={ablageLaeuft} className="sr-only" aria-label="Aufbau- und Verwendungsanleitungen in die Ablage hochladen" data-testid="mv-anleitung-upload" onChange={(e) => { void ablageHochladen(e.target.files, 'anleitung'); e.target.value = '' }} />
          </label>
          {anlMeldung && <p role="status" className={`text-sm ${anlMeldung.ok ? 'text-green-800' : 'text-red-700'}`}>{anlMeldung.text}</p>}
          <div>
            <button type="button" onClick={anleitungSenden} disabled={anlSendet || gewaehltAnl.length === 0} className="px-3 py-1.5 text-sm text-white bg-slate-800 disabled:opacity-50" data-testid="mv-anleitung-senden">{anlSendet ? 'Wird gesendet …' : 'Anleitung per E-Mail senden'}</button>
          </div>
        </div>
      )}
      {vorschau && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-label="Angebot ansehen" data-testid="mv-angebot-vorschau-fenster">
          <div className="flex h-full max-h-full w-full max-w-[1000px] flex-col overflow-hidden rounded-xl bg-white">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-2">
              <span className="text-sm font-semibold text-slate-900">Angebot {verkauf.nummer} – Vorschau</span>
              <button type="button" onClick={schliesseVorschau} className="rounded px-2 py-1 text-sm hover:bg-slate-100" aria-label="Schließen" data-testid="mv-angebot-vorschau-schliessen">Schließen ✕</button>
            </div>
            <iframe src={vorschau} title="Angebot" className="min-h-0 w-full flex-1" />
          </div>
        </div>
      )}
    </div>
  )
}
