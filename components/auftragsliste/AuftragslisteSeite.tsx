'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import DateiAblage from '@/components/DateiAblage'
import { dateiErlaubt } from '@/lib/datei-ablage'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { angebotWege } from '@/lib/angebot-wege'
import { STATUS_TEXT as FA_STATUS_TEXT } from '@/lib/freies-angebot'
import { FELD, KNOPF, TD_TEXT, TH_C, TH_L, TH_R, Fehlerzeile, Seitenkopf, eur as eurRoh } from '@/components/fachtabelle/dicht'
import { eigeneGruendeAusFirma, nbAusOption, nbOptionen, nbText, pruefeNichtBeauftragt } from '@/lib/nicht-beauftragt'
import { erinnerungAusFirma, fristStandMitKennzeichnung, fristZaehlt, haltefristAusFirma, datumDe } from '@/lib/angebot-haltefrist'
import { verlaengertBis, type FristAktion } from '@/lib/angebot-frist-aktion'
import { vertragsHinweis } from '@/lib/vertragspruefung'
import { legeNachfassAufgabeAn, sichereAngebotErinnerung } from '@/lib/angebot-erinnerung-client'
import FristAblaufPanel from '@/components/auftragsliste/FristAblaufPanel'
import { OBJEKTARTEN, OBJEKTART_LABEL, objektartText, pruefeObjektart } from '@/lib/objektart'
import AbsageAuswertungPanel from '@/components/auftragsliste/AbsageAuswertungPanel'
import { ANFRAGE_DATEI_ENDUNGEN, haengeAnfrageDateienAn } from '@/lib/anfrage-neu'
import { abgabeStatus, abgabeText } from '@/lib/abgabetermine'
import { PHASEN_LABEL } from '@/lib/disposition/konstanten'
import { filtereZeilen, istAnfragePhase, loeschBestaetigung, startFilterFuer, type ListenModus, sortiereZeilen, summiereListe, zeilenAlsCsv, type AuftragsZeile, type ListenFilter, type SortSchluessel } from '@/lib/auftragsliste'

// Dichte Auftragsliste. Bedienung: Klick auf Spaltenkopf sortiert, Pfeil auf/ab wählt eine Zeile, Enter oder Doppelklick öffnet das Projekt, „/“ springt in die Suche.
const FA_STATUS: Record<string, string> = FA_STATUS_TEXT
type Haken = 'angebot' | 'aufmass' | 'aufbau' | 'miete' | 'abbau'
const HAKEN: { key: Haken; label: string }[] = [
  { key: 'angebot', label: 'Angebot' }, { key: 'aufmass', label: 'Aufmaß' }, { key: 'aufbau', label: 'Aufbau' }, { key: 'miete', label: 'Miete' }, { key: 'abbau', label: 'Abbau' },
]
const eur = (n: number) => (n ? eurRoh(n) : '')
const dat = (iso: string) => (iso ? iso.split('-').reverse().join('.') : '')
const STATUS = { entwurf: 'Entwurf', active: 'Aktiv', completed: 'Abgeschlossen' } as const



