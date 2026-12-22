'use client'
import { ladeEmpfaengerVorschlag } from '@/lib/empfaenger-vorschlag'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { holePdfZeilen } from '@/lib/fremdangebot-pdftext'
import { leseTeileliste } from '@/lib/teileliste-lesen'
import { lieferscheinAusVermietung, positionAusKatalog, katalogGewichtKg, katalogGewichtFuerArtikelnr, teilelisteAusVermietung } from '@/lib/vermietung-lieferschein'
import { generateLieferscheinPDF } from '@/lib/lieferschein-pdf'
import MietPreislistePicker from '@/components/kunden/MietPreislistePicker'
import { stelleLayoutSicher } from '@/lib/dokument-layout-client'
import { generateInvoicePDF, type Invoice } from '@/lib/invoice-pdf'
import { speichereDokument } from '@/lib/dokument-layout-pdf'
import { useRechnungVersenden } from '@/components/RechnungVersendenDialog'
import { abrechnungsvorschau, naechsterBeginn, pruefeZeitraum } from '@/lib/miet-abrechnung'
import { baueMietangebotPdf } from '@/components/kunden/mietangebot-erzeugen'
import { generateAbPdf } from '@/lib/ab-pdf'
import { abArt, vorlageFuer, waehleArt } from '@/lib/belegvorlage-maker'
import { abMailEntwurf, abPdfName } from '@/lib/freies-angebot'
import { mietAbAusPositionen } from '@/lib/miet-ab'
import MietPruefung from '@/components/kunden/MietPruefung'
import AbsenderWahl from '@/components/AbsenderWahl'
import { absenderFeld } from '@/lib/mail-absender-wahl'
import { mietangebotBetreff, mietangebotText, pruefeMietangebotMail } from '@/lib/mietangebot-mail'
import type { MietPruefungen } from '@/lib/miet-pruefung'
import { bereinigePositionen, centZuEuro, mietendeAusWochen, mietTage, positionNettoCent, tageFuerPosition, PREISMODELL_LABEL, PREISMODELLE, STANDARD_MIETSATZ, pruefeVermietung, STATUS_LABEL, UST_SAETZE, vermietungSummen, type Preismodell, type VermietungPosition, type VermietungStatus } from '@/lib/materialvermietung'

// ============================================================
// SCAFFOLD OS – Kundenakte, Reiter „Materialvermietung“ (Bundle 1 von 5)
//
// Bundle 1: Liste und Entwurf anlegen/bearbeiten. Lager-Reservierung, Mietangebot (PDF), Rechnung und Nachberechnung
// kommen in den folgenden Bundles.
// ============================================================

interface Artikel { id: string; sku: string; name: string; unit: string; quantity: number; unit_price?: number | null }
interface Ort { id: string; schluessel: string; name: string; typ: string }
interface Vermietung {
  id: string; nummer: string; status: VermietungStatus; customer_id: string | null; customer_name: string; customer_address: string | null; ansprechpartner: string | null
  mietbeginn: string; mietende_vorgesehen: string | null; mietende_tatsaechlich: string | null
  lagerort_id: string | null; uebergabe: string; zahlungsziel_tage: number; bemerkung: string | null; tax_rate: number
  positions: VermietungPosition[]; netto_vorschau: number; invoice_number: string | null
  beginn_offen?: boolean; mietdauer_wochen?: number | null
  pruefung?: MietPruefungen | null
  angebot_entscheidung?: 'angenommen' | 'abgelehnt' | null
}

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const datum = (d: string | null) => (d ? d.split('-').reverse().join('.') : '—')
const feld = 'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm'
const heute = () => new Date().toISOString().slice(0, 10)

export interface Einbettung {
  vermietungId: string | null
  kunde: { id: string; name: string; adresse: string; ansprech?: string | null }
  onGeaendert?: (vermietungId: string | null) => void
}

