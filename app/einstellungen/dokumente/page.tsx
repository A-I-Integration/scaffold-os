'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import BelegvorlagenEinstellungen from '@/components/BelegvorlagenEinstellungen'
import { generateInvoicePDF, type Invoice } from '@/lib/invoice-pdf'
import { DOKUMENT_ART_LABEL, DOKUMENT_ARTEN, LIMITS, STANDARD_LAYOUT, normalisiereLayout, pflichtHinweise, type DokumentLayout } from '@/lib/dokument-layout'
import { dokumentBlob, holeAktivesLayout, setzeAktivesLayout, type LogoAsset } from '@/lib/dokument-layout-pdf'
import { ladeDokumentLayout } from '@/lib/dokument-layout-client'

// ============================================================
// SCAFFOLD OS – Dokumenten-Maker (Einstellungen, nur Admin)
// Die Firma stellt ihr Briefpapier ein: Logo, Farbe, Kopf, Fußzeile, AGB-Rückseite (Text oder PDF). Die Vorschau zeigt eine Beispielrechnung
// mit dem aktuellen, noch nicht gespeicherten Stand. Beim Verlassen der Seite wird wieder das gespeicherte Layout aktiv.
// ============================================================

const feld = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'
const knopf = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50'
const primaer = 'rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900 disabled:opacity-50'

const beispiel = (firma: Record<string, any>): Invoice => ({
  id: 'vorschau', invoice_number: 'RE-2026-0001', project_id: null, customer_name: 'Beispiel Bau GmbH', customer_address: 'Musterstraße 1\n12345 Musterstadt',
  positions: [
    { bezeichnung: 'Fassadengerüst Stellen, Vorhalten 4 Wochen', menge: 420, einheit: 'm²', einzelpreis: 9.5 },
    { bezeichnung: 'Gerüst Abbauen', menge: 420, einheit: 'm²', einzelpreis: 3.2 },
  ],
  net_amount: 5334, tax_rate: 19, tax_amount: 1013.46, gross_amount: 6347.46, status: 'offen', invoice_date: '2026-12-04', due_date: '2026-12-18', notes: null, created_at: '2026-12-04T08:00:00Z',
  invoice_type: 'standard', company_snapshot: firma, customer_number: '10001', projektnummer: 'P-0001',
})

const alsBase64 = (f: File) => new Promise<string>((ok, fehler) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => fehler(r.error); r.readAsDataURL(f) })
const logoAsset = (dataUrl: string, typ: string) => new Promise<LogoAsset>((ok, fehler) => { const i = new Image(); i.onload = () => ok({ dataUrl, format: typ === 'image/png' ? 'PNG' : 'JPEG', breite: i.naturalWidth, hoehe: i.naturalHeight }); i.onerror = () => fehler(new Error('Das Bild ist nicht lesbar.')); i.src = dataUrl })