export default function AuftragslisteSeite({ modus = 'projekte' }: { modus?: ListenModus }) {
  const router = useRouter()
  const [zeilen, setZeilen] = useState<AuftragsZeile[]>([])
  const [fehler, setFehler] = useState('')
  const [laedt, setLaedt] = useState(true)
  const [filter, setFilter] = useState<ListenFilter>(() => startFilterFuer(modus))
  const [sortKey, setSortKey] = useState<SortSchluessel>('geaendert')
  const [auf, setAuf] = useState(false)
  const [aktiv, setAktiv] = useState<string | null>(null)
  const suche = useRef<HTMLInputElement>(null)
  const [meldung, setMeldung] = useState('')
  const [speichert, setSpeichert] = useState(false)
  // Reiter „Löschen“: Zeilen links ankreuzen, dann „Ausgewählte löschen“
  const [loeschModus, setLoeschModus] = useState(false)
  const [markiert, setMarkiert] = useState<Set<string>>(new Set())
  // Abgabetermin der gewählten Anfrage bearbeiten (nur Anfragen & Angebote)
  const [abgabeOffen, setAbgabeOffen] = useState(false)
  const [abgDatum, setAbgDatum] = useState('')
  const [abgUhr, setAbgUhr] = useState('')
  // Anlagen zum Angebot (mehrere PDFs je Anfrage, werden beim Versand des Angebots mitgeschickt)
  const [anlageOffen, setAnlageOffen] = useState(false)
  const [angebotWahlOffen, setAngebotWahlOffen] = useState(false)
  const [anlagen, setAnlagen] = useState<{ id: string; name: string; groesse: number }[]>([])
  const [anlageLaedt, setAnlageLaedt] = useState(false)
  // Anfrage ohne Auftrag beenden (Absage, kein Angebot, Submissionsergebnis): Grund, Notiz, Unterlagen, dann Archiv
  const [nbOffen, setNbOffen] = useState(false)
  const [sammelOffen, setSammelOffen] = useState(false)
  const [sammelName, setSammelName] = useState('')
  const [nbGrund, setNbGrund] = useState<string>('')
  const [nbWettbewerber, setNbWettbewerber] = useState('')
  const [nbPreisabstand, setNbPreisabstand] = useState('')
  // Firmenprofil: eigene Absagegründe und Erinnerungstage für die Haltefrist (ohne Profil gelten die festen Gründe und 5 Tage)
  const [firma, setFirma] = useState<Record<string, unknown> | null>(null)
  useEffect(() => { let aktiv = true; fetch('/api/company').then((r) => r.json()).then((j) => { if (aktiv && j?.success) setFirma(j.company || null) }).catch(() => undefined); return () => { aktiv = false } }, [])
  const nbListe = useMemo(() => nbOptionen(eigeneGruendeAusFirma(firma)), [firma])
  const erinnerungTage = erinnerungAusFirma(firma)
  const [fristPanelOffen, setFristPanelOffen] = useState(false)
  const [auswertungOffen, setAuswertungOffen] = useState(false)
  const [objektOffen, setObjektOffen] = useState(false)
  const [objektWahl, setObjektWahl] = useState('')
  const [nbNotiz, setNbNotiz] = useState('')
  const [nbDateien, setNbDateien] = useState<File[]>([])

  const lade = useCallback(async () => {
    setLaedt(true); setFehler('')
    try {
      const r = await fetch('/api/auftragsliste', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      setZeilen(j.zeilen)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen.') }
    setLaedt(false)
  }, [])
  useEffect(() => { lade() }, [lade])

  const sichtbar = useMemo(() => sortiereZeilen(filtereZeilen(zeilen, filter), sortKey, auf), [zeilen, filter, sortKey, auf])
  const summe = useMemo(() => summiereListe(sichtbar), [sichtbar])
  const anfragenAnzahl = useMemo(() => zeilen.filter((z) => istAnfragePhase(z.phase)).length, [zeilen])

  const sortiere = (k: SortSchluessel) => { if (k === sortKey) setAuf(!auf); else { setSortKey(k); setAuf(k !== 'angebotNetto' && k !== 'fakturiert' && k !== 'offen' && k !== 'geaendert' && k !== 'angelegt') } }
  const aktivZeile = zeilen.find((z) => z.id === aktiv)
  // Kunde hat bestätigt: Phase auf „Beauftragt“ (dieselbe Phase wie in der Disposition)
  async function auftragErteilt() {
    if (!aktivZeile || !istAnfragePhase(aktivZeile.phase)) return
    const vHinweis = vertragsHinweis(aktivZeile.vertragsStand)
    if (!window.confirm(`${vHinweis ? vHinweis + ' Trotzdem fortfahren?\n\n' : ''}„${aktivZeile.name}“ als beauftragt markieren? Der Kunde hat den Auftrag bestätigt.`)) return
    setSpeichert(true); setMeldung(''); setFehler('')
    try {
      const r = await fetch('/api/disposition/baustellen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: aktivZeile.id, dispo_phase: 'beauftragt' }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      setMeldung(`„${aktivZeile.name}“ ist jetzt beauftragt.`)
      await lade()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setSpeichert(false)
  }
  // Archivieren / Wiederherstellen (rückgängig machbar): Projekt verschwindet aus Listen und Dashboard, bleibt über den Filter „Archiv“ erreichbar
  async function archivWechsel() {
    if (!aktivZeile) return
    const neu = !aktivZeile.archiviert
    if (!window.confirm(neu ? `„${aktivZeile.name}“ archivieren? Das Projekt verschwindet aus Listen und Dashboard und lässt sich jederzeit über den Filter „Archiv“ wiederherstellen.` : `„${aktivZeile.name}“ aus dem Archiv holen?`)) return
    setSpeichert(true); setMeldung(''); setFehler('')
    try {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: aktivZeile.id, archiviert: neu }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      setMeldung(neu ? `„${aktivZeile.name}“ ist archiviert.` : `„${aktivZeile.name}“ ist wieder in der Liste.`)
      setAktiv(null)
      await lade()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setSpeichert(false)
  }
  const nbOeffnen = () => { if (!aktivZeile) return; setNbGrund(''); setNbNotiz(''); setNbWettbewerber(''); setNbPreisabstand(''); setNbDateien([]); setAnlageOffen(false); setAbgabeOffen(false); setNbOffen(true); setMeldung(''); setFehler('') }
  async function nbSpeichern() {
    if (!aktivZeile) return
    const heute = new Date().toISOString().slice(0, 10)
    const o = nbAusOption(nbGrund)
    const p = pruefeNichtBeauftragt(o.grund, nbNotiz, heute, { grundText: o.grundText, wettbewerber: nbWettbewerber, preisabstandProzent: nbPreisabstand })
    if (!p.ok) { setFehler(p.fehler); return }
    setSpeichert(true); setMeldung(''); setFehler('')
    try {
      let hinweis = ''
      if (nbDateien.length) {
        const up = await haengeAnfrageDateienAn(aktivZeile.id, nbDateien)
        if (up.fehlgeschlagen.length) hinweis = ` Nicht hochgeladen: ${up.fehlgeschlagen.map((f) => f.name).join(', ')}.`
      }
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: aktivZeile.id, data: { nichtBeauftragt: p.wert }, archiviert: true }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      setMeldung(`„${aktivZeile.name}“ ist als nicht beauftragt abgelegt (${nbText(p.wert)}) und archiviert.${hinweis}`)
      setNbOffen(false); setAktiv(null)
      await lade()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setSpeichert(false)
  }
  // Wieder öffnen: Vermerk entfernen und aus dem Archiv holen
  async function nbZurueck() {
    if (!aktivZeile?.nichtBeauftragt) return
    setSpeichert(true); setMeldung(''); setFehler('')
    try {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: aktivZeile.id, data: { nichtBeauftragt: null }, archiviert: false }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      setMeldung(`„${aktivZeile.name}“ ist wieder offen.`)
      setAktiv(null)
      await lade()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setSpeichert(false)
  }
  const abgabeOeffnen = () => { if (!aktivZeile) return; setAbgDatum(aktivZeile.abgabedatum); setAbgUhr(aktivZeile.abgabeUhrzeit); setAnlageOffen(false); setNbOffen(false); setAbgabeOffen(true); setMeldung(''); setFehler('') }
  async function abgabeSpeichern(entfernen = false) {
    if (!aktivZeile) return
    setSpeichert(true); setMeldung(''); setFehler('')
    try {
      const r = await fetch('/api/disposition/baustellen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: aktivZeile.id, abgabedatum: entfernen ? '' : abgDatum, abgabe_uhrzeit: entfernen ? '' : abgUhr }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      setMeldung(entfernen || !abgDatum ? `Abgabetermin von „${aktivZeile.name}“ entfernt.` : `Abgabetermin von „${aktivZeile.name}“ gespeichert. Die Erinnerung kommt per E-Mail 14, 7 und 3 Tage vorher sowie am Abgabetag.`)
      setAbgabeOffen(false)
      await lade()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setSpeichert(false)
  }
  async function anlageOeffnen() {
    if (!aktivZeile) return
    setAbgabeOffen(false); setAnlageOffen(true); setAnlagen([]); setMeldung(''); setFehler(''); setAnlageLaedt(true)
    try {
      const j = await fetch(`/api/projekt-anlage?id=${aktivZeile.id}`, { cache: 'no-store' }).then((r) => r.json())
      if (!j.success) throw new Error(j.error || 'Die Anlagen konnten nicht geladen werden.')
      setAnlagen(j.anlagen ?? [])
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Die Anlagen konnten nicht geladen werden.') }
    setAnlageLaedt(false)
  }
  async function anlagenHochladen(dateien: FileList | File[] | null) {
    if (!aktivZeile || !dateien?.length) return
    setAnlageLaedt(true); setMeldung(''); setFehler('')
    let stand = anlagen
    const probleme: string[] = []
    let neu = 0
    for (const datei of Array.from(dateien)) {
      if (!dateiErlaubt(datei, 'application/pdf,.pdf')) { probleme.push(`${datei.name}: nur PDF`); continue }
      if (datei.size > 3 * 1024 * 1024) { probleme.push(`${datei.name}: zu groß (höchstens 3 MB)`); continue }
      try {
        const pdfBase64 = await new Promise<string>((ok, nein) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = () => nein(new Error('Die Datei konnte nicht gelesen werden.')); fr.readAsDataURL(datei) })
        const r = await fetch('/api/projekt-anlage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: aktivZeile.id, name: datei.name, pdfBase64 }) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
        stand = j.anlagen; setAnlagen(stand); neu += 1
      } catch (e) { probleme.push(`${datei.name}: ${e instanceof Error ? e.message : 'konnte nicht abgelegt werden'}`) }
    }
    if (neu) setMeldung(`${neu === 1 ? 'Eine Anlage' : `${neu} Anlagen`} zu „${aktivZeile.name}“ abgelegt. Sie werden beim E-Mail-Versand des Angebots mitgeschickt.`)
    if (probleme.length) setFehler(probleme.join(' · '))
    setAnlageLaedt(false)
  }
  async function anlageEntfernen(anlageId: string) {
    if (!aktivZeile) return
    setAnlageLaedt(true); setMeldung(''); setFehler('')
    try {
      const j = await fetch(`/api/projekt-anlage?id=${aktivZeile.id}&anlage=${anlageId}`, { method: 'DELETE' }).then((r) => r.json()).catch(() => null)
      if (!j?.success) throw new Error(j?.error || 'Die Anlage konnte nicht entfernt werden.')
      setAnlagen(j.anlagen ?? [])
      setMeldung(`Anlage zu „${aktivZeile.name}“ entfernt.`)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Die Anlage konnte nicht entfernt werden.') }
    setAnlageLaedt(false)
  }
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
  // Objektart der gewählten Anfrage setzen oder entfernen
  async function objektartSpeichern() {
    if (!aktivZeile) return
    const p = pruefeObjektart(objektWahl)
    if (!p.ok) { setFehler(p.fehler); return }
    setSpeichert(true); setMeldung(''); setFehler('')
    try {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: aktivZeile.id, data: { objektart: p.wert } }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
      setMeldung(p.wert ? `Objektart von „${aktivZeile.name}“: ${OBJEKTART_LABEL[p.wert]}.` : `Objektart von „${aktivZeile.name}“ entfernt.`)
      setObjektOffen(false)
      await lade()
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setSpeichert(false)
  }
  // Nach Fristablauf: Nachfassen, Verlängern, Neu kalkulieren oder Abschließen – nichts davon läuft automatisch
  async function fristAktion(a: FristAktion, tage?: number) {
    if (!aktivZeile) return
    if (a === 'neu_kalkulieren') { setFristPanelOffen(false); setAngebotWahlOffen(true); return }
    if (a === 'abschliessen') { setFristPanelOffen(false); nbOeffnen(); return }
    setSpeichert(true); setMeldung(''); setFehler('')
    try {
      if (a === 'abgelaufen') {
        const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: aktivZeile.id, data: { angebotAbgelaufenAm: heute } }) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
        setMeldung(`Angebot „${aktivZeile.name}“ ist als abgelaufen gekennzeichnet.`)
        setFristPanelOffen(false)
        await lade()
      } else if (a === 'nachfassen') {
        const e = await legeNachfassAufgabeAn(aktivZeile.id, aktivZeile.name, aktivZeile.angebotGueltigBis, heute)
        if (!e.ok) throw new Error(e.fehler)
        setMeldung(`Aufgabe „Angebot nachfassen“ für „${aktivZeile.name}“ ${e.stand === 'angelegt' ? 'angelegt' : 'auf heute gesetzt'}.`)
      } else {
        const neu = verlaengertBis(heute, aktivZeile.angebotGueltigBis, tage ?? haltefristAusFirma(firma))
        const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: aktivZeile.id, data: { angebotGueltigBis: neu, angebotAbgelaufenAm: '' } }) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
        const e = await sichereAngebotErinnerung(aktivZeile.id, aktivZeile.name, neu, erinnerungTage)
        setMeldung(`Angebot „${aktivZeile.name}“ gilt jetzt bis ${datumDe(neu)}.${e.ok ? (e.stand === 'keine' ? '' : ` Erinnerung als Aufgabe ${e.stand}.`) : ` Hinweis: ${e.fehler}`}`)
        setFristPanelOffen(false)
        await lade()
      }
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    setSpeichert(false)
  }
  const wechsleReiter = (loeschen: boolean) => { setLoeschModus(loeschen); setMarkiert(new Set()); setMeldung(''); setFehler('') }
  const umschalten = (id: string) => setMarkiert((alt) => { const neu = new Set(alt); if (neu.has(id)) neu.delete(id); else neu.add(id); return neu })
  const alleSichtbarMarkiert = sichtbar.length > 0 && sichtbar.every((z) => markiert.has(z.id))
  const alleUmschalten = () => setMarkiert(alleSichtbarMarkiert ? new Set() : new Set(sichtbar.map((z) => z.id)))
  // Löscht die angekreuzten Projekte einzeln; was die Datenbank wegen Verknüpfungen ablehnt, bleibt stehen und wird gemeldet
  async function ausgewaehlteLoeschen() {
    const ziel = zeilen.filter((z) => markiert.has(z.id))
    if (ziel.length === 0) return
    if (!window.confirm(loeschBestaetigung(ziel))) return
    setSpeichert(true); setMeldung(''); setFehler('')
    const geloescht: string[] = []
    const abgelehnt: string[] = []
    for (const z of ziel) {
      try {
        const r = await fetch(`/api/projects?id=${encodeURIComponent(z.id)}`, { method: 'DELETE' })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.success) throw new Error(j.error || `Fehler ${r.status}`)
        geloescht.push(z.id)
      } catch (e) { abgelehnt.push(`„${z.name}“: ${e instanceof Error ? e.message : 'Löschen fehlgeschlagen.'}`) }
    }
    await lade()
    setMarkiert(new Set(ziel.filter((z) => !geloescht.includes(z.id)).map((z) => z.id)))
    if (geloescht.length > 0) setMeldung(`${geloescht.length} ${geloescht.length === 1 ? 'Projekt' : 'Projekte'} gelöscht.`)
    if (abgelehnt.length > 0) setFehler(`${abgelehnt.length} nicht gelöscht: ${abgelehnt.join(' · ')}`)
    setSpeichert(false)
  }
  // Ein Auftrag öffnet sich in der Aufmaß-Übersicht (Cockpit); von dort geht es in die einzelnen Schritte.
  // Eine Anfrage öffnet sich zuerst als Anfrage mit ihren Dokumenten; von dort geht es weiter ins Aufmaß.
  // Sammelbaustelle (z. B. für Altbaustellen): nur ein Name, ohne Kunde, Angebot oder Aufmaß
  async function sammelAnlegen() {
    const name = sammelName.trim()
    if (name.length < 3) { setMeldung('Bitte einen Namen für die Sammelbaustelle eintragen (mindestens 3 Zeichen).'); return }
    setSpeichert(true); setMeldung('')
    try {
      const r = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, status: 'active' }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j.success === false || j.error) { setMeldung(j.error || 'Die Sammelbaustelle konnte nicht angelegt werden.'); return }
      setMeldung(`Sammelbaustelle „${name}“ angelegt. Sie steht jetzt beim Kommen/Gehen zur Auswahl.`)
      setSammelOffen(false); setSammelName(''); await lade()
    } catch { setMeldung('Die Sammelbaustelle konnte nicht angelegt werden: keine Verbindung zum Server.') } finally { setSpeichert(false) }
  }
  const oeffne = (id: string) => router.push(modus === 'anfragen' ? `/anfragen-angebote/${id}` : `/aufmass/cockpit/${id}`)

  const taste = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement
    const imFeld = ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)
    if (e.key === '/' && !imFeld) { e.preventDefault(); suche.current?.focus(); return }
    if (imFeld) return
    const i = sichtbar.findIndex((z) => z.id === aktiv)
    if (e.key === 'ArrowDown') { e.preventDefault(); setAktiv(sichtbar[Math.min(sichtbar.length - 1, i + 1)]?.id ?? null) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAktiv(sichtbar[Math.max(0, i - 1)]?.id ?? null) }
    else if (e.key === 'Enter' && aktiv) oeffne(aktiv)
  }

  const tasteRef = useRef(taste)
  tasteRef.current = taste
  useEffect(() => { const h = (e: KeyboardEvent) => tasteRef.current(e); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h) }, [])

  useEffect(() => { document.querySelector(`[data-zeile="${aktiv}"]`)?.scrollIntoView({ block: 'nearest' }) }, [aktiv])

  const exportCsv = () => {
    const blob = new Blob(['﻿' + zeilenAlsCsv(sichtbar)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = `Auftraege_${new Date().toISOString().slice(0, 10)}.csv`; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  const kopf = (k: SortSchluessel, label: string, rechts = false, breite?: number) => (
    <th className={`${rechts ? TH_R : TH_L} cursor-pointer`} style={breite ? { width: breite } : undefined} onClick={() => sortiere(k)}>
      {label}{sortKey === k ? (auf ? ' ▲' : ' ▼') : ''}
    </th>
  )
  const setHaken = (h: Haken, w: string) => setFilter({ ...filter, hakenAn: filter.hakenAn.filter((x) => x !== h).concat(w === 'an' ? [h] : []), hakenAus: filter.hakenAus.filter((x) => x !== h).concat(w === 'aus' ? [h] : []) })
  const hakenWert = (h: Haken) => (filter.hakenAn.includes(h) ? 'an' : filter.hakenAus.includes(h) ? 'aus' : '')

  return (
    <div className="p-3 flex flex-col gap-2">
      <Seitenkopf titel={modus === 'anfragen' ? 'Anfragen & Angebote' : 'Projekte'} hinweis="Klick auf Spaltenkopf sortiert · Pfeile wählen · Enter oder Doppelklick öffnet · „/“ sucht" />
      <div className="flex gap-1 border-b" style={{ borderColor: '#b8b8b8' }} role="tablist" data-testid="auftraege-reiter">
        <button type="button" role="tab" aria-selected={!loeschModus} onClick={() => wechsleReiter(false)} className={`px-3 py-1 text-[12.5px] border border-b-0 ${!loeschModus ? 'bg-white font-semibold' : 'bg-[#e9ecef]'}`} style={{ borderColor: '#b8b8b8' }} data-testid="reiter-liste">Liste</button>
        <button type="button" role="tab" aria-selected={loeschModus} onClick={() => wechsleReiter(true)} className={`px-3 py-1 text-[12.5px] border border-b-0 ${loeschModus ? 'bg-white font-semibold text-red-700' : 'bg-[#e9ecef]'}`} style={{ borderColor: '#b8b8b8' }} data-testid="reiter-loeschen">Löschen</button>
      </div>
      {loeschModus && (
        <div className="flex flex-wrap items-center gap-3 border px-3 py-2 bg-[#fff5f5]" style={{ borderColor: '#e0b4b4' }} data-testid="loesch-leiste">
          <span className="text-[12.5px]">Links die Aufträge ankreuzen, die gelöscht werden sollen. Gelöschtes kann nicht zurückgeholt werden. Was noch verknüpft ist (Touren, Zeiten, Rechnungen …), wird nicht gelöscht.</span>
          <button type="button" className={`${KNOPF} text-red-700`} onClick={ausgewaehlteLoeschen} disabled={speichert || markiert.size === 0} data-testid="ausgewaehlte-loeschen">{speichert ? 'Löscht …' : `Ausgewählte löschen (${markiert.size})`}</button>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3 border bg-white px-3 py-2" style={{ borderColor: '#b8b8b8' }}>
        <label className="text-[12px] flex flex-col gap-0.5">Suche (Bezeichnung, Kunde, Einsatzort)
          <input ref={suche} className={`${FELD} w-[260px]`} value={filter.suche} onChange={(e) => setFilter({ ...filter, suche: e.target.value })} />
        </label>
        {modus === 'projekte' && <label className="text-[12px] flex flex-col gap-0.5">Phase
          <select className={FELD} value={filter.phase} onChange={(e) => setFilter({ ...filter, phase: e.target.value as ListenFilter['phase'] })} data-testid="filter-phase">
            <option value="alle">alle</option><option value="anfragen">Anfragen &amp; Angebote</option><option value="auftraege">Aufträge (bestätigt)</option>
          </select>
        </label>}
        <label className="text-[12px] flex flex-col gap-0.5">Status
          <select className={FELD} value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as ListenFilter['status'] })}>
            <option value="alle">alle</option><option value="entwurf">Entwurf</option><option value="active">Aktiv</option><option value="completed">Abgeschlossen</option>
          </select>
        </label>
        <label className="text-[12px] flex flex-col gap-0.5">Archiv
          <select className={FELD} value={filter.archiv} onChange={(e) => setFilter({ ...filter, archiv: e.target.value as ListenFilter['archiv'] })} data-testid="filter-archiv">
            <option value="ohne">ausblenden</option><option value="nur">nur Archiv</option><option value="alle">alle</option>
          </select>
        </label>
        {HAKEN.map((h) => (
          <label key={h.key} className="text-[12px] flex flex-col gap-0.5">{h.label}
            <select className={FELD} value={hakenWert(h.key)} onChange={(e) => setHaken(h.key, e.target.value)}>
              <option value="">egal</option><option value="an">ja</option><option value="aus">nein</option>
            </select>
          </label>
        ))}
        <span className="ml-auto flex gap-2">
          <button type="button" className={KNOPF} onClick={auftragErteilt} disabled={speichert || !aktivZeile || !istAnfragePhase(aktivZeile.phase)} title="Zeile wählen: Kunde hat bestätigt" data-testid="auftrag-erteilt">{speichert ? 'Speichert …' : 'Auftrag erteilt'}</button>
          {modus === 'anfragen' && <button type="button" className={KNOPF} onClick={() => setAngebotWahlOffen((o) => !o)} disabled={speichert || !aktivZeile} title="Zeile wählen: Freies Angebot, Angebot mit Aufmaß oder KI-Angebot erstellen" data-testid="angebot-erstellen">Angebot erstellen</button>}
          {modus === 'anfragen' && <button type="button" className={KNOPF} onClick={anlageOeffnen} disabled={speichert || !aktivZeile} title="Zeile wählen: PDFs (z. B. Fremdangebote) als Anlagen zum Angebot ablegen" data-testid="anlage-bearbeiten">Anlagen</button>}
          {modus === 'anfragen' && <button type="button" className={KNOPF} onClick={abgabeOeffnen} disabled={speichert || !aktivZeile} title="Zeile wählen: Abgabetermin (Submission) eintragen" data-testid="abgabe-bearbeiten">Abgabetermin</button>}
          {modus === 'anfragen' && <button type="button" className={KNOPF} onClick={() => { setFristPanelOffen((o) => !o); setAuswertungOffen(false) }} disabled={speichert || !aktivZeile || !!aktivZeile.nichtBeauftragt} title="Zeile wählen: Angebotsfrist verlängern, nachfassen, neu kalkulieren oder abschließen" data-testid="frist-oeffnen">Angebotsfrist</button>}
          {modus === 'anfragen' && <button type="button" className={KNOPF} onClick={() => { setObjektWahl(aktivZeile?.objektart ?? ''); setObjektOffen((o) => !o); setFristPanelOffen(false); setAuswertungOffen(false) }} disabled={speichert || !aktivZeile} title="Zeile wählen: Objektart (Wohnbau, Gewerbe …) eintragen" data-testid="objektart-oeffnen">Objektart</button>}
          {modus === 'anfragen' && <button type="button" className={KNOPF} onClick={() => { setAuswertungOffen((o) => !o); setFristPanelOffen(false) }} title="Absagen nach Grund, Kunde und Volumen auswerten" data-testid="absage-auswerten">Absagen auswerten</button>}
          {modus === 'anfragen' && !aktivZeile?.nichtBeauftragt && <button type="button" className={KNOPF} onClick={nbOeffnen} disabled={speichert || !aktivZeile} title="Zeile wählen: Anfrage ohne Auftrag beenden (Absage, kein Angebot, Submissionsergebnis) und archivieren" data-testid="nb-oeffnen">Nicht beauftragt …</button>}
          {modus === 'anfragen' && aktivZeile?.nichtBeauftragt && <button type="button" className={KNOPF} onClick={nbZurueck} disabled={speichert} title="Vermerk „nicht beauftragt“ entfernen und wieder in die Liste holen" data-testid="nb-zurueck">Wieder öffnen</button>}
          <button type="button" className={KNOPF} onClick={archivWechsel} disabled={speichert || !aktivZeile} title="Zeile wählen: ins Archiv legen bzw. aus dem Archiv holen" data-testid="archiv-wechsel">{aktivZeile?.archiviert ? 'Wiederherstellen' : 'Archivieren'}</button>
          {modus === 'projekte' && <button type="button" className={KNOPF} onClick={() => { setSammelOffen((o) => !o); if (!sammelName) setSammelName('Optimus Altbaustellen') }} title="Projekt nur mit Namen anlegen, ohne Kunde und Angebot (z. B. für Altbaustellen)" data-testid="sammelbaustelle-neu">Sammelbaustelle anlegen</button>}
          <button type="button" className={KNOPF} onClick={() => setFilter(startFilterFuer(modus))}>Filter zurücksetzen</button>
          <button type="button" className={KNOPF} onClick={lade}>Aktualisieren</button>
          <button type="button" className={KNOPF} onClick={exportCsv} disabled={sichtbar.length === 0}>Als CSV exportieren</button>
        </span>
      </div>
      {modus === 'projekte' && sammelOffen && (
        <div className="flex flex-wrap items-end gap-2 rounded-md border border-slate-300 bg-white p-3" data-testid="sammelbaustelle-panel">
          <label className="text-[12px] flex flex-col gap-0.5">Name der Sammelbaustelle
            <input className={FELD} style={{ minWidth: 260 }} maxLength={120} value={sammelName} onChange={(e) => setSammelName(e.target.value)} data-testid="sammelbaustelle-name" />
          </label>
          <button type="button" className={KNOPF} onClick={() => void sammelAnlegen()} disabled={speichert} data-testid="sammelbaustelle-anlegen">{speichert ? 'Legt an …' : 'Anlegen'}</button>
          <p className="basis-full text-[12px] text-slate-600">Ohne Kunde, Adresse und Angebot. Die Mitarbeiter wählen diese Baustelle beim Kommen aus.</p>
        </div>
      )}
      {modus === 'projekte' && filter.phase === 'auftraege' && anfragenAnzahl > 0 && (
        <p className="text-[12.5px]" data-testid="anfragen-hinweis">{anfragenAnzahl} {anfragenAnzahl === 1 ? 'Anfrage bzw. Angebot' : 'Anfragen bzw. Angebote'} stehen unter <Link href="/anfragen-angebote" className="underline" style={{ color: '#1d4ed8' }}>Anfragen &amp; Angebote</Link>.</p>
      )}
      {modus === 'anfragen' && fristPanelOffen && aktivZeile && !aktivZeile.nichtBeauftragt && (
        <FristAblaufPanel name={aktivZeile.name} gueltigBis={aktivZeile.angebotGueltigBis} heute={heute} standardTage={haltefristAusFirma(firma)} beschaeftigt={speichert} onAktion={(a, t) => void fristAktion(a, t)} onSchliessen={() => setFristPanelOffen(false)} />
      )}
      {modus === 'anfragen' && objektOffen && aktivZeile && (
        <div className="flex flex-wrap items-end gap-3 border bg-[#eef4fb] px-3 py-2" style={{ borderColor: '#c9d9ea' }} data-testid="objektart-editor">
          <span className="text-[12.5px] font-semibold">Objektart für „{aktivZeile.name}“</span>
          <select className={FELD} value={objektWahl} onChange={(e) => setObjektWahl(e.target.value)} data-testid="objektart-wahl">
            <option value="">nicht angegeben</option>
            {OBJEKTARTEN.map((o) => <option key={o} value={o}>{OBJEKTART_LABEL[o]}</option>)}
          </select>
          <button type="button" className={KNOPF} onClick={() => void objektartSpeichern()} disabled={speichert} data-testid="objektart-speichern">{speichert ? 'Speichert …' : 'Speichern'}</button>
          <button type="button" className={KNOPF} onClick={() => setObjektOffen(false)} disabled={speichert}>Abbrechen</button>
        </div>
      )}
      {modus === 'anfragen' && auswertungOffen && <AbsageAuswertungPanel zeilen={zeilen} onSchliessen={() => setAuswertungOffen(false)} />}
      {modus === 'anfragen' && angebotWahlOffen && aktivZeile && (
        <div className="flex flex-col gap-2 border bg-[#eef4fb] px-3 py-2" style={{ borderColor: '#c9d9ea' }} data-testid="angebot-wahl">
          <span className="text-[12px] font-semibold">Angebot zu „{aktivZeile.name}“ erstellen als:</span>
          <div className="flex flex-wrap gap-2">
            {angebotWege(aktivZeile).map((w) => (
              <Link key={w.art} href={w.href} className="flex w-64 flex-col gap-0.5 border bg-white px-3 py-2 hover:bg-slate-50" style={{ borderColor: '#c9d9ea' }} data-testid={`angebot-wahl-${w.art}`}>
                <span className="text-[13px] font-semibold text-slate-900">{w.titel}</span>
                <span className="text-[11.5px] text-slate-600">{w.text}</span>
              </Link>
            ))}
            <button type="button" className={KNOPF + ' self-start'} onClick={() => setAngebotWahlOffen(false)}>Schließen</button>
          </div>
        </div>
      )}
      {modus === 'anfragen' && anlageOffen && aktivZeile && (
        <div className="flex flex-col gap-2 border bg-[#eef4fb] px-3 py-2" style={{ borderColor: '#c9d9ea' }} data-testid="anlage-editor">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[12.5px] font-semibold">Anlagen zum Angebot „{aktivZeile.name}“</span>
            <DateiAblage accept="application/pdf,.pdf" deaktiviert={anlageLaedt || anlagen.length >= 8} onDateien={(d) => void anlagenHochladen(d)} testId="anlage-datei" className="min-w-[260px] py-1.5">
              <span className="text-[12.5px] font-semibold">{anlagen.length ? 'Weitere PDFs hierher ziehen oder auswählen' : 'PDFs hierher ziehen oder auswählen'}</span>
            </DateiAblage>
            <button type="button" className={KNOPF} onClick={() => setAnlageOffen(false)}>Schließen</button>
            {anlageLaedt && <span className="text-[12px]">Einen Moment …</span>}
          </div>
          {anlagen.length > 0 && (
            <ul className="flex flex-col gap-1" data-testid="anlage-liste">
              {anlagen.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 text-[12.5px]">
                  <span data-testid="anlage-name">{a.name}</span>
                  <span className="text-slate-500 tabular-nums">{(a.groesse / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB</span>
                  <button type="button" className="text-red-600 underline" onClick={() => void anlageEntfernen(a.id)} disabled={anlageLaedt} data-testid="anlage-entfernen">Entfernen</button>
                </li>
              ))}
            </ul>
          )}
          {anlagen.reduce((x, a) => x + a.groesse, 0) > 2_000_000 && (
            <span className="text-[12px] font-semibold text-amber-700" data-testid="anlage-groessenhinweis">Achtung: Über ein verbundenes Outlook-Postfach dürfen alle Anhänge zusammen, also das Angebot und diese Anlagen, höchstens rund 2,8 MB groß sein. Sonst wird die Mail nicht gesendet.</span>
          )}
          <span className="text-[12px] text-slate-600">Bis zu 8 PDFs je Anfrage, jede höchstens 3 MB, zum Beispiel Angebote von Partnern. Sie werden beim E-Mail-Versand des Angebots als weitere Anhänge mitgeschickt und haben keinen Einfluss auf Positionen oder Abrechnung.</span>
        </div>
      )}
      {modus === 'anfragen' && abgabeOffen && aktivZeile && (
        <div className="flex flex-wrap items-end gap-3 border bg-[#eef4fb] px-3 py-2" style={{ borderColor: '#c9d9ea' }} data-testid="abgabe-editor">
          <span className="text-[12.5px] font-semibold">Abgabetermin für „{aktivZeile.name}“</span>
          <label className="text-[12px] flex flex-col gap-0.5">Datum<input type="date" className={FELD} value={abgDatum} onChange={(e) => setAbgDatum(e.target.value)} data-testid="abgabe-datum" /></label>
          <label className="text-[12px] flex flex-col gap-0.5">Uhrzeit (optional)<input type="time" className={FELD} value={abgUhr} onChange={(e) => setAbgUhr(e.target.value)} disabled={!abgDatum} data-testid="abgabe-uhrzeit" /></label>
          <button type="button" className={KNOPF} onClick={() => abgabeSpeichern()} disabled={speichert} data-testid="abgabe-speichern">{speichert ? 'Speichert …' : 'Speichern'}</button>
          {aktivZeile.abgabedatum && <button type="button" className={KNOPF} onClick={() => abgabeSpeichern(true)} disabled={speichert}>Termin entfernen</button>}
          <button type="button" className={KNOPF} onClick={() => setAbgabeOffen(false)} disabled={speichert}>Abbrechen</button>
          <span className="text-[12px] text-slate-600">Solange die Anfrage offen ist, kommt eine Erinnerung per E-Mail 14, 7 und 3 Tage vorher sowie am Abgabetag; sie steht auch im Dashboard.</span>
        </div>
      )}
      {modus === 'anfragen' && nbOffen && aktivZeile && (
        <div className="flex flex-col gap-2 border bg-[#eef4fb] px-3 py-2" style={{ borderColor: '#c9d9ea' }} data-testid="nb-editor">
          <div className="flex flex-wrap items-end gap-3">
            <span className="text-[12.5px] font-semibold">„{aktivZeile.name}“ ohne Auftrag beenden</span>
            <label className="text-[12px] flex flex-col gap-0.5">Grund
              <select className={FELD} value={nbGrund} onChange={(e) => setNbGrund(e.target.value)} data-testid="nb-grund">
                <option value="">bitte wählen</option>
                {nbListe.map((o) => <option key={o.wert} value={o.wert}>{o.label}</option>)}
              </select>
            </label>
            <label className="text-[12px] flex flex-col gap-0.5 min-w-[180px]">Wettbewerber (optional)
              <input className={FELD} value={nbWettbewerber} maxLength={120} onChange={(e) => setNbWettbewerber(e.target.value)} placeholder="wer den Auftrag bekam" data-testid="nb-wettbewerber" />
            </label>
            <label className="text-[12px] flex flex-col gap-0.5 w-[150px]">Preisabstand % (optional)
              <input className={FELD} value={nbPreisabstand} inputMode="decimal" onChange={(e) => setNbPreisabstand(e.target.value)} placeholder="z. B. 8" title="positiv = wir waren teurer" data-testid="nb-preisabstand" />
            </label>
            <label className="text-[12px] flex flex-col gap-0.5 min-w-[260px] flex-1">Notiz{nbGrund === 'sonstiges' ? ' (nötig)' : ' (optional)'}
              <input className={FELD} value={nbNotiz} maxLength={2000} onChange={(e) => setNbNotiz(e.target.value)} data-testid="nb-notiz" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <DateiAblage accept={ANFRAGE_DATEI_ENDUNGEN} deaktiviert={speichert || nbDateien.length >= 5} onDateien={(d) => setNbDateien((alt) => [...alt, ...d].slice(0, 5))} testId="nb-datei" className="min-w-[260px] py-1.5">
              <span className="text-[12.5px] font-semibold">Unterlagen anhängen (z. B. Absage oder Submissionsergebnis), optional</span>
            </DateiAblage>
            {nbDateien.map((d, i) => (
              <span key={`${d.name}-${i}`} className="text-[12.5px]" data-testid="nb-datei-name">{d.name} <button type="button" className="text-red-600 underline" onClick={() => setNbDateien((alt) => alt.filter((_, k) => k !== i))} disabled={speichert}>Entfernen</button></span>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={KNOPF} onClick={nbSpeichern} disabled={speichert} data-testid="nb-speichern">{speichert ? 'Speichert …' : 'Nicht beauftragt speichern und archivieren'}</button>
            <button type="button" className={KNOPF} onClick={() => setNbOffen(false)} disabled={speichert}>Abbrechen</button>
            <span className="text-[12px] text-slate-600">Die Anfrage geht ins Archiv (Filter „Archiv“) und lässt sich dort mit „Wieder öffnen“ zurückholen. Unterlagen liegen im Reiter „Dokumente“ der Baustelle.</span>
          </div>
        </div>
      )}
      {fehler && <Fehlerzeile>{fehler}</Fehlerzeile>}
      {meldung && <p className="text-[12.5px] my-1" style={{ color: '#1a7f37' }} data-testid="liste-meldung">{meldung}</p>}
      <div className="border bg-white" style={{ borderColor: '#b8b8b8' }}>
        <div className="overflow-auto" style={{ maxHeight: 'calc(100vh - 260px)' }}>
          <table className="border-collapse text-[12.5px] w-full">
            <thead>
              <tr>
                {loeschModus && <th className={`${TH_C}`} style={{ width: 34 }}><input type="checkbox" checked={alleSichtbarMarkiert} onChange={alleUmschalten} aria-label="Alle sichtbaren auswählen" data-testid="alle-markieren" /></th>}
                {kopf('name', 'Bezeichnung')}
                {kopf('kunde', 'Kunde')}
                {kopf('einsatzort', 'Einsatzort')}
                <th className={`${TH_L}`} style={{ width: 92 }}>Status</th>
                <th className={`${TH_L}`} style={{ width: 92 }}>Phase</th>
                {HAKEN.map((h) => <th key={h.key} className={`${TH_C}`} style={{ width: 52 }}>{h.label}</th>)}
                {modus === 'anfragen' && kopf('abgabedatum', 'Abgabe', false, 150)}
                {kopf('vhBeginn', 'VH-Beginn', false, 84)}
                {kopf('gvhEnde', 'GVH-Ende', false, 84)}
                <th className={`${TH_L}`} style={{ width: 84 }}>Freimeldung</th>
                {kopf('angebotNetto', 'Angebot netto', true, 104)}
                {kopf('fakturiert', 'Fakturiert', true, 104)}
                <th className={`${TH_R}`} style={{ width: 96 }}>Vorhaltung</th>
                {kopf('offen', 'Offen', true, 104)}
                {kopf('geaendert', 'Geändert', false, 84)}
              </tr>
            </thead>
            <tbody>
              {laedt && <tr><td colSpan={(loeschModus ? 19 : 18) + (modus === 'anfragen' ? 1 : 0)} className="px-3 py-6 text-center">Lade …</td></tr>}
              {!laedt && sichtbar.length === 0 && <tr><td colSpan={(loeschModus ? 19 : 18) + (modus === 'anfragen' ? 1 : 0)} className="px-3 py-6 text-center">{modus === 'anfragen' ? (zeilen.length === 0 ? 'Noch keine Anfragen.' : 'Keine Anfrage passt zu den Filtern.') : (zeilen.length === 0 ? 'Noch keine Projekte.' : 'Kein Projekt passt zu den Filtern.')}</td></tr>}
              {sichtbar.map((z) => (
                <tr key={z.id} data-zeile={z.id} onClick={() => setAktiv(z.id)} onDoubleClick={() => oeffne(z.id)}
                  style={{ background: z.id === aktiv ? '#fdeee5' : z.status === 'completed' ? '#f6f6f6' : undefined, outline: z.id === aktiv ? '1.5px solid #f07832' : undefined, outlineOffset: -1.5 }}>
                  {loeschModus && <td className={`${TD_TEXT} text-center`} onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={markiert.has(z.id)} onChange={() => umschalten(z.id)} aria-label={`„${z.name}“ zum Löschen auswählen`} data-testid="zeile-markieren" /></td>}
                  <td className={TD_TEXT} style={{ maxWidth: 280 }} title={z.name}>{z.name}{z.objektart && <span className="ml-2 rounded bg-slate-100 px-1 text-[11px] text-slate-600" data-testid="zeile-objektart">{objektartText(z.objektart)}</span>}{z.freiesAngebot && <Link href={`/freies-angebot/${z.freiesAngebot.id}`} onClick={(e) => e.stopPropagation()} className="ml-2 underline" style={{ color: '#1d4ed8' }} data-testid="zeile-freies-angebot">Angebot {z.freiesAngebot.nummer} ({FA_STATUS[z.freiesAngebot.status] ?? z.freiesAngebot.status})</Link>}{z.fremdAngebot && (z.fremdAngebot.kundeId ? <Link href={`/kunden/${z.fremdAngebot.kundeId}?baustelle=${z.id}&tab=subangebote`} onClick={(e) => e.stopPropagation()} className="ml-2 underline" style={{ color: '#1d4ed8' }} data-testid="zeile-fremd-angebot">Angebot {z.fremdAngebot.nummer || z.fremdAngebot.bezeichnung}{z.fremdAngebot.anzahl > 1 ? ` (+${z.fremdAngebot.anzahl - 1})` : ''}</Link> : <span className="ml-2 text-slate-500">Angebot {z.fremdAngebot.nummer || z.fremdAngebot.bezeichnung}</span>)}</td>
                  <td className={TD_TEXT} style={{ maxWidth: 200 }} title={z.kunde}>{z.kunde}{z.kundeId && <Link href={`/kunden/${z.kundeId}?tab=mvermietung`} onClick={(e) => e.stopPropagation()} className="ml-2 underline" style={{ color: '#1d4ed8' }} title="Zur Materialvermietung dieses Kunden: Mietangebot und Mietrechnung" data-testid="zeile-vermietung">Vermietung</Link>}</td>
                  <td className={TD_TEXT} style={{ maxWidth: 200 }} title={z.einsatzort}>{z.einsatzort}</td>
                  {((fs) => (
                    <td className={TD_TEXT} title={z.nichtBeauftragt ? `${z.nichtBeauftragt.text}${z.nichtBeauftragt.notiz ? ': ' + z.nichtBeauftragt.notiz : ''}${z.nichtBeauftragt.wettbewerber ? ' · an ' + z.nichtBeauftragt.wettbewerber : ''}` : fs?.text} data-testid="zeile-status">
                      {z.nichtBeauftragt ? 'Nicht beauftragt' : modus === 'anfragen' && z.anfrageStand ? z.anfrageStand : STATUS[z.status]}
                      {fs && fs.stufe !== 'ok' && <span className="ml-1 rounded px-1 text-[11px] font-semibold" style={{ background: fs.stufe === 'abgelaufen' ? '#fde2e1' : '#fff1d6', color: fs.stufe === 'abgelaufen' ? '#b42318' : '#8a5a00' }} data-testid="zeile-frist">{fs.stufe === 'abgelaufen' ? 'Angebot abgelaufen' : fs.tage === 0 ? 'läuft heute ab' : `läuft in ${fs.tage} T. ab`}</span>}
                    </td>
                  ))(modus === 'anfragen' && !z.nichtBeauftragt && z.angebotGueltigBis && fristZaehlt(z.angebotsStatus) ? fristStandMitKennzeichnung(z.angebotGueltigBis, z.angebotAbgelaufenAm, heute, erinnerungTage) : null)}
                  <td className={TD_TEXT} data-testid="zeile-phase">{PHASEN_LABEL[z.phase] ?? z.phase}</td>
                  {HAKEN.map((h) => <td key={h.key} className={`${TD_TEXT} text-center`}>{z[h.key] ? '■' : ''}</td>)}
                  {modus === 'anfragen' && (() => {
                    if (!z.abgabedatum) return <td className={TD_TEXT} data-testid="zeile-abgabe" />
                    const a = abgabeStatus(z.abgabedatum, heute)
                    const farbe = a.status === 'ueberschritten' ? '#a02626' : a.status === 'heute' || a.tage <= 3 ? '#a02626' : a.status === 'bald' ? '#8a5a12' : undefined
                    return <td className={`${TD_TEXT} tabular-nums`} style={{ color: farbe, fontWeight: farbe ? 600 : undefined }} title={abgabeText(a.tage, z.abgabeUhrzeit)} data-testid="zeile-abgabe">{dat(z.abgabedatum)}{z.abgabeUhrzeit ? ` ${z.abgabeUhrzeit}` : ''}{` · ${abgabeText(a.tage, null)}`}</td>
                  })()}
                  <td className={`${TD_TEXT} tabular-nums`}>{dat(z.vhBeginn)}</td>
                  <td className={`${TD_TEXT} tabular-nums`}>{dat(z.gvhEnde)}</td>
                  <td className={`${TD_TEXT} tabular-nums`}>{dat(z.freimeldung)}</td>
                  <td className={`${TD_TEXT} text-right tabular-nums`}>{eur(z.angebotNetto)}</td>
                  <td className={`${TD_TEXT} text-right tabular-nums`}>{eur(z.fakturiert)}</td>
                  <td className={`${TD_TEXT} text-right tabular-nums`}>{eur(z.vorhaltungNetto)}</td>
                  <td className={`${TD_TEXT} text-right tabular-nums`}>{eur(z.offen)}</td>
                  <td className={`${TD_TEXT} tabular-nums`}>{dat(z.geaendert)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 px-3 py-1.5 border-t text-[12.5px] tabular-nums" style={{ background: '#e9ecef', borderColor: '#b8b8b8' }}>
          <span>{modus === 'anfragen' ? 'Anfragen' : 'Projekte'}: <b>{summe.anzahl}</b>{summe.anzahl !== zeilen.length ? ` von ${zeilen.length}` : ''}</span>
          <span>Angebot: <b>{eur(summe.angebotNetto) || '0,00'}</b></span>
          <span>Fakturiert: <b>{eur(summe.fakturiert) || '0,00'}</b></span>
          <span>Vorhaltung: <b>{eur(summe.vorhaltungNetto) || '0,00'}</b></span>
          <span>Offen: <b>{eur(summe.offen) || '0,00'}</b></span>
          <span>Alle Beträge netto, ohne Nachträge</span>
        </div>
      </div>
    </div>
  )
}
