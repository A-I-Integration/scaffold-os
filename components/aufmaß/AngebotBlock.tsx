'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, Download, Eye, FileText, Mail, Pencil, X } from 'lucide-react'
import AbsenderWahl from '@/components/AbsenderWahl'
import AbMailFormular from '@/components/aufmaß/AbMailFormular'
import NachunternehmerBeauftragen from '@/components/NachunternehmerBeauftragen'
import LagerAutomatikHinweis from '@/components/LagerAutomatikHinweis'
import { absenderFeld } from '@/lib/mail-absender-wahl'
import { angebotStandAusProjekt, angebotDateiname, angebotVorschau, mitVorgaben, ANGEBOT_STATUS_TEXT, PREISBASIS_TEXT, type AngebotStatus } from '@/lib/angebot-aus-projekt'
import { hatLvPreise } from '@/lib/lv-preise'
import { istGueltigeEmail } from '@/lib/email-verlauf'
import { leseAngebotVersand, pruefeVersand, versandText, VERSAND_WEGE, type AngebotVersand } from '@/lib/angebot-versand'
import { lokalesDatumIso } from '@/lib/datum'
import { datumDe, erinnerungAusFirma, fristStand, fristZaehlt, gueltigBisAb, haltefristAusFirma, istIsoTag, leseAngebotGueltigBis } from '@/lib/angebot-haltefrist'
import { sichereAngebotErinnerung } from '@/lib/angebot-erinnerung-client'
import { ansprechpartnerFuer, empfaengerFuer, type KontaktKurz } from '@/lib/kunden-zustaendigkeit'
import { aktuellerStand, leseFassungen, mitNeuerFassung, type AngebotFassung } from '@/lib/angebot-fassungen'
import AngebotFassungenListe from '@/components/aufmaß/AngebotFassungenListe'
import { useKundenAbsagen } from '@/lib/use-kunden-absagen'

