'use client'

// ============================================================
// SCAFFOLD OS – Rechnungsakte
// Mitte: die Rechnung als PDF-Vorschau. Links: Reiter zum Bearbeiten (Neue Version, Bestellwerterhöhung,
// Teilabbau, Gutschrift, Zahlungen, Verlauf). Oben: PDF speichern, E-Rechnung, Versand.
// Alle Änderungen laufen über dieselben Schnittstellen wie in der Kundenakte (Storno + neue Version atomar).
// ============================================================

import { berechneForderung, mitBezugsGutschriften, forderungsStatus, FORDERUNGSSTATUS_LABEL } from '@/lib/forderung'
import { ladeXrechnung } from '@/lib/xrechnung-download'
import { fetchRechnungAnlegen } from '@/lib/rechnung-anlegen-client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { dokumentBlob, speichereDokument } from '@/lib/dokument-layout-pdf'
import { generateInvoicePDF, fmtEur, fmtDate, TYPE_LABEL, type Invoice, type Position } from '@/lib/invoice-pdf'
import { Download, FileText, Send, Link2, Pencil, PlusCircle, Scissors, ReceiptText, Euro, CheckCircle2, RotateCcw, Trash2, Paperclip } from 'lucide-react'
import { Titelleiste, Menueband, BandGruppe, BandKnopf, BaumKnoten, DokumentReiter, Statusleiste, Aufgabenbereich, WIN } from '@/components/win/Win'
import { ENTSCHEIDUNG_LABEL } from '@/lib/rechnung-pruefung'
import AnhangDialog from '@/components/rechnung/AnhangDialog'
import PositionDetails from '@/components/rechnung/PositionDetails'
import { aktualisierePosition } from '@/lib/rechnung-position'
import { lokalesDatumIso, datumPlusTage } from '@/lib/datum'
import { useRechnungVersenden } from '@/components/RechnungVersendenDialog'
import { type VersandEintrag } from '@/lib/versand-status'
import { fetchMitSchluessel } from '@/lib/idempotenz-client'

type Tab = 'rechnung' | 'version' | 'bestellwert' | 'teilabbau' | 'gutschrift' | 'zahlung' | 'verlauf'
const ANSICHTEN = [
  { key: 'vorschau', label: 'Vorschau' },
  { key: 'positionen', label: 'Positionen' },
  { key: 'zahlungen', label: 'Zahlungen' },
  { key: 'verlauf', label: 'Versand & Anhänge' },
]
const AUFGABEN_TITEL: Record<string, string> = { version: 'Positionen ändern', bestellwert: 'Bestellwerterhöhung', teilabbau: 'Teilabbau', gutschrift: 'Gutschrift', zahlung: 'Zahlung erfassen' }
const LEER: Position = { bezeichnung: '', menge: 1, einheit: 'Stk.', einzelpreis: 0 }
const feld = 'w-full px-2 py-1.5 border rounded-lg text-sm bg-white'
const knopf = 'rounded-full px-4 py-2 text-sm font-semibold'
const zahl = (v: unknown) => Number(String(v ?? '').replace(',', '.')) || 0

interface Zahlung { id: string; amount: number; payment_date: string; note: string | null }
interface PruefLink { id: string; token: string; label: string | null; created_at: string; expires_at: string; status: 'aktiv' | 'abgelaufen' | 'widerrufen' }
interface Pruefung { id: string; entscheidung: string; geprueft_von: string | null; kommentar: string | null; geprueft_am: string }
interface Mail { id: string; to_email: string; subject: string; sent_at: string }

function PositionenEditor({ positionen, setPositionen }: { positionen: Position[]; setPositionen: (p: Position[]) => void }) {
  const [detail, setDetail] = useState<Record<number, boolean>>({})
  const set = (i: number, k: keyof Position, v: string) =>
    setPositionen(positionen.map((p, n) => (n === i ? aktualisierePosition(p, k, v) : p)))
  return (
    <div className="space-y-2">
      <datalist id="geruest-ids-akte">
        {Array.from(new Set(positionen.map((x) => x.geruestId).filter((x): x is string => !!x))).map((g) => <option key={g} value={g} />)}
      </datalist>
      {positionen.map((p, i) => (
        <div key={i} className="rounded-xl border border-black/10 p-2 space-y-1.5">
          <input className={feld} placeholder="Bezeichnung" value={p.bezeichnung} onChange={(e) => set(i, 'bezeichnung', e.target.value)} />
          <div className="grid grid-cols-[1fr_70px_1fr_auto] gap-1.5 items-center">
            <input className={feld} type="number" step="any" value={p.menge} onChange={(e) => set(i, 'menge', e.target.value)} aria-label="Menge" />
            <input className={feld} value={p.einheit} onChange={(e) => set(i, 'einheit', e.target.value)} aria-label="Einheit" />
            <input className={feld} type="number" step="0.01" value={p.einzelpreis} onChange={(e) => set(i, 'einzelpreis', e.target.value)} aria-label="Einzelpreis" />
            <button type="button" onClick={() => setPositionen(positionen.filter((_, n) => n !== i))} className="text-red-600 text-sm px-1" aria-label="Position entfernen">✕</button>
          </div>
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setDetail((d) => ({ ...d, [i]: !d[i] }))} className="text-xs text-blue-600">{detail[i] ? 'Details ausblenden' : 'Details (Art, Maße, Gerüst-ID, Faktor)'}</button>
            <p className="text-xs text-[#6e6e73]">{fmtEur(p.menge * p.einzelpreis)} €</p>
          </div>
          {detail[i] && (
            <div className="grid grid-cols-12 gap-2">
              <PositionDetails p={p} geruestListeId="geruest-ids-akte" onFeld={(f, w) => set(i, f as keyof Position, w)}
                onMenge={(menge, einheit) => setPositionen(positionen.map((x, n) => (n === i ? { ...x, menge, einheit } : x)))} />
            </div>
          )}
        </div>
      ))}
      <button type="button" onClick={() => setPositionen([...positionen, { ...LEER }])} className="text-sm text-[#e8590c] font-medium">+ Position</button>
    </div>
  )
}