export default function MaterialvermietungTab({ einbettung }: { einbettung: Einbettung }) {
  const [liste, setListe] = useState<Vermietung[]>([])
  const [artikel, setArtikel] = useState<Artikel[]>([])
  const [orte, setOrte] = useState<Ort[]>([])
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string; rechnungId?: string } | null>(null)
  const [speicherFehler, setSpeicherFehler] = useState('')
  const [speichertGerade, setSpeichertGerade] = useState(false)
  const [offen, setOffen] = useState<string | 'neu' | null>(einbettung.vermietungId)
  const [laedt, setLaedt] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  // Vorschau des Mietangebots (PDF) vor dem Herunterladen bzw. Versenden
  const [vorschau, setVorschau] = useState<{ url: string; name: string; endeOffen: boolean; base64: string; art: 'angebot' | 'ab'; nr: string } | null>(null)
  // Mietangebot direkt aus der Vorschau per Mail senden
  const [mail, setMail] = useState<{ an: string; betreff: string; text: string; sendet: boolean; meldung: { ok: boolean; text: string } | null }>({ an: '', betreff: '', text: '', sendet: false, meldung: null })
  const [bereit, setBereit] = useState(false)
  const [migration, setMigration] = useState<string | null>(null)

  // Formular
  const [id, setId] = useState<string | null>(null)
  const [status, setStatus] = useState<VermietungStatus>('entwurf')
  const [nummer, setNummer] = useState('')
  const [beginn, setBeginn] = useState(heute())
  const [beginnWarOffen, setBeginnWarOffen] = useState(false)
  const [ende, setEnde] = useState('')
  // Mietdauer in Wochen: Eingabehilfe, wenn der Kunde keine Daten nennt – setzt das Mietende aus dem Mietbeginn
  const [wochenText, setWochenText] = useState('')
  const setzeWochen = (text: string, b: string = beginn) => {
    setWochenText(text)
    const w = Number(text)
    // Ohne Mietbeginn bleibt das Mietende leer: der Beginn ist dann „offen“, nur die Wochen zählen
    if (!b) { setEnde(''); return }
    const e = text.trim() ? mietendeAusWochen(b, w) : null
    if (e) setEnde(e)
  }
  // Stand beim letzten Speichern: solange nichts geändert wurde, zeigt der Knopf „Gespeichert“ in Grün
  const [gespeicherterStand, setGespeicherterStand] = useState<string | null>(null)
  const [ortId, setOrtId] = useState('')
  const [uebergabe, setUebergabe] = useState('abholung')
  const [ziel, setZiel] = useState('14')
  const [bemerkung, setBemerkung] = useState('')
  const [ustSatz, setUstSatz] = useState(19)
  const [zeilen, setZeilen] = useState<(VermietungPosition & { preisText: string; mengeText: string; satzText?: string })[]>([])

  const lade = useCallback(async () => {
    setLaedt(true)
    try {
      const r = await fetch(`/api/materialvermietung?kunde=${einbettung.kunde.id}`, { cache: 'no-store' }).then((x) => x.json())
      if (!r.success) { if (r.error && r.error.includes('phase-164')) setMigration(r.error); throw new Error(r.error) }
      setMigration(null); setListe(r.vermietungen)
    } catch { /* Liste bleibt leer */ } finally { setLaedt(false); setBereit(true) }
  }, [einbettung.kunde.id])

  useEffect(() => { void lade() }, [lade])
  useEffect(() => {
    // Stammdaten einmal laden (Lagerorte, Artikel) – stört die Liste nicht, wenn sie fehlen
    fetch('/api/lager/orte').then((r) => r.ok ? r.json() : null).then((j) => { if (j?.success && Array.isArray(j.orte)) setOrte(j.orte) }).catch(() => {})
    fetch('/api/inventory').then((r) => r.ok ? r.json() : null).then((j) => { if (j && Array.isArray(j.items)) setArtikel(j.items) }).catch(() => {})
  }, [])

  // Formular öffnen
  useEffect(() => {
    if (!offen || offen === 'neu') {
      setId(null); setStatus('entwurf'); setNummer('')
      setBeginn(heute()); setBeginnWarOffen(false); setEnde(''); setWochenText(''); setGespeicherterStand(null); setOrtId(''); setUebergabe('abholung'); setZiel('14'); setBemerkung(''); setUstSatz(19); setZeilen([])
      return
    }
    const v = liste.find((x) => x.id === offen)
    if (!v) return
    setId(v.id); setStatus(v.status); setNummer(v.nummer)
    setBeginnWarOffen(!!v.beginn_offen)
    if (v.beginn_offen) { setBeginn(''); setEnde(''); setWochenText(String(v.mietdauer_wochen ?? '')) } else { setBeginn(v.mietbeginn); setEnde(v.mietende_vorgesehen ?? ''); setWochenText('') }
    setOrtId(v.lagerort_id ?? ''); setUebergabe(v.uebergabe); setZiel(String(v.zahlungsziel_tage)); setBemerkung(v.bemerkung ?? ''); setUstSatz(v.tax_rate)
    setZeilen(v.positions.map((p) => ({ ...p, preisText: String(p.einzelpreis).replace('.', ','), mengeText: String(p.menge).replace('.', ','), ...(p.preismodell === 'listenanteil' ? { satzText: String(p.satz ?? STANDARD_MIETSATZ).replace('.', ',') } : {}) })))
  }, [offen, liste])

  // Mietbeginn offen: kein Beginn eingetragen, aber die Mietdauer in Wochen. Gerechnet wird mit heute als Platzhalter, gedruckt wird „Mietbeginn nach Absprache“.
  const wochenZahl = Number(wochenText)
  const wochenGueltig = wochenText.trim() !== '' && Number.isInteger(wochenZahl) && wochenZahl >= 1 && wochenZahl <= 520
  const beginnOffen = !beginn && wochenGueltig
  const rechenBeginn = beginn || heute()
  const effEnde = beginnOffen ? mietendeAusWochen(rechenBeginn, wochenZahl) : (ende || null)
  const beginnFehler = !beginn && !wochenGueltig ? 'Bitte den Mietbeginn oder die Mietdauer in Wochen eintragen.' : ''
  const tage = useMemo(() => mietTage(rechenBeginn, effEnde), [rechenBeginn, effEnde])
  const positionen: VermietungPosition[] = useMemo(() => zeilen.map((z) => ({ ...z, menge: Number(z.mengeText.replace(',', '.')) || 0, einzelpreis: Number(z.preisText.replace(',', '.')) || 0, ...(z.preismodell === 'listenanteil' ? { satz: Number((z.satzText ?? '').replace(',', '.')) } : { satz: undefined }) })), [zeilen])
  const summen = useMemo(() => vermietungSummen(positionen, tage, ustSatz), [positionen, tage, ustSatz])
  const aktuellerStand = JSON.stringify({ beginn, wochen: beginnOffen ? wochenZahl : null, ende: beginnOffen ? null : (ende || null), ortId: ortId || null, uebergabe, ziel: Number(ziel), bemerkung, ustSatz, positionen: bereinigePositionen(positionen) })
  const istGespeichert = gespeicherterStand !== null && gespeicherterStand === aktuellerStand

  const bearbeitbar = status === 'entwurf'

  // Mietrechnungen: je Zeitraum eine Rechnung, das Bis-Datum ist frei wählbar
  type Abr = { id: string; von: string; bis: string; wochen: number; netto: number; invoice_number: string | null; invoice_id?: string | null }
  const [abrListe, setAbrListe] = useState<Abr[]>([])
  const [abrBis, setAbrBis] = useState('')
  const [abrSicher, setAbrSicher] = useState(false)
  useEffect(() => {
    setAbrListe([]); setAbrSicher(false)
    if (!id) return
    fetch(`/api/materialvermietung?abrechnungen=${id}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j?.success) setAbrListe(j.abrechnungen) }).catch(() => {})
  }, [id])
  const letztesBis = abrListe.length ? abrListe[abrListe.length - 1].bis : null
  const abrVon = naechsterBeginn(beginn, letztesBis)
  useEffect(() => { setAbrBis((b) => b || ende || '') }, [ende, id])
  const abrFehler = abrBis ? pruefeZeitraum(abrVon, abrBis, beginn, letztesBis) : []
  const abrVorschau = useMemo(() => (abrBis && abrFehler.length === 0 ? abrechnungsvorschau(bereinigePositionen(positionen), abrVon, abrBis, abrListe.length === 0) : null), [abrBis, abrFehler.length, positionen, abrVon, abrListe.length])
  async function zeitraumZuruecknehmen(abrId: string, text: string) {
    if (!window.confirm(`Den Zeitraum ${text} wieder freigeben? Das geht nur, wenn die Rechnung unter Faktura → Rechnungen schon storniert ist. Danach kannst du den Zeitraum neu abrechnen.`)) return
    setLaedt(true); setMeldung(null)
    try {
      const r = await fetch('/api/materialvermietung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'zuruecknehmen', id, abrechnung_id: abrId }) }).then((x) => x.json())
      if (!r.success) { setMeldung({ ok: false, text: r.error || 'Der Zeitraum konnte nicht freigegeben werden.' }); return }
      if (Array.isArray(r.abrechnungen)) setAbrListe(r.abrechnungen)
      setMeldung({ ok: true, text: 'Der Zeitraum ist wieder frei. Du kannst ihn jetzt neu abrechnen.' })
    } catch (e) { setMeldung({ ok: false, text: 'Der Zeitraum konnte nicht freigegeben werden: ' + (e instanceof Error ? e.message : String(e)) }) } finally { setLaedt(false) }
  }
  // Versand wie auf der Rechnungsseite (zentraler Dialog, mit E-Rechnung wenn möglich); Vorschlag: E-Mail aus dem Kundenstamm
  const versand = useRechnungVersenden(() => { void lade() })
  async function rechnungVersenden(invoiceId: string) {
    try {
      const j = await fetch(`/api/invoices?id=${encodeURIComponent(invoiceId)}`).then((x) => x.json())
      if (!j?.success || !j.invoice) { setMeldung({ ok: false, text: 'Die Rechnung konnte nicht geladen werden.' }); return }
      let vorschlag = ''
      vorschlag = await ladeEmpfaengerVorschlag(einbettung.kunde.id, 'rechnung')
      versand.starten(j.invoice as Invoice, vorschlag)
    } catch { setMeldung({ ok: false, text: 'Die Rechnung konnte nicht geladen werden.' }) }
  }
  /** Rechnung laden und als PDF speichern (gleiche Erzeugung wie auf der Rechnungsseite). Liefert false, wenn es nicht geklappt hat. */
  async function rechnungAlsPdf(invoiceId: string): Promise<boolean> {
    try {
      const j = await fetch(`/api/invoices?id=${encodeURIComponent(invoiceId)}`).then((x) => x.json())
      if (!j?.success || !j.invoice) return false
      const inv = j.invoice as Invoice
      await speichereDokument(generateInvoicePDF(inv), 'rechnung', `Rechnung_${inv.invoice_number}.pdf`)
      return true
    } catch { return false }
  }
  async function mietrechnungErstellen() {
    setLaedt(true)
    try {
      const r = await fetch('/api/materialvermietung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'abrechnen', id, von: abrVon, bis: abrBis }) }).then((x) => x.json())
      if (!r.success) { setMeldung({ ok: false, text: r.error || 'Die Rechnung konnte nicht erstellt werden.' }); return }
      setMeldung({ ok: !r.warnung, text: r.warnung || `Rechnung ${r.rechnung?.invoice_number ?? ''} für ${datum(abrVon)} – ${datum(abrBis)} erstellt. Sie steht unter Rechnungen.`, ...(r.rechnung?.id ? { rechnungId: String(r.rechnung.id) } : {}) })
      if (Array.isArray(r.abrechnungen)) setAbrListe(r.abrechnungen)
      setAbrBis(''); setAbrSicher(false); void lade()
      // Alles in einem Schritt: das PDF wird gleich mit gespeichert; klappt das nicht, bleibt der Link zur Rechnung
      if (r.rechnung?.id) {
        const pdfOk = await rechnungAlsPdf(String(r.rechnung.id))
        setMeldung((m) => (m ? { ...m, text: `${m.text} ${pdfOk ? 'Das PDF wurde gespeichert.' : 'Das PDF konnte nicht automatisch gespeichert werden, bitte über „Rechnung öffnen“ speichern.'}` } : m))
      }
    } catch (e) { setMeldung({ ok: false, text: 'Die Rechnung konnte nicht erstellt werden: ' + (e instanceof Error ? e.message : String(e)) }) } finally { setLaedt(false) }
  }
  const dateiRef = useRef<HTMLInputElement>(null)

  // Herstellerkatalog (Layher, MJ …): Artikel suchen und als Position übernehmen – mit Art.-Nr. und Gewicht aus der Preisliste
  const [katalogOffen, setKatalogOffen] = useState(false)
  const [preislisteOffen, setPreislisteOffen] = useState(false)
  const [katalogSuche, setKatalogSuche] = useState('')
  const [katalogTreffer, setKatalogTreffer] = useState<{ nr: string; liste: string; untertitel: string; gruppe: string; attribute: Record<string, string | number> }[]>([])
  async function katalogSuchen(text: string) {
    setKatalogSuche(text)
    if (text.trim().length < 2) { setKatalogTreffer([]); return }
    const k = await import('@/lib/mj-katalog')
    setKatalogTreffer(k.sucheMjArtikel(text).slice(0, 25).map((a) => ({ ...a, liste: k.MJ_LISTEN[a.liste]?.name ? `${k.MJ_LISTEN[a.liste].hersteller} · ${k.MJ_LISTEN[a.liste].name}` : String(a.liste) })))
  }
  function ausKatalog(a: (typeof katalogTreffer)[number]) {
    const p = positionAusKatalog(a)
    setZeilen((z) => [...z, { ...p, preisText: '', mengeText: '1' }])
  }

  // Teileliste (z. B. Ladeliste aus dem Layher-Materialmanager) einlesen: Positionen als Fremdmaterial mit Art.-Nr. und Gewicht, Preis 0 (der Mietpreis steht nicht in der Liste)
  async function teilelisteEinlesen(datei: File) {
    try {
      const erg = leseTeileliste(await holePdfZeilen(datei))
      if (erg.positionen.length === 0) { setMeldung({ ok: false, text: erg.warnungen[0] || 'Keine Positionen erkannt.' }); return }
      // Fehlt das Gewicht in der Liste, wird es (falls vorhanden) aus dem Herstellerkatalog ergänzt
      const kat = erg.positionen.some((p) => !p.einzelgewichtKg) ? await import('@/lib/mj-katalog') : null
      let ausKatalogErgaenzt = 0
      const neu = erg.positionen.map((p) => {
        const ausKat = !p.einzelgewichtKg && kat ? katalogGewichtFuerArtikelnr(p.artikelnr, kat.mjArtikelNachNr) : undefined
        if (ausKat) ausKatalogErgaenzt++
        const gewicht = p.einzelgewichtKg || ausKat
        return {
          kategorie: 'fremd' as const, inventory_id: '', sku: p.artikelnr, bezeichnung: p.bezeichnung, einheit: 'Stk.', menge: p.anzahl, preismodell: 'woche' as const, einzelpreis: 0,
          ...(gewicht ? { gewicht_kg: gewicht } : {}), preisText: '', mengeText: String(p.anzahl),
        }
      })
      setZeilen((z) => [...z, ...neu])
      if (!bemerkung.trim() && erg.kopf.length) setBemerkung(erg.kopf.filter((k) => /^(Projekt|Standhöhe)/i.test(k)).map((k) => k.replace(/^Projekt:\s*/i, '')).join(' · ').slice(0, 300))
      const kg = erg.summeKgBerechnet.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      setMeldung({ ok: erg.warnungen.length === 0, text: `${erg.positionen.length} Positionen aus der Teileliste übernommen (${kg} kg). Die Mietpreise bitte selbst eintragen.${ausKatalogErgaenzt > 0 ? ` Bei ${ausKatalogErgaenzt} Positionen stammt das Gewicht aus dem Herstellerkatalog (Richtwert).` : ''}${erg.warnungen.length ? ' Hinweise: ' + erg.warnungen.join(' ') : ''}` })
    } catch (e) {
      setMeldung({ ok: false, text: 'Die PDF konnte nicht gelesen werden: ' + (e instanceof Error ? e.message : String(e)) })
    }
  }

  // Lieferschein mit Teileliste (ohne Preise) als PDF
  async function lieferscheinErzeugen() {
    try {
      if (!beginn) { setMeldung({ ok: false, text: 'Für den Lieferschein bitte zuerst den Mietbeginn eintragen und den Entwurf speichern.' }); return }
      const t = teilelisteAusVermietung(positionen)
      if (t.zeilen.length === 0) { setMeldung({ ok: false, text: 'Für den Lieferschein braucht es mindestens eine Position mit Menge und Bezeichnung.' }); return }
      const firma = await fetch('/api/company').then((r) => r.json()).then((j) => (j?.success ? j.company : null)).catch(() => null)
      const l = lieferscheinAusVermietung({ nummer: nummer || 'Entwurf', customer_name: einbettung.kunde.name, customer_address: einbettung.kunde.adresse || null, mietbeginn: beginn, bemerkung }, firma)
      await stelleLayoutSicher()
      const doc = generateLieferscheinPDF(l.ln, { leistung: l.leistung, einleitung: l.einleitung, teileliste: t.zeilen })
      doc.save(`Lieferschein_${(nummer || 'Entwurf').replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`)
      setMeldung({ ok: true, text: `Lieferschein erstellt (${t.zeilen.length} Positionen${t.gesamtKg > 0 ? `, ${t.gesamtKg.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg` : ''}).${t.ohneGewicht > 0 ? ` Bei ${t.ohneGewicht} Positionen ist kein Gewicht bekannt; sie fehlen im Gesamtgewicht.` : ''}` })
    } catch (e) {
      setMeldung({ ok: false, text: 'Lieferschein konnte nicht erstellt werden: ' + (e instanceof Error ? e.message : String(e)) })
    }
  }

  function schliesseVorschau() { setVorschau((alt) => { if (alt) URL.revokeObjectURL(alt.url); return null }) }
  function ladeVorschauHerunter() {
    if (!vorschau) return
    const a = document.createElement('a'); a.href = vorschau.url; a.download = vorschau.name
    document.body.appendChild(a); a.click(); a.remove()
    setMeldung({ ok: true, text: `${vorschau.art === 'ab' ? 'Auftragsbestätigung' : 'Mietangebot'} heruntergeladen (${vorschau.name}).` })
  }

  async function mietangebotSenden() {
    if (!vorschau) return
    const fehler = pruefeMietangebotMail({ empfaenger: mail.an, betreff: mail.betreff, text: mail.text, gespeichert: !!id && !!nummer })
    if (fehler) { setMail((m) => ({ ...m, meldung: { ok: false, text: fehler } })); return }
    const ab = vorschau.art === 'ab'
    if (!window.confirm(`${ab ? 'Auftragsbestätigung' : 'Mietangebot'} ${vorschau.nr} jetzt an ${mail.an.trim()} senden?`)) return
    setMail((m) => ({ ...m, sendet: true, meldung: null }))
    try {
      const res = await fetch(`/api/kunden/${einbettung.kunde.id}/mail`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: mail.an.trim(), subject: mail.betreff.trim(), text: mail.text, pdfBase64: vorschau.base64, pdfName: vorschau.name, materialAngebot: true, zweck: 'angebot', ...absenderFeld('angebot') }),
      })
      const j = await res.json().catch(() => ({}))
      if (!j.success) throw new Error(j.error || 'Senden fehlgeschlagen')
      // Stand „versendet“ merken (Anfragen & Angebote, nur beim Angebot); schlägt das fehl, ist die Mail trotzdem raus
      const stand = ab ? { success: true } : await fetch('/api/material-angebote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, art: 'miete', aktion: 'versendet' }) }).then((x) => x.json()).catch(() => null)
      const hinweise = [j.protokolliert === false ? 'Sie konnte nicht im Mail-Verlauf gespeichert werden.' : 'Sie steht im Mail-Verlauf des Kunden.', stand?.success ? '' : 'Der Stand „versendet“ konnte nicht gesetzt werden.'].filter(Boolean).join(' ')
      setMail((m) => ({ ...m, sendet: false, meldung: { ok: true, text: `${ab ? 'Auftragsbestätigung' : 'Mietangebot'} an ${m.an.trim()} gesendet. ${hinweise}` } }))
    } catch (e) {
      setMail((m) => ({ ...m, sendet: false, meldung: { ok: false, text: e instanceof Error ? e.message : 'Senden fehlgeschlagen' } }))
    }
  }

  // Mietangebot (PDF): Positionen mit Art.-Nr., Stück, Kurztext, Mietzeitraum und Miete
  async function mietangebotErzeugen() {
    try {
      const fehler = beginnFehler ? [beginnFehler] : pruefeVermietung({ customer_name: einbettung.kunde.name, mietbeginn: rechenBeginn, mietende_vorgesehen: effEnde, tax_rate: ustSatz, positions: bereinigePositionen(positionen) }, true)
      if (fehler.length) { setMeldung({ ok: false, text: fehler[0] }); return }
      const firma = await fetch('/api/company').then((r) => r.json()).then((j) => (j?.success ? j.company : null)).catch(() => null)
      await stelleLayoutSicher()
      const { doc, name } = baueMietangebotPdf({ nummer: nummer || 'Entwurf', kunde: einbettung.kunde, beginn: rechenBeginn, ende: effEnde, mietdauerWochen: beginnOffen ? wochenZahl : null, ustSatz, positionen: bereinigePositionen(positionen), bemerkung, uebergabe, firma })
      const url = URL.createObjectURL(doc.output('blob'))
      const base64 = doc.output('datauristring').split(',')[1] || ''
      setVorschau((alt) => { if (alt) URL.revokeObjectURL(alt.url); return { url, name, endeOffen: !effEnde, base64, art: 'angebot', nr: nummer || '' } })
      setMail({ an: '', betreff: mietangebotBetreff(nummer || 'Entwurf'), text: mietangebotText(einbettung.kunde.ansprech), sendet: false, meldung: null })
      void ladeEmpfaengerVorschlag(einbettung.kunde.id, 'angebot').then((v) => { if (v) setMail((m) => (m.an ? m : { ...m, an: v })) })
      setMeldung(null)
    } catch (e) {
      setMeldung({ ok: false, text: 'Mietangebot konnte nicht erstellt werden: ' + (e instanceof Error ? e.message : String(e)) })
    }
  }

  // Auftragsbestätigung zur Miete: Nummer vom Server (einmalig), PDF mit der Belegvorlage und den Mietbedingungen
  async function abErzeugen() {
    try {
      if (!id || !nummer) { setMeldung({ ok: false, text: 'Bitte die Miete zuerst speichern.' }); return }
      const fehler = beginnFehler ? [beginnFehler] : pruefeVermietung({ customer_name: einbettung.kunde.name, mietbeginn: rechenBeginn, mietende_vorgesehen: effEnde, tax_rate: ustSatz, positions: bereinigePositionen(positionen) }, true)
      if (fehler.length) { setMeldung({ ok: false, text: fehler[0] }); return }
      const r = await fetch('/api/materialvermietung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'ab_nummer', id }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Die Nummer der Auftragsbestätigung konnte nicht vergeben werden.' }); return }
      const firma = await fetch('/api/company').then((x) => x.json()).then((k) => (k?.success ? k.company : null)).catch(() => null)
      await stelleLayoutSicher()
      const f = (firma || {}) as Record<string, unknown>
      const m = mietAbAusPositionen(bereinigePositionen(positionen), rechenBeginn, effEnde, ustSatz)
      const doc = generateAbPdf({
        abNummer: j.ab_nummer, bestellnummer: null, kundenNr: null, objekt: null, datum: new Date().toISOString().slice(0, 10), kundenname: einbettung.kunde.name, ansprechpartner: einbettung.kunde.ansprech || null,
        kundenadresse: (einbettung.kunde.adresse || '').split('\n').flatMap((l) => (l.includes(',') ? l.split(/,\s*/) : [l])).map((l) => l.trim()).filter(Boolean),
        positionen: m.positionen, nettoEur: m.nettoEur, ustSatz, ustEur: m.ustEur, bruttoEur: m.bruttoEur, zahlungsziel: null, rechnungen: [], firma: f, vorlage: vorlageFuer(waehleArt(abArt(''), f), f), mietbedingungen: true,
      })
      const name = abPdfName(j.ab_nummer)
      const url = URL.createObjectURL(doc.output('blob'))
      const base64 = doc.output('datauristring').split(',')[1] || ''
      const entwurf = abMailEntwurf({ abNummer: j.ab_nummer, objekt: null, ansprechpartner: einbettung.kunde.ansprech || null })
      setVorschau((alt) => { if (alt) URL.revokeObjectURL(alt.url); return { url, name, endeOffen: m.offen > 0, base64, art: 'ab', nr: j.ab_nummer } })
      setMail({ an: '', betreff: entwurf.betreff, text: entwurf.nachricht, sendet: false, meldung: null })
      void ladeEmpfaengerVorschlag(einbettung.kunde.id, 'auftrag').then((v) => { if (v) setMail((x) => (x.an ? x : { ...x, an: v })) })
      setMeldung(null)
    } catch (e) {
      setMeldung({ ok: false, text: 'Auftragsbestätigung konnte nicht erstellt werden: ' + (e instanceof Error ? e.message : String(e)) })
    }
  }

  function zeileHinzu(kategorie: 'lager' | 'fremd') {
    setZeilen((z) => [...z, { kategorie, inventory_id: '', sku: '', bezeichnung: '', einheit: kategorie === 'lager' ? 'Stk.' : '', menge: 0, preismodell: 'woche', einzelpreis: 0, preisText: '', mengeText: '' }])
  }
  function zeileAendern(i: number, patch: Partial<typeof zeilen[number]>) {
    setZeilen((z) => z.map((x, k) => k === i ? { ...x, ...patch } : x))
  }
  function zeileWeg(i: number) { setZeilen((z) => z.filter((_, k) => k !== i)) }

  /** Der scrollende Elternbereich (Fenster oder ein Container mit overflow): beim Speichern bleibt die Position erhalten. */
  function scrollBereich(): HTMLElement | null {
    let el: HTMLElement | null = rootRef.current?.parentElement ?? null
    while (el) { const o = getComputedStyle(el).overflowY; if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return el; el = el.parentElement }
    return null
  }
  function scrollHalten(): () => void {
    const b = scrollBereich(); const y = b ? b.scrollTop : window.scrollY
    return () => { const setze = () => { if (b) b.scrollTop = y; else window.scrollTo(0, y) }; requestAnimationFrame(() => { setze(); setTimeout(setze, 150); setTimeout(setze, 500) }) }
  }

  async function speichern() {
    const scrollZurueck = scrollHalten()
    const body = {
      aktion: 'speichern', id,
      customer_id: einbettung.kunde.id, customer_name: einbettung.kunde.name, customer_address: einbettung.kunde.adresse, ansprechpartner: einbettung.kunde.ansprech ?? '',
      mietbeginn: beginnOffen ? heute() : beginn, mietende_vorgesehen: beginnOffen ? null : (ende || null), lagerort_id: ortId || null, uebergabe,
      ...(beginnOffen ? { beginn_offen: true, mietdauer_wochen: wochenZahl } : beginnWarOffen ? { beginn_offen: false, mietdauer_wochen: null } : {}),
      zahlungsziel_tage: Number(ziel), bemerkung, tax_rate: ustSatz,
      positions: bereinigePositionen(positionen),
    }
    setSpeicherFehler('')
    if (beginnFehler) { setSpeicherFehler(beginnFehler); return }
    const fehler = pruefeVermietung({ customer_name: einbettung.kunde.name, mietbeginn: rechenBeginn, mietende_vorgesehen: effEnde, tax_rate: ustSatz, positions: bereinigePositionen(positionen) }, false)
    if (fehler.length) { setSpeicherFehler(fehler[0]); return }
    setSpeichertGerade(true)
    try {
      const r = await fetch('/api/materialvermietung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json())
      if (!r.success) { setSpeicherFehler(r.error || 'Speichern fehlgeschlagen.'); return }
      setMeldung({ ok: true, text: `Entwurf gespeichert als ${r.vermietung.nummer}.` })
      setGespeicherterStand(aktuellerStand); setBeginnWarOffen(beginnOffen)
      setOffen(r.vermietung.id); einbettung.onGeaendert?.(r.vermietung.id); await lade(); scrollZurueck()
    } catch { setSpeicherFehler('Speichern fehlgeschlagen: keine Verbindung zum Server. Bitte erneut versuchen.') } finally { setSpeichertGerade(false) }
  }

  const entscheidung = liste.find((x) => x.id === id)?.angebot_entscheidung ?? null
  async function entscheidungSetzen(aktion: 'angenommen' | 'abgelehnt' | 'offen') {
    if (!id) return
    setLaedt(true)
    try {
      const r = await fetch('/api/material-angebote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ art: 'miete', id, aktion }) }).then((x) => x.json())
      if (!r.success) { setMeldung({ ok: false, text: r.error || 'Der Angebotsstand konnte nicht geändert werden.' }); return }
      setListe((l) => l.map((x) => (x.id === id ? { ...x, angebot_entscheidung: r.entscheidung ?? null } : x)))
      setMeldung({ ok: true, text: aktion === 'angenommen' ? 'Als angenommen eingetragen. Die Auftragsbestätigung erzeugst du unten mit „Auftragsbestätigung (PDF)“.' : aktion === 'abgelehnt' ? 'Als abgelehnt eingetragen.' : 'Angebotsstand zurückgesetzt.' })
    } catch { setMeldung({ ok: false, text: 'Der Angebotsstand konnte nicht geändert werden.' }) } finally { setLaedt(false) }
  }

  async function verwerfen() {
    if (!id || !confirm('Diesen Entwurf verwerfen?')) return
    const r = await fetch('/api/materialvermietung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'verwerfen', id }) }).then((x) => x.json())
    if (!r.success) { setMeldung({ ok: false, text: r.error || 'Verwerfen fehlgeschlagen.' }); return }
    setMeldung({ ok: true, text: 'Entwurf verworfen.' })
    setOffen(null); einbettung.onGeaendert?.(null); void lade()
  }

  if (migration) return <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" data-testid="vermietung-migration">{migration}</div>

  return (
    <div ref={rootRef} className="space-y-3" data-testid="materialvermietung">
      {versand.dialog}
      {vorschau && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={schliesseVorschau} data-testid="mietangebot-vorschau">
          <div className="flex h-[92vh] w-full max-w-4xl flex-col rounded-xl bg-white p-3 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">{vorschau.art === 'ab' ? 'Vorschau: Auftragsbestätigung' : 'Vorschau: Mietangebot'}</h3>
              {vorschau.endeOffen && <span className="text-xs text-amber-700">Ohne Mietende steht die Summe als „offen“ im Angebot – bitte das Mietende eintragen.</span>}
              <div className="ml-auto flex gap-2">
                <button type="button" onClick={ladeVorschauHerunter} className="h-9 rounded-lg px-3 text-sm font-semibold text-white" style={{ background: '#e8590c' }} data-testid="mietangebot-herunterladen">Herunterladen</button>
                <button type="button" onClick={schliesseVorschau} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800" data-testid="mietangebot-schliessen">Schließen</button>
              </div>
            </div>
            <iframe src={vorschau.url} title="Vorschau Mietangebot" className="w-full flex-1 rounded border border-slate-200" />
            <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-2" data-testid="mietangebot-mail">
              <h4 className="text-sm font-semibold text-slate-900">Per E-Mail senden</h4>
              <input value={mail.an} onChange={(e) => setMail((m) => ({ ...m, an: e.target.value }))} placeholder="E-Mail des Kunden" aria-label="Empfänger" className="w-full rounded border border-slate-300 px-2 py-1 text-sm" data-testid="mietangebot-mail-an" />
              <input value={mail.betreff} onChange={(e) => setMail((m) => ({ ...m, betreff: e.target.value }))} aria-label="Betreff" className="w-full rounded border border-slate-300 px-2 py-1 text-sm" data-testid="mietangebot-mail-betreff" />
              <textarea value={mail.text} onChange={(e) => setMail((m) => ({ ...m, text: e.target.value }))} rows={4} aria-label="Nachricht" className="w-full rounded border border-slate-300 px-2 py-1 text-sm" data-testid="mietangebot-mail-text" />
              <AbsenderWahl zweck="angebot" />
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void mietangebotSenden()} disabled={mail.sendet} className="h-9 rounded-lg bg-slate-800 px-3 text-sm font-semibold text-white disabled:opacity-50" data-testid="mietangebot-senden">{mail.sendet ? 'Sendet …' : vorschau.art === 'ab' ? 'Auftragsbestätigung per E-Mail senden' : 'Mietangebot per E-Mail senden'}</button>
                {mail.meldung && <span role={mail.meldung.ok ? 'status' : 'alert'} className={`text-sm ${mail.meldung.ok ? 'text-emerald-700' : 'text-red-700'}`} data-testid="mietangebot-mail-meldung">{mail.meldung.text}</span>}
              </div>
            </div>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Materialvermietung an {einbettung.kunde.name}</h2>
        {offen !== 'neu' && <button type="button" onClick={() => setOffen('neu')} className="h-9 rounded-lg px-3 text-sm font-semibold text-white" style={{ background: '#e8590c' }} data-testid="vermietung-neu">+ Neue Vermietung</button>}
      </div>
      {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`rounded-lg border p-3 text-sm ${meldung.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`} data-testid="vermietung-meldung">{meldung.text}{meldung.rechnungId && <a href={`/rechnungen/${meldung.rechnungId}`} className="ml-2 font-semibold underline" data-testid="vermietung-rechnung-oeffnen">Rechnung öffnen</a>}{meldung.rechnungId && <button type="button" onClick={() => void rechnungVersenden(meldung.rechnungId as string)} className="ml-2 font-semibold underline" data-testid="vermietung-rechnung-senden">Per E-Mail senden</button>}</p>}

      {/* Liste */}
      {!offen && (bereit && liste.length === 0 ? <p className="text-sm text-slate-600" data-testid="vermietung-leer">Noch keine Vermietung für diesen Kunden.</p> : (
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white" data-testid="vermietung-liste">
          {liste.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 hover:bg-slate-50 cursor-pointer" onClick={() => setOffen(v.id)} data-testid="vermietung-zeile">
              <div className="min-w-0"><p className="text-sm font-semibold text-slate-900">{v.nummer} <span className="font-normal text-slate-500">· {STATUS_LABEL[v.status]}{v.status === 'entwurf' && v.angebot_entscheidung ? (v.angebot_entscheidung === 'angenommen' ? ' · angenommen' : ' · abgelehnt') : ''}</span></p><p className="text-xs text-slate-500">Mietbeginn {datum(v.mietbeginn)}{v.mietende_vorgesehen ? ` · vorgesehen bis ${datum(v.mietende_vorgesehen)}` : ''}</p></div>
              <p className="text-sm font-semibold tabular-nums text-slate-900">{eur(v.netto_vorschau || 0)}</p>
            </li>
          ))}
        </ul>
      ))}

      {/* Formular */}
      {offen && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3" data-testid="vermietung-formular">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">{nummer || 'Neue Vermietung'} <span className="font-normal text-slate-500">· {STATUS_LABEL[status]}</span></p>
            <button type="button" onClick={() => setOffen(null)} className="text-xs font-semibold text-slate-600 hover:underline">← Zurück zur Liste</button>
          </div>

          <div className="grid gap-2 sm:grid-cols-4">
            <label className="block text-xs font-medium text-slate-600">Mietbeginn<span className="font-normal text-slate-500"> (leer, wenn noch offen)</span><input type="date" className={feld + ' w-full'} value={beginn} onChange={(e) => { setBeginn(e.target.value); if (wochenText.trim()) setzeWochen(wochenText, e.target.value) }} disabled={!bearbeitbar} data-testid="vermietung-beginn" /></label>
            <label className="block text-xs font-medium text-slate-600">Mietende (vorgesehen)<input type="date" className={feld + ' w-full'} value={ende} onChange={(e) => { setEnde(e.target.value); setWochenText('') }} disabled={!bearbeitbar || beginnOffen} data-testid="vermietung-ende" /></label>
            <label className="block text-xs font-medium text-slate-600">oder Mietdauer (Wochen)<input type="number" min={1} max={520} step={1} inputMode="numeric" placeholder="z. B. 12" className={feld + ' w-full'} value={wochenText} onChange={(e) => setzeWochen(e.target.value)} disabled={!bearbeitbar} data-testid="vermietung-wochen" /><span className="mt-0.5 block text-[11px] font-normal text-slate-500">Setzt das Mietende ab Mietbeginn (1 Woche = 7 Tage).</span>{beginnOffen && <span className="mt-1 block rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-normal text-amber-900" data-testid="vermietung-beginn-offen">Mietbeginn offen: Im Angebot steht „Mietbeginn nach Absprache“. Bitte den Beginn eintragen, sobald er feststeht (vor Lieferschein und Abrechnung).</span>}</label>
            <label className="block text-xs font-medium text-slate-600">Lagerort<select className={feld + ' w-full'} value={ortId} onChange={(e) => setOrtId(e.target.value)} disabled={!bearbeitbar}><option value="">—</option>{orte.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
            <label className="block text-xs font-medium text-slate-600">Übergabe<select className={feld + ' w-full'} value={uebergabe} onChange={(e) => setUebergabe(e.target.value)} disabled={!bearbeitbar}><option value="abholung">Abholung durch Kunden</option><option value="lieferung">Lieferung durch uns</option></select></label>
            <label className="block text-xs font-medium text-slate-600">Zahlungsziel (Tage)<input type="number" min={0} max={120} className={feld + ' w-full'} value={ziel} onChange={(e) => setZiel(e.target.value)} disabled={!bearbeitbar} /></label>
            <label className="block text-xs font-medium text-slate-600">USt<select className={feld + ' w-full'} value={ustSatz} onChange={(e) => setUstSatz(Number(e.target.value))} disabled={!bearbeitbar}>{UST_SAETZE.map((s) => <option key={s} value={s}>{s} %</option>)}</select></label>
            <label className="block text-xs font-medium text-slate-600 sm:col-span-2">Bemerkung<input className={feld + ' w-full'} value={bemerkung} onChange={(e) => setBemerkung(e.target.value)} disabled={!bearbeitbar} /></label>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
            <div className="sticky top-0 z-10 -mx-2 -mt-2 flex flex-wrap items-center justify-between gap-2 rounded-t-lg border-b border-slate-200 bg-slate-50 px-2 py-2" data-testid="vermietung-positionen-leiste">
              <p className="text-sm font-semibold text-slate-900">Positionen</p>
              {bearbeitbar && <div className="flex gap-2"><button type="button" className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800" onClick={() => zeileHinzu('lager')} data-testid="vermietung-pos-lager">+ Aus Lager</button><button type="button" className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800" onClick={() => setPreislisteOffen((x) => !x)} data-testid="vermietung-pos-preisliste">+ Aus Mietpreisliste</button><button type="button" className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800" onClick={() => zeileHinzu('fremd')} data-testid="vermietung-pos-fremd">+ Fremdmaterial</button><button type="button" className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800" onClick={() => setKatalogOffen((o) => !o)} data-testid="vermietung-katalog">+ Aus Herstellerkatalog</button><button type="button" className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800" onClick={() => dateiRef.current?.click()} data-testid="vermietung-teileliste">Teileliste (PDF) einlesen</button><input ref={dateiRef} type="file" accept="application/pdf" className="hidden" data-testid="vermietung-teileliste-datei" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void teilelisteEinlesen(f) }} /></div>}
            </div>
            {bearbeitbar && preislisteOffen && <MietPreislistePicker tage={tage} onUebernehmen={(p) => setZeilen((z) => [...z, { ...p, preisText: String(p.einzelpreis).replace('.', ','), mengeText: '1' }])} />}
            {bearbeitbar && katalogOffen && (
              <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2" data-testid="vermietung-katalog-panel">
                <input className={feld + ' w-full'} placeholder="Artikelnummer oder Bezeichnung suchen, z. B. Lenkrolle" value={katalogSuche} onChange={(e) => void katalogSuchen(e.target.value)} data-testid="vermietung-katalog-suche" />
                {katalogTreffer.length > 0 && (
                  <ul className="mt-1 max-h-56 divide-y divide-slate-100 overflow-y-auto text-xs">
                    {katalogTreffer.map((a, i) => (
                      <li key={`${a.nr}-${i}`} className="flex items-center justify-between gap-2 py-1">
                        <span className="min-w-0"><span className="font-semibold text-slate-900">{a.nr}</span> {a.untertitel || a.gruppe}<span className="block text-[11px] text-slate-500">{a.liste}{katalogGewichtKg(a) ? ` · ${katalogGewichtKg(a)?.toLocaleString('de-DE')} kg` : ''}</span></span>
                        <button type="button" className="shrink-0 rounded border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-800" onClick={() => ausKatalog(a)}>übernehmen</button>
                      </li>
                    ))}
                  </ul>
                )}
                {katalogSuche.trim().length >= 2 && katalogTreffer.length === 0 && <p className="mt-1 text-xs text-slate-600">Kein Artikel gefunden.</p>}
              </div>
            )}
            {zeilen.length === 0 ? <p className="mt-2 text-xs text-slate-600">Noch keine Positionen. In diesem Bundle reicht der Entwurf; das Mietangebot (PDF) kommt im nächsten Bundle.</p> : (
              <table className="mt-2 w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-1 font-medium">Art</th><th className="py-1 font-medium">Artikel / Bezeichnung</th><th className="py-1 font-medium">Menge</th><th className="py-1 font-medium">Modell</th><th className="py-1 font-medium">Preis (€)</th><th className="py-1 font-medium" title="Leer = Mietzeitraum des Angebots">Eigener Mietzeitraum</th><th className="py-1 text-right font-medium">Netto Vorschau</th><th></th></tr></thead>
                <tbody className="divide-y divide-slate-200">
                  {zeilen.map((z, i) => (
                    <tr key={i} data-testid="vermietung-zeile-pos">
                      <td className="py-1.5 pr-2 text-xs text-slate-600">{z.kategorie === 'lager' ? 'Lager' : 'Fremd'}</td>
                      <td className="py-1.5 pr-2">
                        {z.kategorie === 'lager' ? (
                          <select className={feld + ' w-full'} value={z.inventory_id} disabled={!bearbeitbar} onChange={(e) => { const a = artikel.find((x) => x.id === e.target.value); zeileAendern(i, { inventory_id: e.target.value, sku: a?.sku ?? '', bezeichnung: a?.name ?? '', einheit: a?.unit ?? 'Stk.', einzelpreis: a?.unit_price ?? z.einzelpreis, preisText: String(a?.unit_price ?? z.einzelpreis).replace('.', ',') }) }}>
                            <option value="">—</option>
                            {artikel.map((a) => <option key={a.id} value={a.id}>{a.sku} – {a.name} (Bestand {a.quantity})</option>)}
                          </select>
                        ) : (
                          <input className={feld + ' w-full'} value={z.bezeichnung} placeholder="z. B. Bauzaun" disabled={!bearbeitbar} onChange={(e) => zeileAendern(i, { bezeichnung: e.target.value })} />
                        )}
                        {z.kategorie === 'fremd' && (z.sku || z.gewicht_kg) && (
                          <p className="mt-0.5 text-[11px] text-slate-500">{z.sku ? `Art.-Nr. ${z.sku}` : ''}{z.sku && z.gewicht_kg ? ' · ' : ''}{z.gewicht_kg ? `${z.gewicht_kg.toLocaleString('de-DE')} kg je Stück` : ''}</p>
                        )}
                      </td>
                      <td className="py-1.5 pr-2"><input className={feld + ' w-20 text-right'} value={z.mengeText} inputMode="decimal" disabled={!bearbeitbar} onChange={(e) => zeileAendern(i, { mengeText: e.target.value })} /></td>
                      <td className="py-1.5 pr-2"><select className={feld} value={z.preismodell} disabled={!bearbeitbar} onChange={(e) => { const m = e.target.value as Preismodell; zeileAendern(i, { preismodell: m, ...(m === 'listenanteil' && !z.satzText ? { satzText: String(STANDARD_MIETSATZ).replace('.', ',') } : {}) }) }} data-testid="vermietung-preismodell">{PREISMODELLE.map((m) => <option key={m} value={m}>{PREISMODELL_LABEL[m]}</option>)}</select>{z.preismodell === 'listenanteil' && <label className="mt-1 flex items-center gap-1 text-[11px] text-slate-600">Satz je Woche<input className={feld + ' w-16 text-right'} value={z.satzText ?? ''} inputMode="decimal" disabled={!bearbeitbar} onChange={(e) => zeileAendern(i, { satzText: e.target.value })} data-testid="vermietung-satz" />%</label>}</td>
                      <td className="py-1.5 pr-2"><input className={feld + ' w-24 text-right'} value={z.preisText} inputMode="decimal" placeholder={z.preismodell === 'listenanteil' ? 'Listenpreis' : undefined} disabled={!bearbeitbar} onChange={(e) => zeileAendern(i, { preisText: e.target.value })} /></td>
                      <td className="py-1.5 pr-2">
                        <div className="flex gap-1">
                          <input type="date" aria-label="Eigener Mietbeginn" title="Eigener Mietbeginn (leer = wie das Angebot)" className={feld + ' w-36'} value={z.von ?? ''} disabled={!bearbeitbar} onChange={(e) => zeileAendern(i, e.target.value ? { von: e.target.value } : { von: undefined, bis: undefined })} data-testid="vermietung-pos-von" />
                          <input type="date" aria-label="Eigenes Mietende" title="Eigenes Mietende (leer = Ende offen)" className={feld + ' w-36'} value={z.bis ?? ''} disabled={!bearbeitbar || !z.von} onChange={(e) => zeileAendern(i, { bis: e.target.value || undefined })} data-testid="vermietung-pos-bis" />
                        </div>
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums text-slate-700">{(() => { if (z.von && z.bis && z.bis < z.von) return <span className="text-red-700" data-testid="vermietung-pos-zeitraum-fehler" title="Das Mietende liegt vor dem Mietbeginn.">Mietende vor Mietbeginn</span>; const c = positionen[i] ? positionNettoCent(positionen[i], tageFuerPosition(positionen[i], tage)) : 0; return c === null ? <span className="text-amber-700">offen</span> : eur(centZuEuro(c)) })()}</td>
                      <td className="py-1.5 text-right">{bearbeitbar && <button type="button" onClick={() => zeileWeg(i)} className="text-xs text-red-700">entfernen</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900 px-3 py-2 text-white">
            <p className="text-xs" style={{ color: '#cbd5e1' }}>Mietzeit {tage !== null ? `${tage} Tage` : 'offen'}{summen.offenePositionen > 0 ? ` · ${summen.offenePositionen} Positionen ohne Zeit` : ''}</p>
            <p className="text-sm font-semibold tabular-nums" data-testid="vermietung-netto">Netto Vorschau: {eur(centZuEuro(summen.nettoCent))}</p>
          </div>

          {id && status === 'entwurf' && (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2" data-testid="vermietung-angebotsstand">
              <p className="text-sm font-semibold text-slate-900">Angebotsstand: <span className="font-normal" data-testid="vermietung-angebotsstand-text">{entscheidung === 'angenommen' ? 'Kunde hat angenommen' : entscheidung === 'abgelehnt' ? 'Kunde hat abgelehnt' : 'noch offen'}</span></p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={laedt || entscheidung === 'angenommen'} onClick={() => void entscheidungSetzen('angenommen')} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 disabled:opacity-50" data-testid="vermietung-angenommen">Kunde hat angenommen</button>
                <button type="button" disabled={laedt || entscheidung === 'abgelehnt'} onClick={() => void entscheidungSetzen('abgelehnt')} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 disabled:opacity-50" data-testid="vermietung-abgelehnt">Kunde hat abgelehnt</button>
                {entscheidung && <button type="button" disabled={laedt} onClick={() => void entscheidungSetzen('offen')} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800" data-testid="vermietung-entscheidung-offen">Zurück auf offen</button>}
              </div>
            </div>
          )}

          {id && status !== 'abgerechnet' && (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2" data-testid="vermietung-abrechnung">
              <p className="text-sm font-semibold text-slate-900">Mietrechnung</p>
              {abrListe.length > 0 && (
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white text-xs" data-testid="vermietung-abrechnungen">
                  {abrListe.map((a, i) => <li key={a.id} className="flex justify-between gap-2 px-2 py-1"><span>{datum(a.von)} – {datum(a.bis)} · {a.wochen} {a.wochen === 1 ? 'Woche' : 'Wochen'}</span><span className="tabular-nums">{a.invoice_number ?? ''}{a.invoice_id && <a href={`/rechnungen/${a.invoice_id}`} className="ml-1 text-sky-700 underline" data-testid="vermietung-rechnung-link">öffnen</a>}{a.invoice_id && <button type="button" onClick={() => void rechnungAlsPdf(String(a.invoice_id))} className="ml-1 text-sky-700 underline" data-testid="vermietung-rechnung-pdf">PDF</button>}{a.invoice_id && <button type="button" onClick={() => void rechnungVersenden(String(a.invoice_id))} className="ml-1 text-sky-700 underline" data-testid="vermietung-rechnung-senden-zeile">senden</button>} · {eur(Number(a.netto))} netto{i === abrListe.length - 1 && <button type="button" disabled={laedt} onClick={() => void zeitraumZuruecknehmen(a.id, `${datum(a.von)} – ${datum(a.bis)}`)} className="ml-2 text-red-700 underline disabled:opacity-50" data-testid="vermietung-zuruecknehmen" title="Zeitraum wieder freigeben (nur bei stornierter Rechnung)">Zeitraum freigeben</button>}</span></li>)}
                </ul>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <p className="text-xs text-slate-700">Von <span className="font-semibold">{datum(abrVon)}</span></p>
                <label className="block text-xs font-medium text-slate-600">Bis<input type="date" className={feld} value={abrBis} onChange={(e) => { setAbrBis(e.target.value); setAbrSicher(false) }} data-testid="vermietung-abr-bis" /></label>
              </div>
              {abrFehler.length > 0 && <p className="text-xs text-red-700" role="alert">{abrFehler[0]}</p>}
              {abrVorschau && (
                <p className="text-xs text-slate-700" data-testid="vermietung-abr-vorschau">{abrVorschau.wochen} {abrVorschau.wochen === 1 ? 'Woche' : 'Wochen'} · Netto {eur(centZuEuro(abrVorschau.nettoCent))} · {abrVorschau.zeilen.length} Positionen{abrVorschau.nettoCent <= 0 ? ' – nichts abzurechnen' : ''}</p>
              )}
              {!abrSicher ? (
                <button type="button" disabled={laedt || !abrVorschau || abrVorschau.nettoCent <= 0} onClick={() => setAbrSicher(true)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 disabled:opacity-50" data-testid="vermietung-abr-erstellen">Mietrechnung erstellen</button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-xs"><span className="text-slate-800">Rechnung über {abrVorschau ? eur(centZuEuro(abrVorschau.nettoCent)) : ''} netto für {datum(abrVon)} – {datum(abrBis)} jetzt erstellen? Das lässt sich nicht zurücknehmen.</span><button type="button" disabled={laedt} onClick={() => void mietrechnungErstellen()} className="h-9 rounded-lg px-3 text-sm font-semibold text-white" style={{ background: '#e8590c' }} data-testid="vermietung-abr-bestaetigen">Ja, erstellen</button><button type="button" onClick={() => setAbrSicher(false)} className="text-slate-600 underline">Abbrechen</button></div>
              )}
            </div>
          )}

          {id && (() => { const v = liste.find((x) => x.id === id); return v && v.positions.length > 0 ? (
            <MietPruefung vermietung={v} onAktualisiert={(neu) => { setListe((l) => l.map((x) => (x.id === v.id ? { ...x, ...neu } as Vermietung : x))); if (neu.status) setStatus(neu.status as VermietungStatus) }} />
          ) : null })()}

          <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white/95 px-1 py-2" data-testid="vermietung-speichern-leiste">
            {speicherFehler && <p role="alert" className="basis-full rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" data-testid="vermietung-speicherfehler">Nicht gespeichert: {speicherFehler}</p>}
            {bearbeitbar && <button type="button" disabled={laedt || speichertGerade} onClick={() => void speichern()} className="h-10 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-60" style={{ background: istGespeichert ? '#15803d' : '#e8590c' }} data-testid="vermietung-speichern" data-gespeichert={istGespeichert ? 'ja' : 'nein'}>{istGespeichert ? '✓ Gespeichert' : 'Entwurf speichern'}</button>}
            {bearbeitbar && id && <button type="button" disabled={laedt} onClick={() => void verwerfen()} className="h-10 rounded-lg border border-red-200 px-3 text-sm text-red-700" data-testid="vermietung-verwerfen">Entwurf verwerfen</button>}
            {id && <button type="button" disabled={laedt} onClick={() => void lieferscheinErzeugen()} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800" data-testid="vermietung-lieferschein">Lieferschein mit Teileliste (PDF)</button>}
            {id && <button type="button" disabled={laedt} onClick={() => void mietangebotErzeugen()} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800" data-testid="vermietung-angebot-pdf">Mietangebot (PDF)</button>}
            {id && <button type="button" disabled={laedt} onClick={() => void abErzeugen()} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800" data-testid="vermietung-ab-pdf">Auftragsbestätigung (PDF)</button>}
          </div>
        </div>
      )}
    </div>
  )
}