// Angebot im Projekt: Wert, Stand, Vorschau, PDF und Versand direkt im Cockpit, ohne Wechsel auf die Seite „Schritt 6“.
// Das PDF entsteht aus dem gespeicherten Stand mit denselben Bausteinen wie in Schritt 6 (lib/angebot-pdf, lib/dokument-layout-pdf).
// Preise, Mietregel und Zusatzpositionen werden weiter in Schritt 6 bearbeitet; dorthin führt ein Link.
const AKZENT = '#e8590c'
const eur = (n: number) => (Number(n) || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

export default function AngebotBlock({ projektId, projekt, darfBuero, kundeEmail, onStatus, onNeuLaden, onData }: {
  projektId: string
  projekt: { name?: unknown; data?: Record<string, unknown> | null; customer_id?: string | null }
  /** Büro (Chef, Disposition): darf das Angebot versenden */
  darfBuero: boolean
  /** E-Mail des Kunden aus dem Kundenstamm (Vorbelegung, falls Schritt 1 keine hat) */
  kundeEmail?: string | null
  /** nach dem Versand oder der Annahme: neuer Angebotsstatus (im Projekt gespeichert) */
  onStatus?: (status: AngebotStatus) => void
  /** nach der Annahme: das Projekt neu laden (Lager-Ergebnis, Phase und AB-Nummer entstehen auf dem Server) */
  onNeuLaden?: () => void
  /** nach dem Speichern von Preisbasis oder Mietregel: die geänderten Projektdaten */
  onData?: (teil: Record<string, unknown>) => void
}) {
  const [firma, setFirma] = useState<Record<string, unknown> | null>(null)
  useEffect(() => {
    let aktiv = true
    fetch('/api/company').then((r) => r.json()).then((j) => { if (aktiv && j?.success) setFirma(j.company || null) }).catch(() => { /* Angebot ohne Firmenprofil */ })
    return () => { aktiv = false }
  }, [])
  const stand = useMemo(() => angebotStandAusProjekt(projekt.data, Number(firma?.calc_crane_day) || 850), [projekt.data, firma])
  const { hinweis: absageHinweisText } = useKundenAbsagen(projekt.customer_id, darfBuero)
  // Fassungen: mit jedem Versand wird festgehalten, was der Kunde bekommen hat (nur bei geänderten Beträgen eine neue Nummer)
  const [fassungenLokal, setFassungenLokal] = useState<AngebotFassung[] | null>(null)
  const fassungen = fassungenLokal ?? leseFassungen(projekt.data)
  const aktuelleFassung = useMemo(() => aktuellerStand({ betraege: stand.pdf.ang, netto: stand.netto, flaecheM2: stand.flaecheM2, preisbasis: stand.preisModus }), [stand])
  const fassungsDaten = (am: string, weg: string): { angebotFassungen?: AngebotFassung[] } => {
    if (!stand.berechnet) return {}
    const neu = mitNeuerFassung(fassungen, aktuelleFassung, am, weg)
    return neu ? { angebotFassungen: neu } : {}
  }

  const [vorschau, setVorschau] = useState<string | null>(null)
  const [mailOffen, setMailOffen] = useState(false)
  // Empfänger: eigene Eingabe, sonst Vorbelegung aus Schritt 1 bzw. Kundenstamm
  const [empfaengerEingabe, setEmpfaenger] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState<'' | 'pdf' | 'vorschau' | 'mail' | 'annahme' | 'preis' | 'versand' | 'frist'>('')
  const [annahmeOffen, setAnnahmeOffen] = useState(false)
  // Auftragsbestätigung per Mail: geht nach der Annahme von selbst auf
  const [abMailOffen, setAbMailOffen] = useState(false)
  // Versand von Hand eintragen (Kundenportal, Post, persönlich): Datum und Weg; die lokale Kopie zeigt den Eintrag sofort
  const [versandOffen, setVersandOffen] = useState(false)
  const [versandAm, setVersandAm] = useState(() => lokalesDatumIso())
  const [versandWeg, setVersandWeg] = useState<string>(VERSAND_WEGE[0])
  const [versandLokal, setVersandLokal] = useState<AngebotVersand | null>(null)
  const versand = versandLokal ?? leseAngebotVersand(projekt.data)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)
  // Haltefrist: je Angebot gespeichertes „Gültig bis“, sonst Versanddatum (oder heute) + Firmen-Standard
  const [gueltigBisLokal, setGueltigBisLokal] = useState<string | null>(null)
  const gueltigBisGespeichert = gueltigBisLokal ?? leseAngebotGueltigBis(projekt.data)
  const gueltigBis = gueltigBisGespeichert ?? gueltigBisAb(versand?.am ?? lokalesDatumIso(), haltefristAusFirma(firma))
  const [fristOffen, setFristOffen] = useState(false)
  const [fristEingabe, setFristEingabe] = useState('')
  const projektName = typeof stand.pdf.s1.name === 'string' && stand.pdf.s1.name ? stand.pdf.s1.name : String(projekt.name || 'Projekt')
  // Gültig-bis speichern und die Erinnerungs-Aufgabe anlegen bzw. anpassen; Fehler der Erinnerung nur melden
  const sichereFrist = async (iso: string, zusatz: Record<string, unknown> = {}): Promise<string> => {
    const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, data: { ...zusatz, angebotGueltigBis: iso } }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) throw new Error(j.error || 'Die Haltefrist konnte nicht gespeichert werden.')
    setGueltigBisLokal(iso)
    const e = await sichereAngebotErinnerung(projektId, projektName, iso, erinnerungAusFirma(firma))
    return e.ok ? (e.stand === 'keine' ? '' : ` Erinnerung als Aufgabe ${e.stand}.`) : ` Hinweis: ${e.fehler}`
  }
  const fristSpeichern = () => lauf('frist', async () => {
    if (!istIsoTag(fristEingabe)) throw new Error('Bitte ein gültiges Datum eintragen.')
    const zusatz = await sichereFrist(fristEingabe)
    setFristOffen(false)
    setMeldung({ art: 'ok', text: `Angebot gültig bis ${datumDe(fristEingabe)}.${zusatz}` })
  })
  // Vorschlag des Empfängers: der für „Angebot“ zuständige Ansprechpartner des Kunden (sonst Hauptansprechpartner), nur wenn er eine E-Mail hat
  const [kontakte, setKontakte] = useState<KontaktKurz[]>([])
  const vorschlag = useMemo(() => { const v = ansprechpartnerFuer(kontakte, 'angebot'); return v && v.kontakt.email ? v : null }, [kontakte])
  const empfaenger = empfaengerEingabe ?? (vorschlag?.grund === 'zustaendig' && vorschlag.kontakt.email ? vorschlag.kontakt.email : (stand.kundenEmail || (kundeEmail || '').trim()))

  // Kunde wie in Schritt 6: aus Schritt 1 (customerId), sonst aus dem Projekt
  const kundeId = (typeof stand.pdf.s1.customerId === 'string' && stand.pdf.s1.customerId) || projekt.customer_id || null
  useEffect(() => {
    if (!kundeId || !darfBuero) return
    let aktiv = true
    fetch(`/api/kunden-kontakte?customer_id=${encodeURIComponent(kundeId)}`).then((r) => r.json()).then((j) => { if (aktiv && j?.success && Array.isArray(j.contacts)) setKontakte(j.contacts) }).catch(() => undefined)
    return () => { aktiv = false }
  }, [kundeId, darfBuero])
  // PDF aus dem gespeicherten Stand: Projektnummer, Kundennummer und CAD-Ansicht wie in Schritt 6 dazuladen
  const erzeugePdf = async (): Promise<string> => {
    const [{ erzeugeAngebotPdf }, { dataUriMitAgb }, { stelleLayoutSicher }] = await Promise.all([import('@/lib/angebot-pdf'), import('@/lib/dokument-layout-pdf'), import('@/lib/dokument-layout-client')])
    await stelleLayoutSicher()
    const [projektnummer, kundennummer, cadAnsicht] = await Promise.all([
      fetch(`/api/cad/projektnummer?project_id=${projektId}`).then((r) => r.json()).then((j) => (j?.success && typeof j.projektnummer === 'string' ? j.projektnummer : null)).catch(() => null),
      kundeId ? fetch(`/api/kunden?id=${encodeURIComponent(kundeId)}`).then((r) => r.json()).then((j) => (j?.success ? (j.kunden?.[0]?.kundennummer ?? null) : null)).catch(() => null) : Promise.resolve(null),
      (async () => {
        try {
          const [{ getProjectMediaClient }, { waehleCadAnsicht, ladeBild }] = await Promise.all([import('@/lib/media-client'), import('@/lib/angebot-3d-ansicht')])
          const m = waehleCadAnsicht(await getProjectMediaClient('', projektId))
          return m ? await ladeBild(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/project-media/${m.storage_path}`) : null
        } catch { return null }
      })(),
    ])
    const roh = erzeugeAngebotPdf({ ...stand.pdf, kiResult: stand.pdf.kiResult as never, projektnummer, kundennummer, companyProfile: firma, cadAnsicht, gueltigBis })
    if (!roh) throw new Error('Das Angebot hat noch keine Berechnung.')
    return dataUriMitAgb(roh, 'angebot')
  }
  const lauf = async (was: 'pdf' | 'vorschau' | 'mail' | 'annahme' | 'preis' | 'versand' | 'frist', f: () => Promise<void>) => {
    setLaeuft(was); setMeldung(null)
    try { await f() } catch (e) { setMeldung({ art: 'fehler', text: e instanceof Error ? e.message : 'Das hat nicht geklappt.' }) } finally { setLaeuft('') }
  }
  const herunterladen = () => lauf('pdf', async () => {
    const uri = await erzeugePdf()
    const a = document.createElement('a'); a.href = uri; a.download = angebotDateiname(projekt.name); a.click()
  })
  const ansehen = () => lauf('vorschau', async () => {
    const blob = await (await fetch(await erzeugePdf())).blob()
    setVorschau((alt) => { if (alt) URL.revokeObjectURL(alt); return URL.createObjectURL(blob) })
  })
  const senden = () => lauf('mail', async () => {
    const to = empfaenger.trim()
    if (!istGueltigeEmail(to)) throw new Error('Bitte eine gültige E-Mail-Adresse des Kunden eintragen.')
    const pdfBase64 = await erzeugePdf()
    const name = typeof stand.pdf.s1.name === 'string' && stand.pdf.s1.name ? stand.pdf.s1.name : String(projekt.name || 'Projekt')
    const r = await fetch('/api/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, projectName: name, projectId: projektId, ...absenderFeld('angebot'), customerName: name, pdfBase64 }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) throw new Error(j.error || 'Der Versand ist fehlgeschlagen.')
    // Stand im Projekt festhalten, wie Schritt 6 es tut
    const am = lokalesDatumIso()
    const fz = fassungsDaten(am, 'E-Mail')
    let fristText = ''
    if (gueltigBisGespeichert) {
      await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, data: { angebotsStatus: 'versendet', angebotVersand: { am, weg: 'E-Mail' }, ...fz } }) }).catch(() => undefined)
    } else {
      // erstes Versanddatum legt „Gültig bis“ fest (Versand + Haltefrist) und die Erinnerung an
      fristText = await sichereFrist(gueltigBisAb(am, haltefristAusFirma(firma)), { angebotsStatus: 'versendet', angebotVersand: { am, weg: 'E-Mail' }, ...fz }).catch((e: unknown) => ` Hinweis: ${e instanceof Error ? e.message : 'Haltefrist nicht gespeichert.'}`)
    }
    setVersandLokal({ am, weg: 'E-Mail' })
    if (fz.angebotFassungen) setFassungenLokal(fz.angebotFassungen)
    onStatus?.('versendet')
    setMailOffen(false)
    setMeldung({ art: 'ok', text: `Angebot an ${to} versendet.${fristText}` })
  })

  // Kunde hat angenommen: derselbe Weg wie in Schritt 6 (angebotsStatus = angenommen). Der Server reserviert dann Material,
  // legt die Fahrt an, setzt die Phase auf „Beauftragt“ und vergibt die AB-Nummer (app/api/projects, lib/angebot-annahme).
  const annehmen = () => lauf('annahme', async () => {
    const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, data: { angebotsStatus: 'angenommen' } }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) throw new Error(j.error || 'Die Annahme konnte nicht gespeichert werden.')
    setAnnahmeOffen(false)
    setAbMailOffen(true)
    onStatus?.('angenommen')
    setMeldung({ art: 'ok', text: 'Auftrag erteilt. Material und Fahrt werden jetzt im Hintergrund reserviert und angelegt.' })
    // das Ergebnis der Lager-Automatik schreibt der Server nach dem Speichern; kurz warten, dann neu laden
    window.setTimeout(() => onNeuLaden?.(), 4000)
  })
  // Versand von Hand eintragen: das Angebot ging auf anderem Weg zum Kunden (z. B. über ein Kundenportal)
  const versandEintragen = () => lauf('versand', async () => {
    const p = pruefeVersand(versandAm, versandWeg, lokalesDatumIso())
    if ('fehler' in p) throw new Error(p.fehler)
    const fz = fassungsDaten(p.wert.am, p.wert.weg)
    let fristText = ''
    if (gueltigBisGespeichert) {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, data: { angebotsStatus: 'versendet', angebotVersand: p.wert, ...fz } }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Der Versand konnte nicht gespeichert werden.')
    } else {
      fristText = await sichereFrist(gueltigBisAb(p.wert.am, haltefristAusFirma(firma)), { angebotsStatus: 'versendet', angebotVersand: p.wert, ...fz })
    }
    setVersandLokal(p.wert)
    if (fz.angebotFassungen) setFassungenLokal(fz.angebotFassungen)
    setVersandOffen(false)
    onStatus?.('versendet')
    setMeldung({ art: 'ok', text: `Als ${versandText(p.wert)} eingetragen.${fristText}` })
  })
  const lagerErgebnis = projekt.data?.lagerAutomatikErgebnis

  // Preisbasis und Mietregel im Projekt ändern: dieselben Felder und dieselbe Speicherung wie Schritt 6
  // (preisModus, festpreisProM2, pauschale, angebotAnpassungen.miete). Vorschau rechnet live, gespeichert wird erst mit „Speichern“.
  const [preisOffen, setPreisOffen] = useState(false)
  const [preisForm, setPreisForm] = useState<{ preisModus: 'ki' | 'festpreis' | 'pauschale' | 'lv'; festpreisProM2: string; pauschale: string; miete: { aktiv: boolean; inklWochen: string; satz: string; basis: 'woche' | 'm2woche'; standzeit: string } } | null>(null)
  const kranSatz = Number(firma?.calc_crane_day) || 850
  const preisOeffnen = () => {
    const m = (stand.pdf.anpassungen.miete ?? {}) as Record<string, unknown>
    setPreisForm({ preisModus: stand.preisModus, festpreisProM2: stand.pdf.festpreisProM2 || '', pauschale: String(projekt.data?.pauschale ?? ''), miete: { aktiv: m.aktiv === true, inklWochen: String(m.inklWochen ?? ''), satz: String(m.satz ?? ''), basis: m.basis === 'm2woche' ? 'm2woche' : 'woche', standzeit: String(m.standzeit ?? '') } })
    setPreisOffen(true); setMailOffen(false); setAnnahmeOffen(false)
  }
  const vorschau2 = preisForm ? angebotVorschau(projekt.data, preisForm, kranSatz) : null
  const lvMoeglich = hatLvPreise(stand.pdf.lvPositionen)
  const preisSpeichern = () => lauf('preis', async () => {
    if (!preisForm) return
    const alt = mitVorgaben(projekt.data?.angebotAnpassungen)
    const anpassungen = { ...alt, miete: { ...(alt.miete as Record<string, unknown>), ...preisForm.miete } }
    const daten = { preisModus: preisForm.preisModus, festpreisProM2: preisForm.festpreisProM2, pauschale: preisForm.pauschale, angebotAnpassungen: anpassungen }
    const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, data: daten }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) throw new Error(j.error || 'Die Preise konnten nicht gespeichert werden.')
    onData?.(daten)
    setPreisOffen(false)
    setMeldung({ art: 'ok', text: 'Preisbasis und Mietregel gespeichert. PDF und Versand nutzen jetzt den neuen Stand.' })
  })

  const knopf = 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50'
  const status = stand.status
  const statusFarbe = status === 'angenommen' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : status === 'abgelehnt' ? 'bg-red-50 text-red-800 border-red-200' : status === 'korrektur' ? 'bg-amber-50 text-amber-900 border-amber-200' : 'bg-slate-50 text-slate-700 border-slate-200'
  return (
    <section id='cockpit-angebot' className='scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]' data-testid='cockpit-angebot'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div className='min-w-0'>
          <h2 className='text-[15px] font-semibold text-slate-900'>Angebot</h2>
          {stand.berechnet ? (
            <p className='text-[12.5px] text-slate-600' data-testid='angebot-stand'>
              <b className='text-slate-900'>{eur(stand.netto)} netto</b> · {PREISBASIS_TEXT[stand.preisModus]}{stand.flaecheM2 > 0 ? ` · ${stand.flaecheM2.toLocaleString('de-DE', { maximumFractionDigits: 2 })} m²` : ''}{stand.mitMiete ? ' · mit Mietregel' : ''}
            </p>
          ) : (
            <p className='text-[12.5px] text-slate-600' data-testid='angebot-ohne'>Noch keine Berechnung. Das Angebot wird in „Planung und Angebot“ berechnet; danach lässt es sich hier ansehen und versenden.</p>
          )}
        </div>
        <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[12px] font-medium ${statusFarbe}`} data-testid='angebot-status'>{ANGEBOT_STATUS_TEXT[status]}</span>
      </div>

      {darfBuero && absageHinweisText && <p className='mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900' data-testid='angebot-absage-hinweis'>{absageHinweisText}</p>}
      {stand.berechnet && <AngebotFassungenListe fassungen={fassungen} aktuell={aktuelleFassung} />}
      {status === 'versendet' && versand && <p className='mt-2 text-[12.5px] text-slate-700' data-testid='angebot-versand-stand'>Angebot {versandText(versand)}</p>}
      {stand.berechnet && fristZaehlt(status) && (() => { const fs = fristStand(gueltigBis, lokalesDatumIso(), erinnerungAusFirma(firma)); return (
        <p className='mt-1 flex flex-wrap items-center gap-2 text-[12.5px]' data-testid='angebot-frist'>
          <span className={fs.stufe === 'abgelaufen' ? 'font-semibold text-red-700' : fs.stufe === 'bald' ? 'font-semibold text-amber-800' : 'text-slate-700'}>{fs.stufe === 'ok' ? `Angebot ${fs.text}` : fs.text}{gueltigBisGespeichert ? '' : ' · Standard aus dem Firmenprofil'}</span>
          {darfBuero && !fristOffen && <button type='button' className='text-[12px] underline text-slate-700' onClick={() => { setFristEingabe(gueltigBis); setFristOffen(true) }} disabled={laeuft !== ''} data-testid='angebot-frist-aendern'>Gültig bis ändern</button>}
          {fristOffen && (<>
            <input type='date' value={fristEingabe} onChange={(e) => setFristEingabe(e.target.value)} className='h-8 rounded border border-slate-300 px-2 text-[12.5px]' data-testid='angebot-frist-datum' />
            <button type='button' onClick={fristSpeichern} disabled={laeuft !== ''} className='h-8 rounded border border-slate-300 bg-white px-2 text-[12.5px] font-medium' data-testid='angebot-frist-speichern'>{laeuft === 'frist' ? 'Speichert …' : 'Speichern'}</button>
            <button type='button' onClick={() => setFristOffen(false)} className='text-[12px] underline text-slate-600'>Abbrechen</button>
          </>)}
        </p>
      ) })()}

      <div className='mt-3 flex flex-wrap gap-2'>
        {stand.berechnet && <button type='button' onClick={ansehen} disabled={laeuft !== ''} className={knopf} data-testid='angebot-ansehen'><Eye className='h-4 w-4' aria-hidden='true' />{laeuft === 'vorschau' ? 'Erstelle …' : 'Ansehen'}</button>}
        {stand.berechnet && <button type='button' onClick={herunterladen} disabled={laeuft !== ''} className={knopf} data-testid='angebot-pdf'><Download className='h-4 w-4' aria-hidden='true' />{laeuft === 'pdf' ? 'Erstelle …' : 'PDF herunterladen'}</button>}
        {stand.berechnet && darfBuero && !mailOffen && <button type='button' onClick={() => setMailOffen(true)} disabled={laeuft !== ''} className='inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='angebot-mail'><Mail className='h-4 w-4' aria-hidden='true' />Per E-Mail senden</button>}
        {stand.berechnet && darfBuero && (status === 'erstellt' || status === 'versendet') && !versandOffen && <button type='button' onClick={() => { setVersandOffen(true); setMailOffen(false); setAnnahmeOffen(false) }} disabled={laeuft !== ''} className={knopf} data-testid='angebot-versand-eintragen'><Check className='h-4 w-4' aria-hidden='true' />{status === 'versendet' ? 'Versand ändern' : 'Als versendet eintragen'}</button>}
        {stand.berechnet && darfBuero && status !== 'angenommen' && !annahmeOffen && <button type='button' onClick={() => { setAnnahmeOffen(true); setMailOffen(false); setVersandOffen(false) }} disabled={laeuft !== ''} className={knopf} data-testid='angebot-annehmen'><Check className='h-4 w-4' aria-hidden='true' />Kunde hat angenommen</button>}
        {status === 'angenommen' && darfBuero && !abMailOffen && <button type='button' onClick={() => { setAbMailOffen(true); setMailOffen(false); setVersandOffen(false); setAnnahmeOffen(false) }} disabled={laeuft !== ''} className={knopf} data-testid='angebot-ab-mail'><Mail className='h-4 w-4' aria-hidden='true' />Auftragsbestätigung per E-Mail senden</button>}
        {stand.berechnet && darfBuero && !preisOffen && <button type='button' onClick={preisOeffnen} disabled={laeuft !== ''} className={knopf} data-testid='angebot-preise'><Pencil className='h-4 w-4' aria-hidden='true' />Preis und Miete ändern</button>}
        <Link href={`/aufmass/schritt6?id=${projektId}`} className={knopf} data-testid='angebot-bearbeiten'><FileText className='h-4 w-4' aria-hidden='true' />{stand.berechnet ? 'Zusatzpositionen und Berechnung (Schritt 6)' : 'Angebot berechnen'}</Link>
      </div>

      {abMailOffen && darfBuero && (
        <AbMailFormular
          projektId={projektId}
          kundeEmail={empfaengerFuer('auftrag', kontakte)?.grund === 'zustaendig' ? (empfaengerFuer('auftrag', kontakte)?.email ?? '') : (stand.kundenEmail || (kundeEmail || '').trim())}
          onAbbrechen={() => setAbMailOffen(false)}
          onFertig={(e) => {
            setAbMailOffen(false)
            onData?.({ abErstelltAm: e.abErstelltAm, ...(e.abRuecklauf ? { abRuecklauf: e.abRuecklauf } : {}) })
            setMeldung({ art: 'ok', text: `Auftragsbestätigung an ${e.an} versendet.` })
          }}
        />
      )}

      {mailOffen && (
        <form className='mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3' onSubmit={(e) => { e.preventDefault(); void senden() }} data-testid='angebot-mail-formular'>
          <AbsenderWahl zweck='angebot' />
          <label className='block text-xs text-slate-600' htmlFor='angebot-empfaenger'>E-Mail des Kunden</label>
          <input id='angebot-empfaenger' type='email' value={empfaenger} onChange={(e) => setEmpfaenger(e.target.value)} placeholder='kunde@beispiel.de' className='h-9 w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 text-sm' />
          {vorschlag?.grund === 'zustaendig' && empfaengerEingabe === null && <p className='text-[11px] text-slate-600' data-testid='angebot-empfaenger-vorschlag'>Vorschlag: {vorschlag.kontakt.name} ist beim Kunden für Angebote zuständig.</p>}
          <p className='text-[11px] text-slate-500'>Das PDF wird aus dem gespeicherten Stand erzeugt und mit der Mail verschickt. Danach steht das Angebot auf „versendet“.</p>
          <div className='flex gap-2'>
            <button type='submit' disabled={laeuft !== ''} className='inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='angebot-mail-senden'>{laeuft === 'mail' ? 'Sendet …' : 'Jetzt senden'}</button>
            <button type='button' onClick={() => setMailOffen(false)} className={knopf}>Abbrechen</button>
          </div>
        </form>
      )}
      {preisOffen && preisForm && vorschau2 && (
        <form className='mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3' onSubmit={(e) => { e.preventDefault(); void preisSpeichern() }} data-testid='angebot-preis-formular'>
          <div>
            <p className='text-xs font-semibold uppercase tracking-wide text-slate-500'>Preisbasis</p>
            <div className='mt-1 flex flex-wrap gap-2'>
              {([['ki', 'Kalkulation'], ['festpreis', 'Festpreis je m²'], ['pauschale', 'Pauschale'], ...(lvMoeglich ? [['lv', 'LV-Preise']] : [])] as [typeof preisForm.preisModus, string][]).map(([wert, text]) => (
                <button key={wert} type='button' onClick={() => setPreisForm({ ...preisForm, preisModus: wert })} className={`h-9 rounded-lg border px-3 text-sm font-medium ${preisForm.preisModus === wert ? 'border-[#e8590c] bg-[#e8590c]/10 text-[#e8590c]' : 'border-slate-300 bg-white text-slate-700'}`} data-testid={`preis-${wert}`}>{text}</button>
              ))}
            </div>
            {preisForm.preisModus === 'festpreis' && <label className='mt-2 block text-sm text-slate-700'>Preis je m² Gerüstfläche (€)<input inputMode='decimal' value={preisForm.festpreisProM2} onChange={(e) => setPreisForm({ ...preisForm, festpreisProM2: e.target.value })} placeholder='z. B. 8,50' className='ml-2 h-9 w-32 rounded-lg border border-slate-300 bg-white px-2 text-sm' data-testid='preis-festpreis-wert' /></label>}
            {preisForm.preisModus === 'pauschale' && <label className='mt-2 block text-sm text-slate-700'>Pauschale netto (€)<input inputMode='decimal' value={preisForm.pauschale} onChange={(e) => setPreisForm({ ...preisForm, pauschale: e.target.value })} placeholder='z. B. 2.500,00' className='ml-2 h-9 w-36 rounded-lg border border-slate-300 bg-white px-2 text-sm' data-testid='preis-pauschale-wert' /></label>}
          </div>
          <div>
            <label className='flex items-center gap-2 text-sm font-semibold text-slate-800'><input type='checkbox' checked={preisForm.miete.aktiv} onChange={(e) => setPreisForm({ ...preisForm, miete: { ...preisForm.miete, aktiv: e.target.checked } })} data-testid='preis-miete-aktiv' />Miete nach der enthaltenen Standzeit</label>
            {preisForm.miete.aktiv && (
              <div className='mt-2 grid gap-2 sm:grid-cols-4'>
                <label className='text-xs text-slate-600'>Im Preis enthalten (Wochen)<input inputMode='numeric' value={preisForm.miete.inklWochen} onChange={(e) => setPreisForm({ ...preisForm, miete: { ...preisForm.miete, inklWochen: e.target.value } })} placeholder='z. B. 4' className='mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900' data-testid='preis-miete-inkl' /></label>
                <label className='text-xs text-slate-600'>Mietsatz danach (€)<input inputMode='decimal' value={preisForm.miete.satz} onChange={(e) => setPreisForm({ ...preisForm, miete: { ...preisForm.miete, satz: e.target.value } })} placeholder='z. B. 0,12' className='mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900' data-testid='preis-miete-satz' /></label>
                <label className='text-xs text-slate-600'>gerechnet<select value={preisForm.miete.basis} onChange={(e) => setPreisForm({ ...preisForm, miete: { ...preisForm.miete, basis: e.target.value === 'm2woche' ? 'm2woche' : 'woche' } })} className='mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900' data-testid='preis-miete-basis'><option value='woche'>je Woche</option><option value='m2woche'>je m² und Woche</option></select></label>
                <label className='text-xs text-slate-600'>Geplante Standzeit (Wochen)<input inputMode='numeric' value={preisForm.miete.standzeit} onChange={(e) => setPreisForm({ ...preisForm, miete: { ...preisForm.miete, standzeit: e.target.value } })} placeholder='z. B. 10' className='mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900' data-testid='preis-miete-standzeit' /></label>
                <p className='text-[12px] text-slate-600 sm:col-span-4' data-testid='preis-miete-vorschau'>{vorschau2.mieteWochen > 0 && vorschau2.mietePreisProWoche ? `Im Angebot: ${vorschau2.mieteWochen} Mietwochen × ${vorschau2.mietePreisProWoche} € = ${eur(vorschau2.mieteBetrag)}` : 'Ohne Satz und Standzeit über die enthaltenen Wochen hinaus steht keine Miete im Angebot.'}</p>
              </div>
            )}
          </div>
          <p className='text-sm text-slate-800' data-testid='preis-vorschau'>Endpreis netto mit diesen Werten: <b>{eur(vorschau2.netto)}</b>{status === 'angenommen' ? ' · Das Angebot ist angenommen, die Änderung wird im Verlauf der Baustelle vermerkt.' : ''}</p>
          <div className='flex gap-2'>
            <button type='submit' disabled={laeuft !== ''} className='inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='preis-speichern'>{laeuft === 'preis' ? 'Speichert …' : 'Speichern'}</button>
            <button type='button' onClick={() => setPreisOffen(false)} className={knopf}>Abbrechen</button>
          </div>
        </form>
      )}

      {versandOffen && (
        <form className='mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3' onSubmit={(e) => { e.preventDefault(); void versandEintragen() }} data-testid='angebot-versand-formular'>
          <p className='text-sm text-slate-800'>Das Angebot ging auf anderem Weg zum Kunden, zum Beispiel über ein Kundenportal? Dann hier eintragen, wann und wie. Es wird nichts versendet.</p>
          <div className='flex flex-wrap items-end gap-3'>
            <label className='text-xs text-slate-600'>Versendet am<input type='date' value={versandAm} onChange={(e) => setVersandAm(e.target.value)} className='mt-1 block h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm' data-testid='angebot-versand-datum' /></label>
            <label className='text-xs text-slate-600'>Weg zum Kunden<select value={versandWeg} onChange={(e) => setVersandWeg(e.target.value)} className='mt-1 block h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm' data-testid='angebot-versand-weg'>{VERSAND_WEGE.map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
          </div>
          <div className='flex gap-2'>
            <button type='submit' disabled={laeuft !== ''} className='inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='angebot-versand-speichern'>{laeuft === 'versand' ? 'Speichert …' : 'Eintragen'}</button>
            <button type='button' onClick={() => setVersandOffen(false)} className={knopf}>Abbrechen</button>
          </div>
        </form>
      )}
      {annahmeOffen && (
        <div className='mt-3 space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3' data-testid='angebot-annahme-frage'>
          <p className='text-sm text-slate-800'>Auftrag erteilen? Das Angebot wird auf „angenommen“ gesetzt, das Projekt auf „Beauftragt“. Material aus der Berechnung wird im Lager reserviert und die Fahrt angelegt, sobald der Projektbeginn eingetragen ist. Das lässt sich nicht automatisch zurücknehmen.</p>
          <NachunternehmerBeauftragen projectId={projektId} baustelle={typeof projekt?.name === 'string' ? projekt.name : null} />
          <div className='flex gap-2'>
            <button type='button' onClick={annehmen} disabled={laeuft !== ''} className='inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='angebot-annehmen-ja'>{laeuft === 'annahme' ? 'Speichert …' : 'Ja, Auftrag erteilen'}</button>
            <button type='button' onClick={() => setAnnahmeOffen(false)} className={knopf}>Abbrechen</button>
          </div>
        </div>
      )}
      {meldung && <p role={meldung.art === 'fehler' ? 'alert' : 'status'} className={`mt-2 text-sm ${meldung.art === 'fehler' ? 'text-red-700' : 'text-emerald-700'}`} data-testid='angebot-meldung'>{meldung.text}</p>}

      {status === 'angenommen' && lagerErgebnis !== undefined && <div className='-mx-5 mt-1' data-testid='angebot-lager'><LagerAutomatikHinweis ergebnis={lagerErgebnis} /></div>}

      {vorschau && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4' role='dialog' aria-label='Angebot ansehen'>
          {/* Höhe am Overlay statt an vh: die Oberfläche läuft mit zoom 1.15, 90vh wären dann höher als das Fenster; max-w-4xl ist in .os-ui aufgehoben */}
          <div className='flex h-full max-h-full w-full max-w-[1000px] flex-col overflow-hidden rounded-xl bg-white'>
            <div className='flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-2'>
              <span className='text-sm font-semibold text-slate-900'>Angebot – Vorschau</span>
              <button type='button' onClick={() => { URL.revokeObjectURL(vorschau); setVorschau(null) }} className='rounded p-1 hover:bg-slate-100' aria-label='Schließen'><X className='h-5 w-5' /></button>
            </div>
            <iframe src={vorschau} title='Angebot' className='min-h-0 w-full flex-1' />
          </div>
        </div>
      )}
    </section>
  )
}