export default function RechnungAktePage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [inv, setInv] = useState<Invoice | null>(null)
  const [fehler, setFehler] = useState('')
  const [tab, setTab] = useState<Tab>('rechnung')
  const [ansicht, setAnsicht] = useState('vorschau')
  const [belege, setBelege] = useState<Invoice[]>([])
  // Offener Betrag erst, wenn Rechnungen UND Gutschriften geladen sind; bei Fehler wird keiner als verlässlich gezeigt
  const [belegeStatus, setBelegeStatus] = useState<'laed' | 'ok' | 'fehler'>('laed')
  const [baustelleName, setBaustelleName] = useState('')
  const [pdfUrl, setPdfUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [anhangOffen, setAnhangOffen] = useState(false)
  const [zahlungen, setZahlungen] = useState<Zahlung[]>([])
  const [mails, setMails] = useState<Mail[]>([])
  const [protokoll, setProtokoll] = useState<VersandEintrag[]>([])
  const [verlauf, setVerlauf] = useState<{ id: string; created_at: string; aktion: string; benutzer: string; grund: string | null; details: Record<string, unknown> | null }[]>([])
  const [verlaufHinweis, setVerlaufHinweis] = useState('')
  const [protokollHinweis, setProtokollHinweis] = useState('')
  const [pruefLinks, setPruefLinks] = useState<PruefLink[]>([])
  const [pruefungen, setPruefungen] = useState<Pruefung[]>([])
  // Formularzustände
  const [positionen, setPositionen] = useState<Position[]>([])
  const [prozent, setProzent] = useState('50')
  const [neuePos, setNeuePos] = useState<Position[]>([{ ...LEER }])
  const [gsBetrag, setGsBetrag] = useState('')
  const [gsGrund, setGsGrund] = useState('')
  const [zBetrag, setZBetrag] = useState('')
  const [zDatum, setZDatum] = useState(lokalesDatumIso())
  const [zNotiz, setZNotiz] = useState('')

  // Vorbelegung der Zahlung: zentral berechneter offener Betrag (mit Gutschriften)
  useEffect(() => {
    if (!inv || belegeStatus !== 'ok') { setZBetrag(''); return }
    const o = berechneForderung((belege.some((b) => b.id === inv.id) ? belege : [inv, ...belege]) as never[]).je.get(String(inv.id)) ?? (Number(inv.gross_amount) - Number(inv.paid_amount || 0))
    setZBetrag(String(Math.max(0, o)))
  }, [inv, belege, belegeStatus])

  const lade = useCallback(async () => {
    try {
      const r = await fetch(`/api/invoices?id=${id}`)
      const j = await r.json()
      if (!j.success) throw new Error(j.error)
      const i = j.invoice as Invoice
      setInv(i); setPositionen(structuredClone(i.positions || [])); setFehler('')
      setBelegeStatus('laed')
      fetch('/api/invoices').then((x) => x.json()).then((a) => {
        if (!a?.success) { setBelegeStatus('fehler'); return }
        const alle = a.invoices as Invoice[]
        // Belege der Baustelle bzw. die Rechnung selbst – plus ALLE Gutschriften, die sich per Rechnungsnummer darauf beziehen (auch ohne Baustelle)
        const auswahl = alle.filter((b) => i.project_id ? b.project_id === i.project_id : b.id === i.id)
        setBelege(mitBezugsGutschriften(auswahl, alle)); setBelegeStatus('ok')
      }).catch(() => setBelegeStatus('fehler'))
      if (i.project_id) fetch('/api/projects?id=' + i.project_id).then((x) => x.json()).then((pj) => setBaustelleName(pj?.project?.name || '')).catch(() => {}); else setBaustelleName('')
      fetch(`/api/invoice-payments?invoice_id=${i.id}`).then((x) => x.json()).then((p) => p?.success && setZahlungen(p.payments)).catch(() => {})
      fetch(`/api/invoices/pruef-link?invoice_id=${i.id}`).then((x) => x.json()).then((p) => { if (p?.success) { setPruefLinks(p.links || []); setPruefungen(p.pruefungen || []) } }).catch(() => {})
      fetch(`/api/invoice-dispatches?invoice_id=${i.id}`).then((x) => x.json()).then((p) => { if (p?.success) { setProtokoll(p.eintraege || []); setProtokollHinweis('') } else setProtokollHinweis(p?.error || '') }).catch(() => {})
      fetch(`/api/abrechnung-historie?invoice_id=${i.id}`).then((x) => x.json()).then((p) => { if (p?.success) { setVerlauf(p.eintraege || []); setVerlaufHinweis('') } else setVerlaufHinweis(p?.error || '') }).catch(() => {})
      fetch(`/api/email-log?invoice_numbers=${encodeURIComponent(i.invoice_number)}`).then((x) => x.json()).then((m) => m?.success && setMails(m.emails || [])).catch(() => {})
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen') }
  }, [id])
  useEffect(() => { void lade() }, [lade])

  // PDF-Vorschau (Mitte) – gleiche Erzeugung wie beim Speichern, damit Vorschau und Datei übereinstimmen
  useEffect(() => {
    if (!inv) return
    let url = ''
    let weg = false
    // Vorschau = Datei: inklusive angehängtem AGB-PDF, falls im Dokumenten-Maker eingestellt
    try { dokumentBlob(generateInvoicePDF(inv), 'rechnung').then((b) => { if (weg) return; url = URL.createObjectURL(b); setPdfUrl(url) }).catch(() => { if (!weg) setPdfUrl('') }) } catch { setPdfUrl('') }
    return () => { weg = true; if (url) URL.revokeObjectURL(url) }
  }, [inv])

  const typ = inv ? TYPE_LABEL[inv.invoice_type || 'standard'] : ''
  const storniert = inv?.status === 'storniert'
  const gutschrift = inv?.invoice_type === 'gutschrift'

  // Beleg anlegen; bei fehlender Freigabe darf der Admin mit Begründung überschreiben
  async function anlegen(body: Record<string, unknown>, grund?: string): Promise<Invoice | null> {
    const r = await fetchRechnungAnlegen('/api/invoices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, override_grund: grund || undefined }) })
    const j = await r.json()
    if (j.success) return j.invoice as Invoice
    if (j.code === 'FREIGABE_FEHLT_OVERRIDE_MOEGLICH') {
      const g = prompt(j.error + '\n\nBegründung für die Überschreibung eingeben:')
      if (g && g.trim()) return anlegen(body, g.trim())
      return null
    }
    throw new Error(j.error || 'Speichern fehlgeschlagen')
  }
  const lauf = async (f: () => Promise<void>) => { setBusy(true); try { await f() } catch (e) { alert('❌ ' + (e instanceof Error ? e.message : 'Fehlgeschlagen')) } finally { setBusy(false) } }
  const gehZu = (neu: Invoice) => { setTab('rechnung'); setAnsicht('vorschau'); router.push(`/rechnungen/${neu.id}`) }

  const basis = () => inv ? {
    project_id: inv.project_id, customer_id: inv.customer_id, customer_name: inv.customer_name, customer_address: inv.customer_address,
    tax_rate: inv.tax_rate, due_date: inv.due_date, geruest_nr: inv.geruest_nr || undefined, leistungsdatum: inv.leistungsdatum || undefined, leistung_von: inv.leistung_von || undefined,
  } : {}

  const neueVersion = (pos: Position[], notiz: string) => lauf(async () => {
    if (!inv) return
    const gueltig = pos.filter((p) => p.bezeichnung.trim() && p.menge > 0)
    if (!gueltig.length) { alert('Mindestens eine Position mit Bezeichnung und Menge.'); return }
    const neu = await anlegen({ ...basis(), invoice_type: inv.invoice_type === 'gutschrift' ? 'standard' : (inv.invoice_type || 'standard'),
      notes: `${notiz} Ersetzt ${inv.invoice_number}. ${inv.notes || ''}`.trim(), reference_invoice_number: inv.invoice_number, positions: gueltig, replace_invoice_id: inv.id })
    if (neu) { alert(`✅ Neue Version ${neu.invoice_number} angelegt, ${inv.invoice_number} ist storniert.`); gehZu(neu) }
  })

  const bestellwert = () => lauf(async () => {
    if (!inv) return
    const gueltig = neuePos.filter((p) => p.bezeichnung.trim() && p.menge > 0 && p.einzelpreis > 0)
    if (!gueltig.length) { alert('Mindestens eine Position mit Bezeichnung, Menge und Preis.'); return }
    const neu = await anlegen({ ...basis(), invoice_type: 'standard', reference_invoice_number: inv.invoice_number,
      notes: `Bestellwerterhöhung zu ${inv.invoice_number}`, positions: gueltig })
    if (neu) { alert(`✅ Rechnung ${neu.invoice_number} (Bestellwerterhöhung) angelegt.`); setNeuePos([{ ...LEER }]); gehZu(neu) }
  })

  const gutschriftAnlegen = () => lauf(async () => {
    if (!inv) return
    const betrag = zahl(gsBetrag)
    if (!gsGrund.trim() || betrag <= 0) { alert('Bitte Grund und Betrag (> 0) angeben.'); return }
    const neu = await anlegen({ ...basis(), due_date: lokalesDatumIso(), invoice_type: 'gutschrift', reference_invoice_number: inv.invoice_number,
      notes: `Bezug: ${inv.invoice_number}. ${gsGrund.trim()}`, positions: [{ bezeichnung: gsGrund.trim(), menge: 1, einheit: 'Stk.', einzelpreis: betrag }] })
    if (neu) { alert(`✅ Gutschrift ${neu.invoice_number} angelegt.`); setGsBetrag(''); setGsGrund(''); gehZu(neu) }
  })

  const zahlungErfassen = () => lauf(async () => {
    if (!inv) return
    const betrag = zahl(zBetrag)
    if (betrag <= 0) { alert('Bitte einen Betrag > 0 eingeben.'); return }
    const r = await fetchMitSchluessel('/api/invoice-payments', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoice_id: inv.id, amount: betrag, payment_date: zDatum, note: zNotiz.trim() || undefined }) })
    const j = await r.json()
    if (!j.success) throw new Error(j.error)
    setZNotiz(''); await lade()
  })

  const pruefLink = () => lauf(async () => {
    if (!inv) return
    const r = await fetch('/api/invoices/pruef-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoice_id: inv.id, tage: 30 }) })
    const j = await r.json()
    if (!j.success) throw new Error(j.error || 'Link konnte nicht erstellt werden.')
    const link = `${window.location.origin}/rechnung-pruefen/${j.link.token}`
    void lade()
    try { await navigator.clipboard.writeText(link); alert('✅ Prüflink (30 Tage gültig) in die Zwischenablage kopiert:\n\n' + link) }
    catch { prompt('Prüflink (30 Tage gültig) – bitte kopieren:', link) }
  })

  const linkKopieren = async (token: string) => {
    const link = `${window.location.origin}/rechnung-pruefen/${token}`
    try { await navigator.clipboard.writeText(link); alert('✅ Link kopiert:\n\n' + link) } catch { prompt('Link bitte kopieren:', link) }
  }
  const linkWiderrufen = (linkId: string) => lauf(async () => {
    if (!confirm('Prüflink widerrufen? Der Auftraggeber kann die Rechnung damit nicht mehr öffnen.')) return
    const r = await fetch(`/api/invoices/pruef-link?id=${linkId}`, { method: 'DELETE' })
    const j = await r.json()
    if (!j.success) throw new Error(j.error || 'Widerruf fehlgeschlagen.')
    await lade()
  })

  const bezahltUmschalten = () => lauf(async () => {
    if (!inv) return
    const neu = inv.status === 'bezahlt' ? 'offen' : 'bezahlt'
    const r = await fetch('/api/invoices', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: inv.id, status: neu, ...(neu === 'bezahlt' || neu === 'offen' ? { paid_amount: neu === 'bezahlt' ? Number(inv.gross_amount) : 0 } : {}) }) })
    const j = await r.json()
    if (!j.success) throw new Error(j.error)
    await lade()
  })

  const loeschen = () => lauf(async () => {
    if (!inv) return
    if (!confirm(`${typ} ${inv.invoice_number} wirklich löschen? Das kann nicht rückgängig gemacht werden.`)) return
    const r = await fetch(`/api/invoices?id=${inv.id}`, { method: 'DELETE' })
    const j = await r.json()
    if (!j.success) throw new Error(j.error)
    router.push(inv.project_id && inv.customer_id ? `/kunden/${inv.customer_id}?baustelle=${inv.project_id}` : '/rechnungen')
  })

  const pdfSpeichern = () => { if (inv) void speichereDokument(generateInvoicePDF(inv), 'rechnung', `${typ}_${inv.invoice_number}.pdf`) }

  const zugferd = () => lauf(async () => {
    if (!inv) return
    const r = await fetch('/api/invoices/zugferd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoice_id: inv.id }) })
    const j = await r.json()
    if (!j.success) throw new Error(j.error + (j.details?.length ? '\n\n' + j.details.map((d: { field: string; message: string }) => `• ${d.field}: ${d.message}`).join('\n') : ''))
    const a = document.createElement('a')
    a.href = 'data:application/pdf;base64,' + j.pdfBase64
    a.download = `${typ}_${inv.invoice_number}_ZUGFeRD.pdf`
    a.click()
  })

  const xrechnung = () => lauf(async () => { if (inv) await ladeXrechnung(inv.id) })

  // Versand über den zentralen Dialog; Vorschlag: zuletzt benutzte Adresse, sonst E-Mail aus dem Kundenstamm
  const versand = useRechnungVersenden(() => { void lade() })
  const versenden = () => lauf(async () => {
    if (!inv) return
    let vorschlag = mails.find((m) => m.to_email)?.to_email || ''
    if (!vorschlag && inv.customer_id) {
      try { const k = await (await fetch('/api/kunden?id=' + inv.customer_id)).json(); vorschlag = k?.kunden?.[0]?.email || '' } catch { /* keine Vorbelegung */ }
    }
    versand.starten(inv, vorschlag)
  })

  if (fehler) return <div className="p-6"><p className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3">{fehler}</p><Link href="/rechnungen" className="text-sm text-[#e8590c] mt-3 inline-block">← Zur Rechnungsliste</Link></div>
  if (!inv) return <p className="p-6 text-[#6e6e73]">Lade Rechnung …</p>

  const zurueck = inv.project_id && inv.customer_id ? `/kunden/${inv.customer_id}?baustelle=${inv.project_id}` : inv.customer_id ? `/kunden/${inv.customer_id}` : '/rechnungen'
  // Offener Betrag zentral (lib/forderung.ts) aus allen Belegen; solange nicht geladen (oder bei Ladefehler): kein Betrag
  const forderungBereit = belegeStatus === 'ok'
  const forderungRechnung = forderungBereit ? berechneForderung(belege.some((b) => b.id === inv.id) ? belege : [inv, ...belege]) : null
  const offenZ: number | null = forderungRechnung ? (forderungRechnung.je.get(String(inv.id)) ?? 0) : null
  const offen = offenZ ?? 0
  const offenText = (n: number) => (offenZ === null ? (belegeStatus === 'laed' ? '…' : 'nicht verfügbar') : `${fmtEur(Math.max(0, n))} €`)
  const gesperrt = storniert ? 'Diese Rechnung ist storniert – bitte in der aktuellen Version arbeiten.' : ''
  const statusText = storniert ? 'storniert' : forderungRechnung ? FORDERUNGSSTATUS_LABEL[forderungsStatus(inv as never, offen, forderungRechnung.gutschriftJe.get(String(inv.id)) ?? 0)] : (belegeStatus === 'laed' ? '…' : 'nicht verfügbar')
  const ic = 'w-5 h-5'
  const aufgabe = tab === 'rechnung' ? null : tab
  const waehle = (t: Tab) => { setTab(tab === t ? 'rechnung' : t); if (t === 'version' || t === 'teilabbau') setPositionen(structuredClone(inv.positions || [])) }
  const eingabe = 'w-full px-2 py-1.5 border rounded text-sm bg-white'
  const primaer = 'w-full rounded px-3 py-2 text-sm font-semibold text-white disabled:opacity-40'

  return (
    <div className="flex flex-col h-full min-h-[600px]" style={{ background: WIN.grund, color: WIN.text }}>
      {versand.dialog}
      <Titelleiste titel="Rechnung" untertitel={`${typ} ${inv.invoice_number} · ${inv.customer_name}`} rechts={<Link href={zurueck} className="text-xs opacity-80 hover:opacity-100">✕ Schließen</Link>} />

      {/* Menüband */}
      <Menueband>
        <BandGruppe name="Dokument">
          <BandKnopf icon={<Download className={ic} />} label="PDF speichern" onClick={pdfSpeichern} />
          <BandKnopf icon={<FileText className={ic} />} label="E-Rechnung laden" onClick={zugferd} disabled={busy} titel="PDF mit eingebetteter E-Rechnung (ZUGFeRD)" />
          <BandKnopf icon={<FileText className={ic} />} label="XRechnung laden" onClick={xrechnung} disabled={busy} titel="Reine XML-Rechnung (XRechnung), z. B. für Behörden" />
          <BandKnopf icon={<Paperclip className={ic} />} label="Anhänge" onClick={() => setAnhangOffen(true)} />
        </BandGruppe>
        <BandGruppe name="Versand">
          <BandKnopf icon={<Send className={ic} />} label="Per E-Mail senden" onClick={versenden} disabled={busy || storniert} titel="Mit E-Rechnung, wenn möglich" />
          <BandKnopf icon={<Link2 className={ic} />} label="Prüflink" onClick={pruefLink} disabled={busy || storniert || gutschrift} />
        </BandGruppe>
        <BandGruppe name="Bearbeiten">
          <BandKnopf icon={<Pencil className={ic} />} label="Positionen ändern" onClick={() => waehle('version')} aktiv={tab === 'version'} disabled={storniert} />
          <BandKnopf icon={<PlusCircle className={ic} />} label="Bestellwert-erhöhung" onClick={() => waehle('bestellwert')} aktiv={tab === 'bestellwert'} disabled={storniert} />
          <BandKnopf icon={<Scissors className={ic} />} label="Teilabbau" onClick={() => waehle('teilabbau')} aktiv={tab === 'teilabbau'} disabled={storniert || gutschrift} />
          <BandKnopf icon={<ReceiptText className={ic} />} label="Gutschrift" onClick={() => waehle('gutschrift')} aktiv={tab === 'gutschrift'} disabled={storniert || gutschrift} />
        </BandGruppe>
        <BandGruppe name="Zahlung">
          <BandKnopf icon={<Euro className={ic} />} label="Zahlung erfassen" onClick={() => waehle('zahlung')} aktiv={tab === 'zahlung'} disabled={storniert || gutschrift} />
          <BandKnopf icon={inv.status === 'bezahlt' ? <RotateCcw className={ic} /> : <CheckCircle2 className={ic} />} label={inv.status === 'bezahlt' ? 'Wieder offen' : 'Als bezahlt'} onClick={bezahltUmschalten} disabled={busy || storniert || gutschrift} />
        </BandGruppe>
        <BandGruppe name="Verwalten">
          <BandKnopf icon={<Trash2 className={ic} />} label="Löschen" onClick={loeschen} disabled={busy} gefahr />
        </BandGruppe>
      </Menueband>

      <div className={`flex-1 min-h-0 grid lg:grid-cols-[340px_1fr] ${aufgabe ? 'xl:grid-cols-[340px_1fr_400px]' : ''}`}>
        {/* Links: Baumansicht */}
        <nav className="hidden lg:block border-r overflow-y-auto bg-white" style={{ borderColor: WIN.rand }}>
          <div className="px-3 py-2 text-[11px] uppercase tracking-wide" style={{ color: WIN.textGedaempft }}>Navigation</div>
          <BaumKnoten ebene={0} symbol="👤" label={inv.customer_name} href={inv.customer_id ? `/kunden/${inv.customer_id}` : undefined} />
          {inv.project_id && <BaumKnoten ebene={1} symbol="🏗" label={baustelleName || 'Baustelle'} href={inv.customer_id ? `/kunden/${inv.customer_id}?baustelle=${inv.project_id}` : undefined} />}
          <div className="px-3 pt-2 pb-1 text-[11px] uppercase tracking-wide" style={{ color: WIN.textGedaempft, paddingLeft: 8 + 2 * 14 }}>Rechnungen</div>
          {[...belege].sort((a, b) => a.invoice_number.localeCompare(b.invoice_number)).map((b) => (
            <BaumKnoten key={b.id} ebene={2} symbol={b.invoice_type === 'gutschrift' ? '↩' : '🧾'} label={`${b.invoice_number}${b.status === 'storniert' ? ' (storniert)' : ''}`} aktiv={b.id === inv.id} href={`/rechnungen/${b.id}`} rechts={`${fmtEur(Number(b.gross_amount))} €`} />
          ))}
          {inv.project_id && inv.customer_id && <BaumKnoten ebene={1} symbol="📋" label="Leistungsverzeichnis" href={`/kunden/${inv.customer_id}?baustelle=${inv.project_id}&tab=lv`} />}
        </nav>

        {/* Mitte: Dokument mit Reitern */}
        <main className="flex flex-col min-h-0 min-w-0">
          <DokumentReiter reiter={ANSICHTEN} aktiv={ansicht} onWahl={setAnsicht} />
          <div className="flex-1 min-h-0 overflow-auto bg-white border-x border-b m-0" style={{ borderColor: WIN.rand }}>
            {ansicht === 'vorschau' && (pdfUrl
              ? <iframe title={`${typ} ${inv.invoice_number}`} src={pdfUrl} className="w-full h-full min-h-[60vh]" />
              : <p className="p-6 text-sm" style={{ color: WIN.textGedaempft }}>Vorschau nicht verfügbar – „PDF speichern“ funktioniert trotzdem.</p>)}

            {ansicht === 'positionen' && (
              <div className="p-4 text-sm space-y-3">
                <p><span style={{ color: WIN.textGedaempft }}>Kunde:</span> {inv.customer_name}{inv.customer_address ? `, ${inv.customer_address}` : ''} · <span style={{ color: WIN.textGedaempft }}>Datum:</span> {fmtDate(inv.invoice_date)} · <span style={{ color: WIN.textGedaempft }}>fällig:</span> {fmtDate(inv.due_date)}{inv.geruest_nr ? ` · Gerüst ${inv.geruest_nr}` : ''}{inv.leistungsdatum ? (inv.leistung_von && inv.leistung_von < inv.leistungsdatum ? ` · Leistungszeitraum ${fmtDate(inv.leistung_von)} – ${fmtDate(inv.leistungsdatum)}` : ` · Leistungsdatum ${fmtDate(inv.leistungsdatum)}`) : ''}{inv.reference_invoice_number ? ` · Bezug ${inv.reference_invoice_number}` : ''}</p>
                <table className="w-full border-collapse">
                  <thead><tr className="text-left text-xs" style={{ background: WIN.grund, color: WIN.textGedaempft }}><th className="p-2 border" style={{ borderColor: WIN.rand }}>Bezeichnung</th><th className="p-2 border text-right" style={{ borderColor: WIN.rand }}>Menge</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>Einheit</th><th className="p-2 border text-right" style={{ borderColor: WIN.rand }}>Einzelpreis</th><th className="p-2 border text-right" style={{ borderColor: WIN.rand }}>Gesamt</th></tr></thead>
                  <tbody>
                    {(inv.positions || []).map((p, i) => (
                      <tr key={i} className="hover:bg-[#f3f5f7]"><td className="p-2 border" style={{ borderColor: WIN.randHell }}>{p.bezeichnung}{p.geruestId ? <span className="text-xs ml-2" style={{ color: WIN.textGedaempft }}>[{p.geruestId}]</span> : null}</td><td className="p-2 border text-right tabular-nums" style={{ borderColor: WIN.randHell }}>{p.menge}</td><td className="p-2 border" style={{ borderColor: WIN.randHell }}>{p.einheit}</td><td className="p-2 border text-right tabular-nums" style={{ borderColor: WIN.randHell }}>{fmtEur(p.einzelpreis)} €</td><td className="p-2 border text-right tabular-nums" style={{ borderColor: WIN.randHell }}>{fmtEur(p.menge * p.einzelpreis)} €</td></tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr><td colSpan={4} className="p-2 text-right" style={{ color: WIN.textGedaempft }}>Netto</td><td className="p-2 text-right tabular-nums">{fmtEur(Number(inv.net_amount))} €</td></tr>
                    <tr><td colSpan={4} className="p-2 text-right" style={{ color: WIN.textGedaempft }}>USt {inv.tax_rate} %</td><td className="p-2 text-right tabular-nums">{fmtEur(Number(inv.tax_amount))} €</td></tr>
                    <tr className="font-semibold"><td colSpan={4} className="p-2 text-right">Brutto</td><td className="p-2 text-right tabular-nums">{fmtEur(Number(inv.gross_amount))} €</td></tr>
                  </tfoot>
                </table>
                {inv.pruef_status && <p className="rounded px-3 py-2" style={{ background: WIN.grund }}>Prüfung durch den Auftraggeber: <strong>{inv.pruef_status === 'akzeptiert' ? 'akzeptiert' : inv.pruef_status === 'aenderung' ? 'Änderung gewünscht' : 'abgelehnt'}</strong>{inv.geprueft_von ? ` von ${inv.geprueft_von}` : ''}{inv.geprueft_am ? ` am ${new Date(inv.geprueft_am).toLocaleDateString('de-DE')}` : ''}</p>}
                {inv.notes && <p className="text-xs whitespace-pre-line" style={{ color: WIN.textGedaempft }}>{inv.notes}</p>}
              </div>
            )}

            {ansicht === 'zahlungen' && (
              <div className="p-4 text-sm space-y-2">
                <p>Offen: <strong data-testid="offen-betrag">{offenText(offen)}</strong> von {fmtEur(Number(inv.gross_amount))} €</p>
                <table className="w-full border-collapse">
                  <thead><tr className="text-left text-xs" style={{ background: WIN.grund, color: WIN.textGedaempft }}><th className="p-2 border" style={{ borderColor: WIN.rand }}>Datum</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>Notiz</th><th className="p-2 border text-right" style={{ borderColor: WIN.rand }}>Betrag</th></tr></thead>
                  <tbody>
                    {zahlungen.map((z) => <tr key={z.id}><td className="p-2 border" style={{ borderColor: WIN.randHell }}>{fmtDate(z.payment_date)}</td><td className="p-2 border" style={{ borderColor: WIN.randHell }}>{z.note || ''}</td><td className="p-2 border text-right tabular-nums" style={{ borderColor: WIN.randHell }}>{fmtEur(Number(z.amount))} €</td></tr>)}
                    {zahlungen.length === 0 && <tr><td colSpan={3} className="p-3" style={{ color: WIN.textGedaempft }}>Noch keine Zahlung erfasst.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}

            {ansicht === 'verlauf' && (
              <div className="p-4 text-sm space-y-2">
                <button onClick={() => setAnhangOffen(true)} className="rounded border px-3 py-1.5" style={{ borderColor: WIN.rand }}>📎 Anhänge verwalten (Bilder, Videos, Dateien)</button>
                <h3 className="font-semibold pt-3">Versandprotokoll</h3>
                {protokollHinweis && <p className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">⚠️ {protokollHinweis}</p>}
                <table className="w-full border-collapse" data-testid="versandprotokoll">
                  <thead><tr className="text-left text-xs" style={{ background: WIN.grund, color: WIN.textGedaempft }}>
                    <th className="p-2 border" style={{ borderColor: WIN.rand }}>Zeit</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>Art</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>An</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>Format</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>Ergebnis</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>Prüfsumme</th>
                  </tr></thead>
                  <tbody>
                    {protokoll.map((e) => (
                      <tr key={e.id}>
                        <td className="p-2 border whitespace-nowrap" style={{ borderColor: WIN.randHell }}>{new Date(e.created_at).toLocaleString('de-DE')}</td>
                        <td className="p-2 border" style={{ borderColor: WIN.randHell }}>{e.kind === 'mahnung' ? 'Mahnung' : 'Rechnung'}</td>
                        <td className="p-2 border" style={{ borderColor: WIN.randHell }}>{e.to_email || '–'}</td>
                        <td className="p-2 border" style={{ borderColor: WIN.randHell }}>{e.format === 'zugferd' ? 'ZUGFeRD (E-Rechnung)' : e.format === 'xrechnung' ? 'XRechnung (XML)' : e.format === 'pdf' ? 'normale PDF' : '–'}</td>
                        <td className="p-2 border" style={{ borderColor: WIN.randHell, color: e.status === 'versendet' ? '#1a7f37' : '#b42318' }}>{e.status === 'versendet' ? 'Versendet' : 'Fehlgeschlagen'}{e.error ? <span className="block text-xs">{e.error}</span> : null}</td>
                        <td className="p-2 border font-mono text-[11px]" style={{ borderColor: WIN.randHell }} title={e.dokument_hash || ''}>{e.dokument_hash ? e.dokument_hash.slice(0, 12) + '…' : '–'}</td>
                      </tr>
                    ))}
                    {protokoll.length === 0 && <tr><td colSpan={6} className="p-3" style={{ color: WIN.textGedaempft }}>Kein Versand protokolliert. Versendet vor dem Protokoll oder außerhalb von SCAFFOLD OS? Das ist nicht erkennbar.</td></tr>}
                  </tbody>
                </table>

                <h3 className="font-semibold pt-4">Änderungsverlauf</h3>
                {verlaufHinweis && <p className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">⚠️ {verlaufHinweis}</p>}
                <table className="w-full border-collapse mt-2" data-testid="aenderungsverlauf">
                  <thead><tr className="text-left text-xs" style={{ background: WIN.grund, color: WIN.textGedaempft }}>
                    <th className="p-2 border" style={{ borderColor: WIN.rand }}>Zeit</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>Benutzer</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>Vorgang</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>Grund / Abweichung</th>
                  </tr></thead>
                  <tbody>
                    {verlauf.map((v) => {
                      const abw = Array.isArray((v.details as { abweichungen?: { text: string }[] } | null)?.abweichungen) ? ((v.details as { abweichungen: { text: string }[] }).abweichungen) : [];
                      const st = (v.details as { status?: { von?: string; auf?: string } } | null)?.status;
                      return (
                        <tr key={v.id}>
                          <td className="p-2 border whitespace-nowrap" style={{ borderColor: WIN.randHell }}>{new Date(v.created_at).toLocaleString('de-DE')}</td>
                          <td className="p-2 border" style={{ borderColor: WIN.randHell }}>{v.benutzer}</td>
                          <td className="p-2 border" style={{ borderColor: WIN.randHell }}>{({ rechnung_angelegt: 'Rechnung angelegt', neue_version: 'Neue Version angelegt', gutschrift_angelegt: 'Gutschrift angelegt', zahlung_geaendert: 'Zahlung geändert', status_geaendert: 'Status geändert', storniert: 'Storniert', geloescht: 'Gelöscht', abweichung_freigegeben: 'Abweichung freigegeben', auftragswert_geaendert: 'Auftragswert geändert' } as Record<string, string>)[v.aktion] || v.aktion}{st && st.von !== st.auf ? <span className="block text-xs" style={{ color: WIN.textGedaempft }}>{st.von} → {st.auf}</span> : null}</td>
                          <td className="p-2 border" style={{ borderColor: WIN.randHell }}>{v.grund ? <strong>{v.grund}</strong> : '–'}{abw.map((a, i) => <span key={i} className="block text-xs text-amber-800">⚠️ {a.text}</span>)}</td>
                        </tr>
                      );
                    })}
                    {verlauf.length === 0 && <tr><td colSpan={4} className="p-3" style={{ color: WIN.textGedaempft }}>Noch keine Änderungen aufgezeichnet.</td></tr>}
                  </tbody>
                </table>

                <h3 className="font-semibold pt-4">Mailverlauf</h3>
                <table className="w-full border-collapse mt-2">
                  <thead><tr className="text-left text-xs" style={{ background: WIN.grund, color: WIN.textGedaempft }}><th className="p-2 border" style={{ borderColor: WIN.rand }}>Gesendet am</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>An</th></tr></thead>
                  <tbody>
                    {mails.map((m) => <tr key={m.id}><td className="p-2 border" style={{ borderColor: WIN.randHell }}>{new Date(m.sent_at).toLocaleString('de-DE')}</td><td className="p-2 border" style={{ borderColor: WIN.randHell }}>{m.to_email}</td></tr>)}
                    {mails.length === 0 && <tr><td colSpan={2} className="p-3" style={{ color: WIN.textGedaempft }}>Noch nicht versendet.</td></tr>}
                  </tbody>
                </table>

                <h3 className="font-semibold pt-4">Prüflinks</h3>
                <table className="w-full border-collapse">
                  <thead><tr className="text-left text-xs" style={{ background: WIN.grund, color: WIN.textGedaempft }}>
                    <th className="p-2 border" style={{ borderColor: WIN.rand }}>Erstellt</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>Gültig bis</th><th className="p-2 border" style={{ borderColor: WIN.rand }}>Status</th><th className="p-2 border" style={{ borderColor: WIN.rand }}></th>
                  </tr></thead>
                  <tbody>
                    {pruefLinks.map((l) => (
                      <tr key={l.id}>
                        <td className="p-2 border" style={{ borderColor: WIN.randHell }}>{new Date(l.created_at).toLocaleDateString('de-DE')}{l.label ? ` · ${l.label}` : ''}</td>
                        <td className="p-2 border" style={{ borderColor: WIN.randHell }}>{new Date(l.expires_at).toLocaleDateString('de-DE')}</td>
                        <td className="p-2 border" style={{ borderColor: WIN.randHell }}>{l.status === 'aktiv' ? 'Aktiv' : l.status === 'abgelaufen' ? 'Abgelaufen' : 'Widerrufen'}</td>
                        <td className="p-2 border text-right whitespace-nowrap" style={{ borderColor: WIN.randHell }}>
                          {l.status === 'aktiv' && <>
                            <button onClick={() => linkKopieren(l.token)} className="rounded border px-2 py-1 mr-1" style={{ borderColor: WIN.rand }}>Link kopieren</button>
                            <button disabled={busy} onClick={() => linkWiderrufen(l.id)} className="rounded border px-2 py-1 text-red-600" style={{ borderColor: WIN.rand }}>Widerrufen</button>
                          </>}
                        </td>
                      </tr>
                    ))}
                    {pruefLinks.length === 0 && <tr><td colSpan={4} className="p-3" style={{ color: WIN.textGedaempft }}>Noch kein Prüflink erstellt (oben im Menüband „Prüflink“).</td></tr>}
                  </tbody>
                </table>

                {pruefungen.length > 0 && (
                  <>
                    <h3 className="font-semibold pt-4">Rückmeldungen des Auftraggebers</h3>
                    <ul className="space-y-1">
                      {pruefungen.map((p) => (
                        <li key={p.id} className="rounded border p-2" style={{ borderColor: WIN.randHell }}>
                          <span className="font-medium">{(ENTSCHEIDUNG_LABEL as Record<string, string>)[p.entscheidung] || p.entscheidung}</span>{p.geprueft_von ? ` · ${p.geprueft_von}` : ''} · {new Date(p.geprueft_am).toLocaleString('de-DE')}
                          {p.kommentar && <p className="text-xs mt-1" style={{ color: WIN.textGedaempft }}>{p.kommentar}</p>}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </div>
        </main>

        {/* Rechts: Aufgabenbereich */}
        {aufgabe && (
          <Aufgabenbereich titel={AUFGABEN_TITEL[aufgabe]} onZu={() => setTab('rechnung')}>
            {gesperrt && <p className="text-sm text-red-600">{gesperrt}</p>}

            {aufgabe === 'version' && (
              <>
                <p className="text-xs" style={{ color: WIN.textGedaempft }}>Es entsteht eine neue Rechnung, {inv.invoice_number} wird automatisch storniert.</p>
                <PositionenEditor positionen={positionen} setPositionen={setPositionen} />
                <button disabled={busy || storniert} onClick={() => neueVersion(positionen, '')} className={primaer} style={{ background: WIN.akzent }}>Als neue Version speichern</button>
              </>
            )}

            {aufgabe === 'teilabbau' && (
              <>
                <p className="text-xs" style={{ color: WIN.textGedaempft }}>Wie viel Prozent sind abgebaut? Die Mengen werden auf den Rest gekürzt, danach kannst du jede Position anpassen. Die alte Rechnung wird storniert.</p>
                <div className="flex gap-2 items-center">
                  <input className={`${eingabe} w-20`} value={prozent} onChange={(e) => setProzent(e.target.value)} inputMode="decimal" aria-label="Prozent abgebaut" /> <span className="text-sm">% abgebaut</span>
                  <button type="button" onClick={() => {
                    const p = zahl(prozent)
                    if (!(p > 0 && p <= 100)) { alert('Bitte eine Zahl zwischen 1 und 100 eingeben.'); return }
                    setPositionen((inv.positions || []).map((x) => ({ ...x, menge: Math.round(Number(x.menge) * ((100 - p) / 100) * 100) / 100 })))
                  }} className="rounded border px-3 py-1.5 text-sm" style={{ borderColor: WIN.rand }}>Kürzen</button>
                </div>
                <PositionenEditor positionen={positionen} setPositionen={setPositionen} />
                <button disabled={busy || storniert} onClick={() => neueVersion(positionen, `Teilabbau: ${zahl(prozent)} % abgebaut.`)} className={primaer} style={{ background: WIN.akzent }}>Gekürzte Rechnung speichern</button>
              </>
            )}

            {aufgabe === 'bestellwert' && (
              <>
                <p className="text-xs" style={{ color: WIN.textGedaempft }}>Zusätzliche Leistungen: eigene Rechnung mit Bezug auf {inv.invoice_number}. Die bestehende Rechnung bleibt unverändert.</p>
                <PositionenEditor positionen={neuePos} setPositionen={setNeuePos} />
                <button disabled={busy || storniert} onClick={bestellwert} className={primaer} style={{ background: WIN.akzent }}>Rechnung für Mehrleistung anlegen</button>
              </>
            )}

            {aufgabe === 'gutschrift' && (
              <>
                <p className="text-xs" style={{ color: WIN.textGedaempft }}>Betrag gutschreiben (z. B. Rabatt, Korrektur). Eigener Beleg mit Bezug auf {inv.invoice_number}.</p>
                <input className={eingabe} placeholder="Grund" value={gsGrund} onChange={(e) => setGsGrund(e.target.value)} />
                <input className={eingabe} placeholder="Betrag netto (€)" inputMode="decimal" value={gsBetrag} onChange={(e) => setGsBetrag(e.target.value)} />
                <button disabled={busy || storniert || gutschrift} onClick={gutschriftAnlegen} className={primaer} style={{ background: WIN.akzent }}>Gutschrift anlegen</button>
              </>
            )}

            {aufgabe === 'zahlung' && (
              <>
                <p className="text-sm">Offen: <strong>{offenText(offen)}</strong></p>
                <input className={eingabe} inputMode="decimal" value={zBetrag} onChange={(e) => setZBetrag(e.target.value)} aria-label="Betrag" />
                <input className={eingabe} type="date" value={zDatum} onChange={(e) => setZDatum(e.target.value)} aria-label="Zahlungsdatum" />
                <input className={eingabe} placeholder="Notiz (optional)" value={zNotiz} onChange={(e) => setZNotiz(e.target.value)} />
                <button disabled={busy || storniert || gutschrift} onClick={zahlungErfassen} className={primaer} style={{ background: WIN.akzent }}>Zahlung erfassen</button>
              </>
            )}
          </Aufgabenbereich>
        )}
      </div>

      <Statusleiste
        links={<><span>{typ} {inv.invoice_number}</span><span>Status: <strong>{statusText}</strong></span><span>Fällig: {fmtDate(inv.due_date)}</span></>}
        rechts={<><span>Netto {fmtEur(Number(inv.net_amount))} €</span><span>Brutto <strong>{fmtEur(Number(inv.gross_amount))} €</strong></span>{!storniert && (offenZ === null ? <span>Offen {offenText(0)}</span> : offen > 0 && <span>Offen {fmtEur(offen)} €</span>)}</>}
      />
      {anhangOffen && <AnhangDialog invoiceId={inv.id} rechnungsNr={inv.invoice_number} positionen={inv.positions || []} onClose={() => setAnhangOffen(false)} />}
    </div>
  )
}