export default function DokumenteMaker() {
  const [layout, setLayout] = useState<DokumentLayout>(STANDARD_LAYOUT)
  const [logo, setLogo] = useState<LogoAsset | null>(null)
  const [agbPdf, setAgbPdf] = useState<ArrayBuffer | null>(null)
  const [firma, setFirma] = useState<Record<string, any>>({})
  const [eingerichtet, setEingerichtet] = useState(false)
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState('')
  const [warnung, setWarnung] = useState('')
  const [speichert, setSpeichert] = useState(false)
  const [vorschauUrl, setVorschauUrl] = useState('')
  const [geladen, setGeladen] = useState(false)
  const aenderung = useRef(0)

  // Laden: Firmendaten (für Vorschau und Hinweise) und gespeichertes Layout
  useEffect(() => {
    let weg = false
    ;(async () => {
      try {
        const [c, l] = await Promise.all([fetch('/api/company', { cache: 'no-store' }).then((r) => r.json()), fetch('/api/dokument-layout', { cache: 'no-store' }).then((r) => r.json())])
        if (weg) return
        if (c?.success && c.company) setFirma(c.company)
        if (l?.warnung) setWarnung(l.warnung)
        await ladeDokumentLayout()
        const a = holeAktivesLayout()
        if (a) { setLayout(a.layout); setLogo(a.logo); setAgbPdf(a.agbPdf); setEingerichtet(true) }
      } catch { setFehler('Die Einstellungen konnten nicht geladen werden.') } finally { if (!weg) setGeladen(true) }
    })()
    return () => { weg = true; void ladeDokumentLayout() } // beim Verlassen: gespeicherten Stand wieder aktivieren
  }, [])

  // Live-Vorschau: aktuellen Entwurf aktivieren, Beispielrechnung erzeugen
  useEffect(() => {
    if (!geladen) return
    const nr = ++aenderung.current
    const t = setTimeout(async () => {
      try {
        setzeAktivesLayout({ layout: normalisiereLayout(layout), logo, agbPdf })
        const blob = await dokumentBlob(generateInvoicePDF(beispiel({ ...firma, ...(firma.company_name ? {} : { company_name: 'Ihre Firma GmbH' }) })), 'rechnung')
        if (nr !== aenderung.current) return
        setVorschauUrl((alt) => { if (alt) URL.revokeObjectURL(alt); return URL.createObjectURL(blob) })
      } catch { /* Vorschau nicht möglich: Formular bleibt bedienbar */ }
    }, 400)
    return () => clearTimeout(t)
  }, [layout, logo, agbPdf, firma, geladen])

  const set = <K extends keyof DokumentLayout>(k: K, v: Partial<DokumentLayout[K]> | DokumentLayout[K]) =>
    setLayout((l) => ({ ...l, [k]: typeof v === 'object' && v !== null && !Array.isArray(v) ? { ...(l[k] as object), ...(v as object) } : v } as DokumentLayout))

  async function hochladen(art: 'logo' | 'agb', datei: File | undefined) {
    if (!datei) return
    setFehler(''); setMeldung('')
    const grenze = art === 'logo' ? LIMITS.logoBytes : LIMITS.agbPdfBytes
    if (datei.size > grenze) { setFehler(`Die Datei ist zu groß (höchstens ${Math.round(grenze / 1_000_000)} MB).`); return }
    try {
      const daten = await alsBase64(datei)
      const j = await (await fetch('/api/dokument-layout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ art, dateiname: datei.name, daten }) })).json()
      if (!j.success) { setFehler(j.error || 'Hochladen fehlgeschlagen.'); return }
      if (art === 'logo') { setLogo(await logoAsset(daten, datei.type)); set('logo', { pfad: j.pfad }) }
      else { setAgbPdf(await datei.arrayBuffer()); set('agb', { pdfPfad: j.pfad, modus: 'pdf' }) }
      setMeldung('Datei hochgeladen. Mit „Speichern" wird sie für alle Dokumente übernommen.')
    } catch { setFehler('Hochladen fehlgeschlagen.') }
  }

  async function speichern() {
    setSpeichert(true); setFehler(''); setMeldung('')
    try {
      const j = await (await fetch('/api/dokument-layout', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ layout }) })).json()
      if (!j.success) { setFehler(j.error || 'Speichern fehlgeschlagen.'); return }
      setLayout(j.layout); setEingerichtet(true); await ladeDokumentLayout(); setMeldung('Gespeichert. Rechnungen und Angebote verwenden ab sofort dieses Layout.')
    } catch { setFehler('Speichern fehlgeschlagen.') } finally { setSpeichert(false) }
  }

  const hinweise = pflichtHinweise(layout, firma)
  const firmaFehlt = !firma.company_name || !firma.street || !firma.city
  return (
    <main className="mx-auto max-w-6xl p-4">
      <h1 className="mb-1 text-2xl font-semibold">Dokumente</h1>
      <p className="mb-4 text-sm text-slate-600">Briefpapier für Rechnung und Angebot: Logo, Farbe, Kopf, Fußzeile und AGB-Rückseite. Die Firmendaten stehen unter <Link href="/einstellungen" className="underline">Einstellungen</Link>.</p>
      {warnung && <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">{warnung}</div>}
      {!eingerichtet && <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">Solange du nichts speicherst, behalten alle Dokumente ihr bisheriges Aussehen.</div>}
      {firmaFehlt && <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">Firmenname und Anschrift fehlen noch in den Einstellungen. Sie erscheinen im Kopf und in der Fußzeile.</div>}
      {fehler && <div role="alert" className="mb-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{fehler}</div>}
      {meldung && <div role="status" className="mb-3 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{meldung}</div>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="maker-kopf">
            <h2 className="mb-3 font-semibold">Kopf und Logo</h2>
            <div className="grid gap-3 sm:grid-cols-2 text-sm">
              <div className="sm:col-span-2">
                <label className="block">Logo (PNG oder JPEG, höchstens 1 MB)<input type="file" accept="image/png,image/jpeg" className={feld} onChange={(e) => hochladen('logo', e.target.files?.[0])} data-testid="logo-upload" /></label>
                {logo && <button type="button" className={`${knopf} mt-2`} onClick={() => { setLogo(null); set('logo', { pfad: null }) }}>Logo entfernen</button>}
              </div>
              <label>Logo-Position<select className={feld} value={layout.logo.position} onChange={(e) => set('logo', { position: e.target.value as DokumentLayout['logo']['position'] })}><option value="links">links</option><option value="mitte">Mitte</option><option value="rechts">rechts</option></select></label>
              <label>Logo-Höhe: {layout.logo.hoeheMm} mm<input type="range" min={LIMITS.hoeheMin} max={LIMITS.hoeheMax} value={layout.logo.hoeheMm} onChange={(e) => set('logo', { hoeheMm: Number(e.target.value) })} className="w-full" /></label>
              <div data-testid="logo-fuer"><span className="block">Logo verwenden auf</span>{(['rechnung', 'angebot', 'auftragsbestaetigung'] as const).map((a) => <label key={a} className="mr-4 inline-flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={layout.logo.fuer[a]} onChange={(e) => set('logo', { fuer: { ...layout.logo.fuer, [a]: e.target.checked } })} />{DOKUMENT_ART_LABEL[a]}</label>)}</div>
              <label>Akzentfarbe<div className="flex gap-2"><input type="color" value={layout.farbe} onChange={(e) => set('farbe', e.target.value)} className="h-10 w-14 rounded border border-slate-300" aria-label="Akzentfarbe" /><input className={feld} value={layout.farbe} onChange={(e) => set('farbe', e.target.value)} maxLength={7} /></div></label>
              <label>Kopf-Stil<select className={feld} value={layout.kopf.variante} onChange={(e) => set('kopf', { variante: e.target.value as DokumentLayout['kopf']['variante'] })}><option value="briefbogen">Briefbogen (Logo oben, Anschrift, dreispaltige Fußzeile)</option><option value="band">Farbband</option><option value="schlicht">Schlicht (Linie)</option></select></label>
              <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" className="h-5 w-5" checked={layout.kopf.firmennameZeigen} onChange={(e) => set('kopf', { firmennameZeigen: e.target.checked })} />Firmenname im Kopf zeigen</label>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="maker-fuss">
            <h2 className="mb-3 font-semibold">Fußzeile</h2>
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              {([['adresse', 'Firmenname und Anschrift'], ['kontakt', 'Telefon, E-Mail, Webseite'], ['steuer', 'Steuer-Nr. und USt-IdNr.'], ['bank', 'Bankverbindung']] as const).map(([k, t]) => (
                <label key={k} className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={layout.fuss[k]} onChange={(e) => set('fuss', { [k]: e.target.checked } as Partial<DokumentLayout['fuss']>)} />{t}</label>
              ))}
              <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={layout.fuss.seitenzahl} onChange={(e) => set('fuss', { seitenzahl: e.target.checked })} />Seitenzahl</label>
              <label>Ausrichtung<select className={feld} value={layout.fuss.ausrichtung} onChange={(e) => set('fuss', { ausrichtung: e.target.value as DokumentLayout['fuss']['ausrichtung'] })}><option value="mitte">zentriert</option><option value="links">linksbündig</option></select></label>
              <label className="sm:col-span-2">Anordnung der Fußzeile<select className={feld} value={layout.fuss.anordnung} onChange={(e) => set('fuss', { anordnung: e.target.value as DokumentLayout['fuss']['anordnung'] })} data-testid="fuss-anordnung"><option value="standard">Standard</option><option value="register">Mit Registerzeile: Anschrift mit Handelsregister und Steuer-Nr., Kontakt mit Fax und weiterer Steuernummer, letzte Zeile mit Geschäftsführer und USt-IdNr.</option></select><span className="mt-1 block text-xs text-slate-600">Handelsregister, Geschäftsführer, Fax und die weitere Steuernummer trägst du unter Einstellungen → Firmenprofil ein. Dann ist kein eigener Text nötig.</span></label>
              <label className="sm:col-span-2">Eigener Text (z. B. Geschäftsführer, Handelsregister; bis zu 2 Zeilen)<textarea className={feld} rows={2} maxLength={LIMITS.fussText} value={layout.fuss.freitext} onChange={(e) => set('fuss', { freitext: e.target.value })} /></label>
            </div>
            {hinweise.length > 0 && <ul className="mt-3 space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs">{hinweise.map((h) => <li key={h}>{h}</li>)}</ul>}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="maker-mailsignatur">
            <h2 className="mb-3 font-semibold">E-Mail-Signatur (Mails an Kunden)</h2>
            <div className="space-y-3 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={layout.mailsignatur.an} onChange={(e) => set('mailsignatur', { an: e.target.checked })} />Signatur mit Logo unter Angebote, Rechnungen und Auftragsbestätigungen setzen, die aus der App verschickt werden</label>
              {layout.mailsignatur.an && (
                <label className="block">Text der Signatur (leer = Name, Anschrift, Telefon, E-Mail und Webseite aus den Firmendaten)<textarea className={feld} rows={5} maxLength={1000} value={layout.mailsignatur.text} onChange={(e) => set('mailsignatur', { text: e.target.value })} data-testid="mailsignatur-text" /></label>
              )}
              <p className="text-xs text-slate-500">{layout.logo.pfad ? 'Das Logo oben unter „Logo“ wird mitgeschickt.' : 'Es ist noch kein Logo hochgeladen: die Signatur erscheint ohne Logo.'} Manche Mailprogramme zeigen Bilder erst nach „Bilder laden“.</p>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="maker-mietbedingungen">
            <h2 className="mb-3 font-semibold">Mietbedingungen (Mietangebot)</h2>
            <label className="block text-sm">Text der Mietbedingungen<textarea className={feld} rows={10} maxLength={LIMITS.agbText} value={layout.mietbedingungen.text} onChange={(e) => set('mietbedingungen', { text: e.target.value })} placeholder={'1. Pflege und sachgemäße Behandlung\nText …'} /></label>
            <p className="mt-1 text-xs text-slate-500">Der Text kommt auf eigene Seiten hinter jedes Mietangebot der Materialvermietung. Zeilen wie „1. Überschrift“ werden fett gedruckt. Bleibt das Feld leer, werden keine Mietbedingungen angehängt.</p>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="maker-agb">
            <h2 className="mb-3 font-semibold">AGB (Rückseite)</h2>
            <div className="space-y-3 text-sm">
              <div className="flex flex-wrap gap-4">
                {([['aus', 'Keine AGB anhängen'], ['text', 'Text eingeben'], ['pdf', 'PDF hochladen']] as const).map(([m, t]) => (
                  <label key={m} className="flex items-center gap-2"><input type="radio" name="agb" checked={layout.agb.modus === m} onChange={() => set('agb', { modus: m })} />{t}</label>
                ))}
              </div>
              {layout.agb.modus === 'text' && <label className="block">AGB-Text<textarea className={feld} rows={8} maxLength={LIMITS.agbText} value={layout.agb.text} onChange={(e) => set('agb', { text: e.target.value })} /></label>}
              {layout.agb.modus === 'pdf' && (
                <div>
                  <label className="block">AGB als PDF (höchstens 3 MB)<input type="file" accept="application/pdf" className={feld} onChange={(e) => hochladen('agb', e.target.files?.[0])} data-testid="agb-upload" /></label>
                  <p className="mt-1 text-xs text-slate-600">{layout.agb.pdfPfad ? 'Ein AGB-PDF ist hinterlegt.' : 'Noch kein PDF hochgeladen: es werden keine AGB angehängt.'}</p>
                </div>
              )}
              {layout.agb.modus !== 'aus' && (
                <div><div className="mb-1 text-xs font-medium text-slate-600">AGB anhängen an:</div>
                  {DOKUMENT_ARTEN.map((a) => <label key={a} className="mr-4 inline-flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={layout.agb.fuer[a]} onChange={(e) => set('agb', { fuer: { ...layout.agb.fuer, [a]: e.target.checked } })} />{DOKUMENT_ART_LABEL[a]}</label>)}
                  <p className="mt-2 text-xs text-slate-500">Ein hochgeladenes AGB-PDF wird an normale PDF-Rechnungen und Angebote angehängt. In E-Rechnungen (ZUGFeRD) bleibt das bisherige Design bestehen.</p>
                </div>
              )}
            </div>
          </section>

          <div className="flex gap-3"><button type="button" className={primaer} disabled={speichert} onClick={speichern} data-testid="maker-speichern">{speichert ? 'Speichert …' : 'Speichern'}</button>
            <button type="button" className={knopf} onClick={() => { setLayout(STANDARD_LAYOUT); setLogo(null); setAgbPdf(null) }}>Auf Standard zurücksetzen</button></div>
        </div>

        <aside className="lg:sticky lg:top-4 lg:self-start">
          <h2 className="mb-2 font-semibold">Vorschau (Beispielrechnung)</h2>
          {vorschauUrl ? <iframe title="Vorschau" src={vorschauUrl} className="h-[75vh] w-full rounded-lg border border-slate-300 bg-white" data-testid="maker-vorschau" /> : <div className="flex h-[40vh] items-center justify-center rounded-lg border border-dashed border-slate-300 text-sm text-slate-500">Vorschau wird erstellt …</div>}
          <p className="mt-2 text-xs text-slate-500">Das Angebot verwendet denselben Kopf, dieselbe Fußzeile und dieselben AGB.</p>
        </aside>
      </div>
      <BelegvorlagenEinstellungen />
    </main>
  )
}
