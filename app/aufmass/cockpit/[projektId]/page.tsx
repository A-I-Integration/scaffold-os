'use client'

// Aufmaß-Cockpit: Übersicht eines Aufmaßes. Fortschritt, Fassaden, Fläche und der nächste offene Schritt.
// Alle Zahlen kommen aus den gespeicherten Schritten (lib/aufmass-cockpit.ts). Fassaden (Länge, Höhe, Bezeichnung) lassen sich
// hier direkt erfassen; gespeichert wird im Format von Schritt 2 (lib/aufmass-fassaden.ts), alles andere bleibt in den Schritten.
import { Fragment, use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, Camera, Check, CircleDashed, Home, MapPin, Plus } from 'lucide-react'
import { cockpitAus, mitAbgeleitetenSchritten } from '@/lib/aufmass-cockpit'
import { setzeFassade, neueFassade, entferneFassade, setzeDach, DACHFORMEN, SEITEN_NAMEN, type FassadeEingabe } from '@/lib/aufmass-fassaden'
import { aktualisiereSchrittCache, loescheWizardDaten } from '@/lib/aufmass-projekt-session'
import { uebergebeEntwurfAnDatenbank } from '@/lib/aufmass-entwurf'
import { leseOeffnungen, setzeOeffnung, entferneOeffnung, neueOeffnung, type Oeffnung, type OeffnungArt } from '@/lib/aufmass-oeffnungen'
import GeruestFormular, { LEERES_FORM_S3, type AbschnittS3, type FormS3 } from '@/components/aufmaß/GeruestFormular'
import SicherheitFormular, { LEERES_FORM_S4, type FormS4 } from '@/components/aufmaß/SicherheitFormular'
import MaterialFormular, { mitVorschlaegen, type FormS5 } from '@/components/aufmaß/MaterialFormular'
import GebaeudeAngabenFormular, { LEERES_FORM_GEBAEUDE, GEBAEUDE_FELDER, type FormGebaeude } from '@/components/aufmaß/GebaeudeAngabenFormular'
import { gewerkeVonStep1 } from '@/lib/aufmass-projekt-session'
import { sichtbareGeruesttypen, leseAngeboteneTypen } from '@/lib/geruesttypen'
import Schrittleiste from '@/components/aufmaß/Schrittleiste'
import FreieAngeboteBlock from '@/components/FreieAngeboteBlock'
import Projektablauf from '@/components/aufmaß/Projektablauf'
import Schnellaufmass from '@/components/aufmaß/Schnellaufmass'
import Ladeliste from '@/components/aufmaß/Ladeliste'
import Nachaufmass from '@/components/aufmaß/Nachaufmass'
import ProjektAbrechnung from '@/components/aufmaß/ProjektAbrechnung'
import AngebotBlock from '@/components/aufmaß/AngebotBlock'
import MaterialBlock from '@/components/aufmaß/MaterialBlock'
import ProjektAufgaben from '@/components/aufmaß/ProjektAufgaben'
import NachunternehmerAngebote from '@/components/aufmaß/NachunternehmerAngebote'
import ProjektKorrespondenz from '@/components/aufmaß/ProjektKorrespondenz'
import { fassadenAusUmriss, uebernimmFassaden } from '@/lib/aufmass-plan-fassaden'
import type { PlanImport } from '@/lib/cad/plan-import'
import FassadenAnsicht from '@/components/aufmaß/FassadenAnsicht'
import { leseDxfUmriss, type DxfLeseErgebnis } from '@/lib/cad/dxf-umriss'
import { planPunkte, uebernimmPlan, hatVorhandeneFassaden, type PlanStatus } from '@/lib/aufmass-planerkennung'
import { aufmassZuCad, CAD_UEBERNAHME_KEY } from '@/lib/cad/aufmass-zu-cad'
import { standzeitWochen, setzeTermine, mietVorschau } from '@/lib/aufmass-standzeit'
import type { MieteFelder } from '@/lib/mietregel'
import { kalkulationAus } from '@/lib/aufmass-kalkulation'
import { baueScaffoldInput, eingabeFingerabdruck, kalkulationVeraltet } from '@/lib/aufmass-scaffold-input'
import { blattAus } from '@/lib/aufmass-blatt'
import { grundrissVorschau, uebernimmGrundriss } from '@/lib/aufmass-grundriss'
import { leseFreigabe, setzeFreigabe, freigabeInfo, vorschlagZuordnung, type GeruestAbschnittKurz } from '@/lib/aufmass-freigabe'
import GrundrissUpload from '@/components/aufmaß/GrundrissUpload'
import { uebergabeStand, uebernimmUebergabe, type UebergabeWahl } from '@/lib/aufmass-uebergabe'
import Uebergabeprotokoll from '@/components/Uebergabeprotokoll'
import { mitAbmeldung, abbauAufgabeText, FREIMELDUNG_STATUS, type Freimeldung } from '@/lib/freimeldung'
import { lesePins, setzePin, entfernePin, zaehlePins, PIN_NOTIZ_MAX, type FotoPin } from '@/lib/aufmass-pins'
import { uploadProjectMediaClient } from '@/lib/media-client'
import { STAENDE, standVon, leseAbschnitt, setzeAbschnitt, gruppiereAbschnitte, vorhandeneBauabschnitte, type StandId } from '@/lib/aufmass-bauabschnitte'
import { BESONDERHEITEN, leseExtra, setzeExtra, zaehleBesonderheiten } from '@/lib/aufmass-besonderheiten'
import { systemAnzeigename } from '@/lib/calculations/geruest-systeme'
import { ALLE_GERUESTTYPEN } from '@/lib/geruesttypen'

const zahl = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const AKZENT = '#e8590c'
const euro = (v: number) => v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
const feldText = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v).replace('.', ',') : '')
/** Eingabefelder einer Fassade aus dem gespeicherten Schritt 2 (0 = Hauptfassade) */
function eingabeAus(step2: unknown, i: number): FassadeEingabe {
  const s2 = (step2 ?? {}) as Record<string, unknown>
  const roh = i === 0 ? s2 : ((Array.isArray(s2.abschnitte) ? s2.abschnitte : []) as Record<string, unknown>[])[i - 1]
  return { bezeichnung: i === 0 ? '' : feldText(roh?.bezeichnung), laenge: feldText(roh?.laenge), hoehe: feldText(roh?.hoehe) }
}
const PLAN_NAME: Record<PlanStatus, string> = { erkannt: 'Erkannt', pruefen: 'Prüfen', fehlt: 'Fehlt' }
const PLAN_FARBE: Record<PlanStatus, string> = { erkannt: 'bg-green-50 text-green-800', pruefen: 'bg-amber-50 text-amber-800', fehlt: 'bg-black/[0.06] text-[#424245]' }

const ANKERUNG: Record<string, string> = { fassade: 'Fassadenanker', duesen: 'Düsenanker', dach: 'Dachanker', gewicht: 'Gewichtsanker' }
const UNTERGRUND: Record<string, string> = { beton: 'Beton / Estrich', asphalt: 'Asphalt', pflaster: 'Pflaster', erdreich: 'Erdreich / Rasen', schotter: 'Schotter', kies: 'Kies' }
const MATERIAL_ZEILEN: [string, string][] = [['arbeitsbuehnen', 'Arbeitsbühnen (Stk)'], ['rahmen', 'Rahmen (Stk)'], ['diagonale', 'Diagonalen (Stk)'], ['spindeltreppe', 'Spindeltreppen (Stk)'], ['gelander', 'Geländer (Stk)'], ['anker', 'Anker (Stk)']]

const ANGEBOT_STATUS: Record<string, string> = { erstellt: 'erstellt', versendet: 'versendet', gelesen: 'vom Kunden gelesen', angenommen: 'angenommen', korrektur: 'Korrektur gewünscht', abgelehnt: 'abgelehnt' }

// Reiter im Projekt-Cockpit: je Reiter nur ein Bereich, damit nichts unten versteckt liegt
type Reiter = 'aufmass' | 'geruest' | 'material' | 'angebot' | 'abrechnung'
const REITER: { id: Reiter; name: string }[] = [
  { id: 'aufmass', name: 'Aufmaß & Gebäude' },
  { id: 'geruest', name: 'Gerüst & Sicherheit' },
  { id: 'material', name: 'Material & Termine' },
  { id: 'angebot', name: 'Angebot' },
  { id: 'abrechnung', name: 'Abrechnung' },
]
// Sprungmarken des Projektablaufs (z. B. „Zum Angebot“) wählen den passenden Reiter
const SPRUNG_REITER: Record<string, Reiter> = {
  '#cockpit-aufmass': 'aufmass', '#cockpit-freimeldungen': 'aufmass',
  '#cockpit-angebot': 'angebot',
  '#cockpit-abrechnung': 'abrechnung',
  '#cockpit-material': 'material', '#cockpit-ladeliste': 'material',
}

export default function AufmassCockpitSeite({ params }: { params: Promise<{ projektId: string }> }) {
  const { projektId } = use(params)
  const [projekt, setProjekt] = useState<{ name?: unknown; adresse?: unknown; data?: Record<string, unknown> | null } | null>(null)
  const [reiter, setReiter] = useState<Reiter>('aufmass')
  const editorRef = useRef<HTMLDivElement>(null)
  // Reiter wechseln: ein offenes Formular (Gerüst, Sicherheit, Material, Gebäude) gehört zu seinem Reiter und schließt sich beim Verlassen
  const waehleReiter = (id: Reiter) => {
    setReiter(id)
    setBereichEdit((e) => (e && (e.nr === 2 ? 'aufmass' : e.nr === 5 ? 'material' : 'geruest') !== id ? null : e))
  }
  // zählt hoch, wenn im Block „Abrechnung“ eine Rechnung angelegt wurde (der Projektablauf lädt dann seine Anzahl neu)
  const [rechnungenStand, setRechnungenStand] = useState(0)
  const cockpit = useMemo(() => (projekt ? cockpitAus(projekt) : null), [projekt])
  const [fehler, setFehler] = useState('')
  // Fassade bearbeiten: Index (0 = Hauptfassade) und die Eingabe in großen Feldern
  const [offen, setOffen] = useState<number | null>(null)
  const [eingabe, setEingabe] = useState<FassadeEingabe>({ bezeichnung: '', laenge: '', hoehe: '' })
  const [meldung, setMeldung] = useState('')
  // Besonderheiten und Notiz der geöffneten Fassade (werden mit „Speichern“ gesichert)
  const [extra, setExtra] = useState<{ besonderheiten: string[]; notiz: string }>({ besonderheiten: [], notiz: '' })
  const [ba, setBa] = useState<{ bauabschnitt: string; stand: StandId }>({ bauabschnitt: '', stand: 'rot' })
  const ladeFassade = (s2: unknown, i: number) => { setEingabe(eingabeAus(s2, i)); const x = leseExtra(s2, i); setExtra({ besonderheiten: x.besonderheiten, notiz: x.notiz }); setBa(leseAbschnitt(s2, i)) }
  const [laeuft, setLaeuft] = useState(false)
  const [entfernenFrage, setEntfernenFrage] = useState(false)
  // Fassadenansicht: gewählte Öffnung und ihre Eingabe (Texte wie im Formular)
  const [oeffnungId, setOeffnungId] = useState<string | null>(null)
  const [oe, setOe] = useState({ breite: '', hoehe: '', abstand: '', bruestung: '' })
  const feldLaenge = useRef<HTMLInputElement>(null), feldHoehe = useRef<HTMLInputElement>(null)
  // Planerkennung: gelesene DXF-Zeichnung (bleibt im Browser) und Rückfrage vor dem Ersetzen vorhandener Fassaden
  const [plan, setPlan] = useState<{ name: string; ergebnis: DxfLeseErgebnis } | null>(null)
  const [planFrage, setPlanFrage] = useState(false)
  const [planMeldung, setPlanMeldung] = useState('')
  // Dach: Eingabe folgt dem gespeicherten Stand, bis sie geändert wird (null = unverändert)
  const [dach, setDach] = useState<{ dachform: string; firsthoehe: string } | null>(null)
  const [dachMeldung, setDachMeldung] = useState('')
  // Standzeit: Aufbau- und Abbautermin aus Schritt 5 (null = unverändert)
  const [termine, setTermine] = useState<{ aufbau: string; abbau: string } | null>(null)
  const [terminMeldung, setTerminMeldung] = useState('')
  const [gesichert, setGesichert] = useState(false)
  // Gerüst (3), Sicherheit (4) und Material (5) werden hier im Cockpit bearbeitet: null = Fassadenansicht, sonst die Eingabe
  type BereichEdit = { nr: 2; form: FormGebaeude; meldung: string } | { nr: 3; form: FormS3; abschnitte: AbschnittS3[]; meldung: string } | { nr: 4; form: FormS4; meldung: string } | { nr: 5; form: FormS5; meldung: string }
  const [bereichEdit, setBereichEdit] = useState<BereichEdit | null>(null)
  const [angeboten, setAngeboten] = useState<string[] | null>(null)
  useEffect(() => { fetch('/api/company').then((r) => r.json()).then((j) => { if (j?.success) setAngeboten(leseAngeboteneTypen(j.company?.angebotene_geruesttypen)) }).catch(() => {}) }, [])
  // 3D-Ansicht im CAD: nur für Rollen, die das CAD öffnen dürfen
  const router = useRouter()
  const [rolle, setRolle] = useState('')
  const [cadMeldung, setCadMeldung] = useState('')
  useEffect(() => { fetch('/api/me', { cache: 'no-store' }).then((r) => r.json()).then((j) => setRolle(typeof j?.role === 'string' ? j.role : '')).catch(() => {}) }, [])
  const darfCad = rolle === 'admin' || rolle === 'disponent' || rolle === 'bauleiter'
  // Preise sehen dieselben Rollen wie in Schritt 6 (Angebot): Chef und Bauleitung
  const darfPreise = rolle === 'admin' || rolle === 'bauleiter'
  const [kranSatz, setKranSatz] = useState(850)
  useEffect(() => { if (darfPreise) fetch('/api/company').then((r) => r.json()).then((j) => { if (j?.success) setKranSatz(Number(j.company?.calc_crane_day) || 850) }).catch(() => { /* Standardwert */ }) }, [darfPreise])

  useEffect(() => {
    // Ab hier ist die Datenbank die einzige Quelle: den Browser-Entwurf dieses Projekts verwerfen (lib/aufmass-entwurf.ts)
    uebergebeEntwurfAnDatenbank(projektId)
    fetch(`/api/projects?id=${encodeURIComponent(projektId)}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!j?.success) throw new Error(j?.error || 'Das Aufmaß konnte nicht geladen werden.')
      setProjekt(j.project); setFehler('')
      // Arbeitsplatz: die Hauptfassade ist gleich geöffnet (bei Brücken gibt es keine Fassadenansicht)
      if (cockpitAus(j.project).art !== 'bruecke') { ladeFassade(mitAbgeleitetenSchritten(j.project?.data).step2, 0); setOffen(0) }
    }).catch((e: unknown) => setFehler(e instanceof Error ? e.message : 'Das Aufmaß konnte nicht geladen werden.'))
  }, [projektId])

  // Aufmaß komplett leeren: Kunde, Baustelle und Termine bleiben, Schritt 2–6 beginnen neu (Regeln: lib/aufmass-zuruecksetzen.ts)
  async function aufmassZuruecksetzen() {
    if (!window.confirm('Aufmaß wirklich zurücksetzen?\n\nGelöscht werden Gebäude und Fassaden, Gerüst, Sicherheit, Material, Planung und die Berechnung (Schritt 2 bis 6).\nBleiben: Kunde, Baustelle und Termine.\n\nDer bisherige Stand wird als Version gesichert.')) return
    setLaeuft(true); setMeldung('')
    try {
      const r = await fetch('/api/projects/aufmass-zuruecksetzen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || j?.success === false) throw new Error(j?.error || 'Zurücksetzen fehlgeschlagen.')
      loescheWizardDaten()
      window.location.reload()
    } catch (e: unknown) {
      setMeldung(e instanceof Error ? e.message : 'Zurücksetzen fehlgeschlagen.')
      setLaeuft(false)
    }
  }

  // wie im Assistenten: fehlt Schritt 2, gilt das aus dem CAD-Gebäude abgeleitete (siehe mitAbgeleitetenSchritten)
  const step2 = mitAbgeleitetenSchritten(projekt?.data).step2
  async function speichere(neu: Record<string, unknown>, danachOffen: number | null) {
    setLaeuft(true); setMeldung('')
    try {
      const r = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, autosave: true, data: { step2: neu } }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || j?.success === false) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setProjekt((p) => (p ? { ...p, data: { ...(p.data ?? {}), step2: neu } } : p))
      aktualisiereSchrittCache(2, projektId, neu)
      setOffen(danachOffen); setEntfernenFrage(false); setGesichert(true)
      if (danachOffen !== null) ladeFassade(neu, danachOffen)
      return true
    } catch (e: unknown) { setMeldung(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.'); return false }
    finally { setLaeuft(false) }
  }
  function oeffne(i: number) {
    const f = cockpit?.fassaden[i]
    if (!f || cockpit?.art === 'bruecke') return
    ladeFassade(step2, i)
    setOffen(i); setMeldung(''); setEntfernenFrage(false); setOeffnungId(null); setPinId(null); setPinModus(false)
  }
  // ── Fenster und Türen der geöffneten Fassade ──
  const offeneFassade = offen !== null ? cockpit?.fassaden[offen] : undefined
  const oeffnungen = offen !== null ? leseOeffnungen(step2, offen) : []
  const k2 = (v: number) => v.toFixed(2).replace('.', ',')
  function waehleOeffnung(id: string | null) {
    setOeffnungId(id); setMeldung('')
    const o = oeffnungen.find((x) => x.id === id)
    if (o) setOe({ breite: k2(o.breiteM), hoehe: k2(o.hoeheM), abstand: k2(o.abstandM), bruestung: k2(o.bruestungM) })
  }
  async function sichereOeffnung(o: Oeffnung) {
    if (offen === null || !offeneFassade?.erfasst) return
    const r = setzeOeffnung(step2, offen, o, offeneFassade.laengeM as number, offeneFassade.hoeheM as number)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    if (await speichere(r.step2, offen)) { setOeffnungId(o.id); setOe({ breite: k2(o.breiteM), hoehe: k2(o.hoeheM), abstand: k2(o.abstandM), bruestung: k2(o.bruestungM) }) }
  }
  function neu(art: OeffnungArt) {
    if (!offeneFassade?.erfasst) return
    const o = neueOeffnung(oeffnungen, art, offeneFassade.laengeM as number, offeneFassade.hoeheM as number, crypto.randomUUID())
    if (!o) { setMeldung(`Für ${art === 'tuer' ? 'eine weitere Tür' : 'ein weiteres Fenster'} ist rechts kein Platz mehr – bitte eine vorhandene Öffnung verschieben oder verkleinern.`); return }
    void sichereOeffnung(o)
  }
  function uebernehmeOeffnung() {
    const alt = oeffnungen.find((x) => x.id === oeffnungId)
    if (!alt) return
    const z = (t: string) => { const v = Number(t.trim().replace(',', '.')); return t.trim() !== '' && Number.isFinite(v) ? v : NaN }
    const o: Oeffnung = { ...alt, breiteM: z(oe.breite), hoeheM: z(oe.hoehe), abstandM: z(oe.abstand), bruestungM: z(oe.bruestung) }
    if ([o.breiteM, o.hoeheM, o.abstandM, o.bruestungM].some((v) => Number.isNaN(v))) { setMeldung('Bitte Breite, Höhe, Abstand und Brüstung als Zahl in Metern eintragen, z. B. 1,20.'); return }
    void sichereOeffnung(o)
  }
  async function loescheOeffnung() {
    if (offen === null || !oeffnungId) return
    const r = entferneOeffnung(step2, offen, oeffnungId)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    if (await speichere(r.step2, offen)) setOeffnungId(null)
  }
  function uebernehmen() {
    if (offen === null) return
    const r = setzeFassade(step2, offen, eingabe)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    const x = setzeExtra(r.step2, offen, extra)
    if ('fehler' in x) { setMeldung(x.fehler); return }
    const y = setzeAbschnitt(x.step2, offen, ba)
    if ('fehler' in y) { setMeldung(y.fehler); return }
    void speichere(y.step2, offen)   // offen lassen: nach dem Speichern erscheint die Ansicht der Fassade
  }
  async function anlegen(name: string) {
    const r = neueFassade(step2, name)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    await speichere(r.step2, r.index)
  }
  function entfernen() {
    if (offen === null) return
    const r = entferneFassade(step2, offen)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    void speichere(r.step2, 0)
  }

  async function planLesen(datei: File) {
    setPlanMeldung(''); setPlanFrage(false)
    if (!/\.dxf$/i.test(datei.name)) { setPlan(null); setPlanMeldung('Hier werden DXF-Zeichnungen gelesen. PDF, Foto oder Scan bitte in Schritt 2 auswerten.'); return }
    try { setPlan({ name: datei.name, ergebnis: leseDxfUmriss(await datei.text()) }) }
    catch { setPlan(null); setPlanMeldung('Die Datei konnte nicht gelesen werden.') }
  }
  async function planUebernehmen() {
    if (!plan || !plan.ergebnis.ok) return
    if (hatVorhandeneFassaden(step2) && !planFrage) { setPlanFrage(true); return }
    const r = uebernimmPlan(step2, plan.ergebnis, () => crypto.randomUUID())
    if (await speichere(r.step2, 0)) {
      setPlanMeldung(`${r.fassaden} Fassaden und ${r.oeffnungen} Öffnungen aus „${plan.name}“ übernommen. Orange markierte Fassaden bitte ansehen und speichern, damit sie als geprüft gelten.`)
      setPlan(null); setPlanFrage(false)
    }
  }

  const s2Obj = (step2 ?? {}) as Record<string, unknown>
  const txt = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v).replace('.', ',') : '')
  const dachGespeichert = { dachform: (DACHFORMEN as readonly string[]).includes(txt(s2Obj.dachform)) ? txt(s2Obj.dachform) : '', firsthoehe: txt(s2Obj.firsthoehe) }
  const dachEingabe = dach ?? dachGespeichert
  async function dachSpeichern() {
    const r = setzeDach(step2, dachEingabe)
    if ('fehler' in r) { setDachMeldung(r.fehler); return }
    setDachMeldung('')
    if (await speichere(r.step2, offen)) setDach(null)
  }
  // ── Standzeit und Miete ──
  const daten = (projekt?.data ?? {}) as Record<string, unknown>
  const s5 = (daten.step5 ?? {}) as Record<string, unknown>
  const termineGespeichert = { aufbau: feldText(s5.liefertermin), abbau: feldText(s5.abholtermin) }
  const terminEingabe = termine ?? termineGespeichert
  const wochen = standzeitWochen(terminEingabe.aufbau, terminEingabe.abbau)
  const geruestFlaeche = Number((daten.kiResult as { totalAreaM2?: number } | null | undefined)?.totalAreaM2) || 0
  const mietregel = (daten.angebotAnpassungen as { miete?: Partial<MieteFelder> } | null | undefined)?.miete
  const miete = mietVorschau(mietregel, wochen, geruestFlaeche)
  const kalk = useMemo(() => kalkulationAus(projekt?.data, kranSatz), [projekt, kranSatz])
  // Wurden seit der letzten Berechnung Maße oder Angaben geändert? (null = nicht feststellbar)
  const veraltet = useMemo(() => kalkulationVeraltet(mitAbgeleitetenSchritten(projekt?.data)), [projekt])
  // ── Gerüst (aus Schritt 3) und Besonderheiten ──
  const s3 = (mitAbgeleitetenSchritten(projekt?.data).step3 ?? {}) as Record<string, unknown>
  const geruest = {
    system: systemAnzeigename(feldText(s3.system) || undefined, feldText(s3.customSystem)) || 'herstellerneutral',
    typ: ALLE_GERUESTTYPEN.find((t) => t.id === feldText(s3.geruesttyp))?.name || (feldText(s3.geruesttyp) ? feldText(s3.geruesttyp) : 'noch nicht gewählt'),
    feld: feldText(s3.feldlange) ? `${feldText(s3.feldlange).replace('.', ',')} m` : 'offen',
  }
  const s4 = (mitAbgeleitetenSchritten(projekt?.data).step4 ?? {}) as Record<string, unknown>
  const angebotsStatusText = ANGEBOT_STATUS[feldText(daten.angebotsStatus)] ?? ''
  const abschnitteBerechnet = ((daten.kiResult as { sectionBreakdown?: { bezeichnung: string; fields: number; levels: number }[] } | null | undefined)?.sectionBreakdown ?? [])
  const extraGespeichert = offen !== null ? leseExtra(step2, offen) : null
  const besonderheitenZahl = zaehleBesonderheiten(step2, cockpit?.art === 'bruecke' ? 0 : cockpit?.fassaden.length ?? 0)
  async function termineSpeichern() {
    const r = setzeTermine(daten.step5, terminEingabe)
    if ('fehler' in r) { setTerminMeldung(r.fehler); return }
    setLaeuft(true); setTerminMeldung('')
    try {
      const res = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, autosave: true, data: { step5: r.step5 } }) })
      const j = await res.json().catch(() => null)
      if (!res.ok || j?.success === false) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setProjekt((p) => (p ? { ...p, data: { ...(p.data ?? {}), step5: r.step5 } } : p))
      aktualisiereSchrittCache(5, projektId, r.step5)
      setTermine(null); setGesichert(true)
    } catch (e: unknown) { setTerminMeldung(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.') }
    finally { setLaeuft(false) }
  }
  // ── Übergabe: abgelegtes Protokoll mit Vorhaltung und Ampel verbinden (nur auf ausdrückliche Auswahl) ──
  const [uebergabeNeu, setUebergabeNeu] = useState<{ datum: string; wahl: UebergabeWahl } | null>(null)
  const [uebergabeMeldung, setUebergabeMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  async function uebergabeUebernehmen() {
    if (!uebergabeNeu) return
    const r = uebernimmUebergabe(projekt?.data, uebergabeNeu.datum, uebergabeNeu.wahl, cockpit?.fassaden.length ?? 0)
    if ('fehler' in r) { setUebergabeMeldung({ ok: false, text: r.fehler }); return }
    setLaeuft(true); setUebergabeMeldung(null)
    try {
      const sende = async (data: Record<string, unknown>, autosave: boolean) => {
        const res = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, ...(autosave ? { autosave: true } : { aenderungsgrund: 'Übergabe laut Protokoll' }), data }) })
        const j = await res.json().catch(() => null)
        if (!res.ok || j?.success === false) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
        setProjekt((p) => (p ? { ...p, data: { ...(p.data ?? {}), ...data } } : p))
      }
      if (r.vorhaltung) await sende({ vorhaltung: r.vorhaltung }, false)
      if (r.step2) { await sende({ step2: r.step2 }, true); aktualisiereSchrittCache(2, projektId, r.step2); if (offen !== null) ladeFassade(r.step2, offen) }
      setUebergabeNeu(null); setGesichert(true)
      setUebergabeMeldung({ ok: true, text: 'Übernommen.' })
    } catch (e: unknown) { setUebergabeMeldung({ ok: false, text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setLaeuft(false) }
  }
  // ── Freimeldungen vom Auftraggeber (QR-Code am Gerüst): ansehen, bestätigen oder ablehnen ──
  const darfFreimeldungSehen = rolle === 'admin' || rolle === 'disponent' || rolle === 'bauleiter'
  const darfFreimeldungBearbeiten = rolle === 'admin' || rolle === 'disponent'
  const [freimeldungen, setFreimeldungen] = useState<Freimeldung[]>([])
  const [freiMeldung, setFreiMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    if (!darfFreimeldungSehen) return
    let aktiv = true
    fetch(`/api/freimeldungen?project_id=${encodeURIComponent(projektId)}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktiv && j?.success) setFreimeldungen(j.freimeldungen || []) }).catch(() => { /* ohne Freimeldungen weiter */ })
    return () => { aktiv = false }
  }, [darfFreimeldungSehen, projektId])
  async function freimeldungBearbeiten(f: Freimeldung, status: 'bestaetigt' | 'abgelehnt') {
    setLaeuft(true); setFreiMeldung(null)
    try {
      const jsonPost = async (pfad: string, method: string, body: unknown) => {
        const res = await fetch(pfad, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        const j = await res.json().catch(() => null)
        if (!res.ok || j?.success === false) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
        return j
      }
      const j = await jsonPost('/api/freimeldungen', 'PATCH', { id: f.id, status })
      setFreimeldungen((l) => l.map((x) => (x.id === f.id ? { ...x, ...(j.freimeldung ?? { status }) } : x)))
      if (status === 'abgelehnt') { setFreiMeldung({ ok: true, text: 'Freimeldung abgelehnt. Es wurde nichts geändert.' }); return }
      const teile = ['Freimeldung bestätigt.']
      // Abmeldung in die Vorhaltung (nur gesamtes Gerüst und nur mit Vereinbarung); Fehler hier machen die Bestätigung nicht rückgängig
      const a = mitAbmeldung(projekt?.data, f)
      if ('vorhaltung' in a) {
        try { await jsonPost('/api/projects', 'PATCH', { id: projektId, aenderungsgrund: 'Freimeldung durch den Auftraggeber', data: { vorhaltung: a.vorhaltung } }); setProjekt((p) => (p ? { ...p, data: { ...(p.data ?? {}), vorhaltung: a.vorhaltung } } : p)); teile.push('Abmeldung in der Vorhaltung eingetragen.') }
        catch (e: unknown) { teile.push(`Abmeldung nicht eingetragen: ${e instanceof Error ? e.message : 'Fehler'}`) }
      } else teile.push(a.hinweis)
      // Meldung auf der QR-Seite am Gerüst
      try {
        const am = f.created_at.slice(0, 10) <= f.frei_ab ? f.created_at.slice(0, 10) : f.frei_ab
        await jsonPost('/api/baustellenmappe', 'POST', { action: 'meldung', project_id: projektId, art: 'freigemeldet', am, zum: f.frei_ab, zusatz: f.bereich ? `Bereich: ${f.bereich}` : '' })
        teile.push('Meldung am Gerüst (QR-Seite) gesetzt.')
      } catch (e: unknown) { teile.push(`Meldung am Gerüst nicht gesetzt: ${e instanceof Error ? e.message : 'Fehler'}`) }
      // Aufgabe für die Disposition: dort wird der Abbau-Einsatz geplant (kein Einsatz wird von selbst angelegt)
      try {
        await jsonPost('/api/disposition/aufgaben', 'POST', { project_id: projektId, art: 'meldung', text: abbauAufgabeText(f) })
        teile.push('Aufgabe „Abbau planen“ liegt in der Disposition.')
      } catch (e: unknown) { teile.push(`Aufgabe für die Disposition nicht angelegt: ${e instanceof Error ? e.message : 'Fehler'}`) }
      setFreiMeldung({ ok: true, text: teile.join(' ') })
    } catch (e: unknown) { setFreiMeldung({ ok: false, text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setLaeuft(false) }
  }
  // ── Foto-Pins an der Fassade ──
  const [pinModus, setPinModus] = useState(false)
  const [pinId, setPinId] = useState<string | null>(null)
  const [pinNotiz, setPinNotiz] = useState('')
  const [pinFotoLaeuft, setPinFotoLaeuft] = useState(false)
  const fotoUrl = (pfad: string) => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/project-media/${pfad}`
  const pinWaehlen = (p: FotoPin | null) => { setPinId(p?.id ?? null); setPinNotiz(p?.notiz ?? ''); setPinModus(false); if (p) setOeffnungId(null) }
  async function pinSichern(p: FotoPin) {
    const f = offen !== null ? cockpit?.fassaden[offen] : null
    if (offen === null || !f?.erfasst) return false
    const r = setzePin(step2, offen, p, f.laengeM as number, f.hoeheM as number)
    if ('fehler' in r) { setMeldung(r.fehler); return false }
    const ok = await speichere(r.step2, offen)
    if (ok) { setPinId(p.id); setPinNotiz(p.notiz) }
    return ok
  }
  async function pinEntfernen(id: string) {
    if (offen === null) return
    const r = entfernePin(step2, offen, id)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    if (await speichere(r.step2, offen)) pinWaehlen(null)
  }
  async function pinFoto(p: FotoPin, datei: File | undefined) {
    if (!datei) return
    setPinFotoLaeuft(true); setMeldung('')
    try {
      let sitzung = ''
      try { sitzung = localStorage.getItem('scaffold_session_id') || '' } catch { /* ohne Sitzung: das Foto hängt am Projekt */ }
      const m = await uploadProjectMediaClient(datei, sitzung || 'cockpit', projektId)
      await pinSichern({ ...p, notiz: pinNotiz, fotoPfad: m.storage_path, fotoName: m.file_name })
    } catch (e: unknown) { setMeldung(e instanceof Error ? e.message : 'Das Foto konnte nicht hochgeladen werden.') }
    finally { setPinFotoLaeuft(false) }
  }
  // ── Neu berechnen: dieselbe Materialberechnung wie in Schritt 6, Ergebnis wird am Aufmaß gespeichert ──
  const [rechnet, setRechnet] = useState(false)
  const [rechenMeldung, setRechenMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [rechenFrage, setRechenFrage] = useState(false)
  async function neuBerechnen(bestaetigt = false) {
    const d = mitAbgeleitetenSchritten(projekt?.data)
    const status = typeof projekt?.data?.angebotsStatus === 'string' ? projekt.data.angebotsStatus : ''
    // Ein schon versendetes oder angenommenes Angebot ändert seinen Wert nie ohne ausdrückliche Bestätigung
    if (!bestaetigt && d.kiResult && ['versendet', 'gelesen', 'angenommen'].includes(status)) { setRechenFrage(true); setRechenMeldung(null); return }
    setRechenFrage(false); setRechnet(true); setRechenMeldung(null)
    try {
      const eingabe = baueScaffoldInput(d.step1 ?? {}, d.step2 ?? {}, d.step3 ?? {}, d.step4 ?? {})
      if (!eingabe.lengthM || !eingabe.heightM) throw new Error('Länge und Höhe fehlen. Bitte zuerst eine Fassade mit Maßen speichern.')
      const res = await fetch('/api/ki-material', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(eingabe) })
      const j = await res.json().catch(() => null)
      if (!res.ok || !j?.data) throw new Error(j?.error || 'Berechnung fehlgeschlagen.')
      const ergebnis = { ...j.data, eingabeStand: eingabeFingerabdruck(eingabe) }
      const sp = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, aenderungsgrund: 'Neu berechnet im Aufmaß-Cockpit', data: { kiResult: ergebnis } }) })
      const sj = await sp.json().catch(() => null)
      if (!sp.ok || sj?.success === false) throw new Error(sj?.error || 'Die Berechnung konnte nicht gespeichert werden.')
      setProjekt((p) => (p ? { ...p, data: { ...(p.data ?? {}), kiResult: ergebnis } } : p))
      setGesichert(true)
      setRechenMeldung({ ok: true, text: `Neu berechnet und gespeichert.${typeof j.preisHinweis === 'string' && j.preisHinweis ? ` ${j.preisHinweis}` : ''}` })
    } catch (e: unknown) { setRechenMeldung({ ok: false, text: e instanceof Error ? e.message : 'Berechnung fehlgeschlagen.' }) }
    finally { setRechnet(false) }
  }
  // ── Plan, PDF oder Bild auswerten: Ergebnis prüfen und auf Klick in das Aufmaß übernehmen ──
  const [planAuswertung, setPlanAuswertung] = useState(false)
  const [grundrissDaten, setGrundrissDaten] = useState<Record<string, unknown> | null>(null)
  const [grundrissMeldung, setGrundrissMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const grundrissMelden = useCallback((d: Record<string, unknown>) => { setGrundrissDaten(d); setGrundrissMeldung(null) }, [])
  // Eine eben in Schritt 1 gelaufene Plan-Auswertung (Kachel „Grundrisse“) wartet im Browser: hier zur Übernahme anbieten.
  // Das Kennzeichen „frisch“ wird dabei verbraucht, damit dieselbe Auswertung nicht bei einem anderen Projekt erscheint.
  const [ausSchritt1, setAusSchritt1] = useState(false)
  // Aus den Zeichenlinien gelesener PDF-Plan: Fassadenseiten des Hauptgeschosses zur Übernahme
  const [pdfPlan, setPdfPlan] = useState<PlanImport | null>(null)
  const planSeiten = useMemo(() => {
    const g = pdfPlan?.geschosse.find((x) => x.ebene === pdfPlan.hauptEbene)
    return g ? { titel: g.titel, ...fassadenAusUmriss(g.umriss, { offen: g.umrissOffen === true }) } : null
  }, [pdfPlan])
  const [planHoehe, setPlanHoehe] = useState('')
  async function planSeitenUebernehmen() {
    if (!planSeiten) return
    if (hatVorhandeneFassaden(step2) && !window.confirm('Im Aufmaß stehen schon Fassaden. Sie werden durch die Seiten aus dem Plan ersetzt. Fortfahren?')) return
    const hTxt = planHoehe.trim().replace(',', '.')
    const h = hTxt === '' ? null : Number(hTxt)
    if (h !== null && (!Number.isFinite(h) || h <= 0 || h > 200)) { setGrundrissMeldung({ ok: false, text: 'Die Höhe für alle Fassaden ist ungültig. Bitte in Metern eintragen, zum Beispiel 9,50, oder das Feld leer lassen.' }); return }
    const r = uebernimmFassaden(step2, planSeiten.fassaden, h)
    if (!r) return
    if (await speichere(r.step2, 0)) { setGrundrissMeldung({ ok: true, text: h !== null ? `${r.fassaden} Fassaden aus dem Plan übernommen, alle mit ${planHoehe.trim()} m Höhe. Bitte die Fassaden ansehen und speichern, damit sie als geprüft gelten.` : `${r.fassaden} Fassaden aus dem Plan übernommen. Bitte je Fassade die Höhe eintragen und speichern, damit sie als geprüft gilt.` }); setPdfPlan(null); setPlanAuswertung(false) }
    else setGrundrissMeldung({ ok: false, text: 'Die Übernahme konnte nicht gespeichert werden.' })
  }
  // Plan aus Schritt 1: Die erkannten Maße gehen von selbst ins Aufmaß (nur leere Felder; eine nur geschätzte Höhe nie still).
  // Was dabei offen bleibt, zeigt die Vorschau mit den beiden Knöpfen. Die Marke im Browser wird erst nach dem Speichern gelöscht.
  const grundrissAuto = useRef(false)
  useEffect(() => {
    if (!projekt || grundrissAuto.current) return
    let d: Record<string, unknown> | null = null
    try {
      if (localStorage.getItem('scaffold_grundriss_fresh') !== '1') return
      d = JSON.parse(localStorage.getItem('scaffold_grundriss_daten') || 'null')
    } catch { return }
    grundrissAuto.current = true
    const markeWeg = () => { try { localStorage.removeItem('scaffold_grundriss_fresh') } catch { /* ohne Browser-Speicher */ } }
    if (!d || typeof d !== 'object' || Object.keys(d).length === 0) { markeWeg(); return }
    const daten: Record<string, unknown> = d
    let pl: PlanImport | null = null
    try { pl = JSON.parse(localStorage.getItem('scaffold_plan_import') || 'null') } catch { pl = null }
    setGrundrissDaten(daten)
    if (pl && Array.isArray(pl.geschosse)) setPdfPlan(pl)
    const ohneSchaetzung = daten.hoehe ? daten : { ...daten, hoehe_geschaetzt: undefined }
    const r = cockpit?.art === 'bruecke' ? { step2: {} as Record<string, unknown>, geaendert: 0 } : uebernimmGrundriss(step2, ohneSchaetzung, false)
    void (async () => {
      const gespeichert = r.geaendert > 0 ? await speichere(r.step2, 0) : true
      if (gespeichert) markeWeg()
      const stand = gespeichert && r.geaendert > 0 ? r.step2 : step2
      const offenBleibt = grundrissVorschau(stand, daten).filter((z) => z.alt !== z.neu)
      if (gespeichert && r.geaendert > 0) {
        setGrundrissMeldung({ ok: true, text: `${r.geaendert} ${r.geaendert === 1 ? 'Angabe' : 'Angaben'} aus dem Grundriss ins Aufmaß übernommen. Bitte die Hauptfassade prüfen.${offenBleibt.some((z) => z.geschaetzt) ? ' Die Höhe ist nur geschätzt und noch nicht eingetragen.' : ''}` })
      }
      if (offenBleibt.length > 0 || !gespeichert) { setAusSchritt1(true); setPlanAuswertung(true); setBereichEdit(null) }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projekt])
  // Öffnet sich ein Bereich zum Bearbeiten, wechselt der Reiter dorthin und die Eingabe liegt sichtbar oben
  useEffect(() => {
    if (!bereichEdit) return
    setReiter(bereichEdit.nr === 2 ? 'aufmass' : bereichEdit.nr === 5 ? 'material' : 'geruest')
    const t = setTimeout(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bereichEdit?.nr])
  // Links wie „Zum Angebot“ (#cockpit-angebot) wählen den Reiter und springen zum Block
  useEffect(() => {
    const pruefe = () => {
      const ziel = SPRUNG_REITER[window.location.hash]
      if (!ziel) return
      waehleReiter(ziel)
      for (const ms of [80, 500, 1500]) setTimeout(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), ms)
    }
    pruefe()
    window.addEventListener('hashchange', pruefe)
    return () => window.removeEventListener('hashchange', pruefe)
  }, [])
  const uploadSitzung = useMemo(() => { try { return (typeof window !== 'undefined' && localStorage.getItem('scaffold_session_id')) || 'cockpit' } catch { return 'cockpit' } }, [])
  async function grundrissUebernehmen(ersetzen: boolean) {
    if (!grundrissDaten) return
    const r = uebernimmGrundriss(step2, grundrissDaten, ersetzen)
    if (r.geaendert === 0) { setGrundrissMeldung({ ok: true, text: 'Nichts zu übernehmen: die Angaben stehen schon so im Aufmaß.' }); return }
    if (await speichere(r.step2, 0)) { setGrundrissMeldung({ ok: true, text: `${r.geaendert} ${r.geaendert === 1 ? 'Angabe' : 'Angaben'} übernommen. Bitte die Hauptfassade prüfen und speichern.` }); setPlanAuswertung(false) }
    else setGrundrissMeldung({ ok: false, text: 'Die Übernahme konnte nicht gespeichert werden.' })
  }
  // ── Gerüstabschnitte (Baustellenmappe): Fassade mit Nutzungsfreigabe verbinden ──
  const [geruestAbschnitte, setGeruestAbschnitte] = useState<GeruestAbschnittKurz[]>([])
  useEffect(() => {
    let aktiv = true
    fetch(`/api/geruest-abschnitte?project_id=${encodeURIComponent(projektId)}`, { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (aktiv && j?.success && Array.isArray(j.abschnitte)) setGeruestAbschnitte(j.abschnitte.map((a: { id: string; bezeichnung: string; status: string }) => ({ id: a.id, bezeichnung: a.bezeichnung, status: a.status as GeruestAbschnittKurz['status'] }))) })
      .catch(() => { /* keine Verknüpfung möglich, wenn die Baustellenmappe noch leer ist */ })
    return () => { aktiv = false }
  }, [projektId])
  async function freigabeSpeichern(id: string) {
    if (offen === null) return
    const r = setzeFreigabe(step2, offen, id)
    if ('fehler' in r) { setMeldung(r.fehler); return }
    await speichere(r.step2, offen)
  }
  function bereichOeffnen(nr: 2 | 3 | 4 | 5) {
    const d = mitAbgeleitetenSchritten(projekt?.data)
    if (nr === 2) {
      // Gebäudeangaben: nur die Felder dieses Formulars; Fassadenmaße, Öffnungen, Pins usw. bleiben beim Speichern unberührt
      const s2 = (d.step2 ?? {}) as Record<string, unknown>
      const form: FormGebaeude = { ...LEERES_FORM_GEBAEUDE }
      for (const k of GEBAEUDE_FELDER) if (s2[k] !== undefined && s2[k] !== null) (form as unknown as Record<string, unknown>)[k] = s2[k]
      form.abschnitte = Array.isArray(s2.abschnitte) ? (s2.abschnitte as FormGebaeude['abschnitte']) : []
      form.balkone = Array.isArray(s2.balkone) ? (s2.balkone as FormGebaeude['balkone']) : []
      form.hindernisse = Array.isArray(s2.hindernisse) ? (s2.hindernisse as string[]) : []
      setBereichEdit({ nr, form, meldung: '' })
      return
    }
    if (nr === 3) {
      const roh = ((d.step2 as { abschnitte?: unknown } | undefined)?.abschnitte)
      setBereichEdit({ nr, form: { ...LEERES_FORM_S3, ...((d.step3 ?? {}) as Partial<FormS3>) }, abschnitte: Array.isArray(roh) ? (roh as AbschnittS3[]) : [], meldung: '' })
    } else if (nr === 4) setBereichEdit({ nr, form: { ...LEERES_FORM_S4, ...((d.step4 ?? {}) as Partial<FormS4>) }, meldung: '' })
    else setBereichEdit({ nr, form: mitVorschlaegen(d.step5 ?? null, d.step1 ?? null, d.step2 ?? null, d.step4 ?? null) as FormS5, meldung: '' })
  }
  const geruestOeffnen = () => bereichOeffnen(3)
  // Sprung aus den Schritt-Seiten: …/cockpit/<id>?bereich=3|4|5 öffnet den Bereich einmal direkt zur Bearbeitung
  const bereichAusLink = useRef(false)
  useEffect(() => {
    if (!projekt || !cockpit || bereichAusLink.current) return
    bereichAusLink.current = true
    const nr = Number(new URLSearchParams(window.location.search).get('bereich'))
    if ((nr === 3 || nr === 4 || nr === 5) && cockpit.art !== 'bruecke') bereichOeffnen(nr)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projekt, cockpit])
  async function bereichSpeichern(): Promise<boolean> {
    const e = bereichEdit
    if (!e) return false
    if (e.nr === 3 && !e.form.geruesttyp) { setBereichEdit({ ...e, meldung: 'Bitte wähle einen Gerüsttyp aus.' }); return false }
    setLaeuft(true)
    try {
      const d = mitAbgeleitetenSchritten(projekt?.data)
      const neu: Record<string, unknown> = e.nr === 2 ? {} : { [`step${e.nr}`]: e.form }
      if (e.nr === 2) {
        const s2alt = (d.step2 ?? {}) as Record<string, unknown>
        const felder: Record<string, unknown> = {}
        for (const k of GEBAEUDE_FELDER) felder[k] = e.form[k]
        neu.step2 = { ...s2alt, ...felder }
      }
      if (e.nr === 3) {
        const s2alt = (d.step2 ?? {}) as Record<string, unknown>
        const typenGeaendert = Array.isArray(s2alt.abschnitte) && e.abschnitte.some((a, i) => (a.geruesttyp || '') !== String(((s2alt.abschnitte as AbschnittS3[])[i] || {}).geruesttyp || ''))
        if (typenGeaendert) neu.step2 = { ...s2alt, abschnitte: e.abschnitte }
      }
      const res = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projektId, autosave: true, data: neu }) })
      const j = await res.json().catch(() => null)
      if (!res.ok || j?.success === false) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setProjekt((p) => (p ? { ...p, data: { ...(p.data ?? {}), ...neu } } : p))
      for (const [k, v] of Object.entries(neu)) aktualisiereSchrittCache(Number(k.slice(4)), projektId, v)
      setBereichEdit(null); setGesichert(true)
      return true
    } catch (err: unknown) { setBereichEdit((x) => (x ? { ...x, meldung: err instanceof Error ? err.message : 'Speichern fehlgeschlagen.' } : x)); return false }
    finally { setLaeuft(false) }
  }
  // „Speichern & weiter“ in der Fußleiste: nach dem Speichern öffnet sich der nächste offene Schritt von selbst
  const weiterNachSpeichern = useRef(false)
  useEffect(() => {
    if (!weiterNachSpeichern.current || !cockpit || bereichEdit) return
    weiterNachSpeichern.current = false
    const nr = cockpit.naechster?.nr
    if ((nr === 3 || nr === 4 || nr === 5) && cockpit.art !== 'bruecke') bereichOeffnen(nr)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projekt])
  function imCadOeffnen() {
    const d = mitAbgeleitetenSchritten(projekt?.data)
    const r = aufmassZuCad({ step2: d.step2 as Record<string, unknown> | undefined, step3: d.step3 as Record<string, unknown> | undefined, kiResult: (d.kiResult as object | undefined) ?? null })
    if (!r.ok || !r.building) { setCadMeldung(`Für die 3D-Ansicht fehlen noch: ${r.fehlend.join(', ')}. Tipp: linke oder rechte Seite mit Maß erfassen, dann ist die Gebäudebreite bekannt.`); return }
    try {
      sessionStorage.setItem(CAD_UEBERNAHME_KEY, JSON.stringify({ building: r.building, systemId: r.systemId, hinweise: r.hinweise, projektName: cockpit?.projekt, baustelle: cockpit?.adresse }))
    } catch { setCadMeldung('Die Daten konnten nicht für das CAD zwischengespeichert werden (Browser-Speicher gesperrt).'); return }
    router.push('/cad?aus=aufmass')
  }

  if (fehler) return <main className='mx-auto max-w-5xl p-6'><p role='alert' className='rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800'>{fehler}</p></main>
  if (!cockpit) return <main className='mx-auto max-w-5xl p-6 text-sm text-[#86868b]'>Aufmaß wird geladen …</main>

  const c = cockpit
  const aktReiter: Reiter = c.art === 'bruecke' && reiter === 'geruest' ? 'aufmass' : reiter
  const schrittLink = (nr: number) => `/aufmass/schritt${nr}?id=${projektId}`
  const tafel = 'rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
  const tafelKopf = 'border-b border-slate-100 px-4 py-3 text-[13px] font-semibold text-slate-900'
  const teile = c.art === 'bruecke' ? 'Felder' : 'Fassaden'
  const feld = 'mt-1 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-[15px] text-slate-900 focus:border-slate-500 focus:outline-none'
  const zeileFeld = 'flex items-center justify-between gap-3 text-sm text-slate-600'
  const knopf = 'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50'
  const fehlendeSeiten = SEITEN_NAMEN.filter((n) => !c.fassaden.some((f) => f.name.trim().toLowerCase() === n.toLowerCase()))
  const aktiv = offen !== null ? c.fassaden[offen] : undefined
  const aktivName = offen === 0 ? 'Hauptfassade' : aktiv?.name || 'Fassade'
  // Gliederung nach Bauabschnitten mit Stand (Ampel) je Fassade
  const gruppen = gruppiereAbschnitte(step2, c.fassaden.length)
  const baNamen = vorhandeneBauabschnitte(step2, c.fassaden.length)
  const mitAmpel = c.art !== 'bruecke'
  const punkt = (id: StandId, gross?: boolean) => <span title={standVon(id).name} className={`inline-block shrink-0 rounded-full ring-2 ring-white ${gross ? 'h-3 w-3' : 'h-2.5 w-2.5'}`} style={{ background: standVon(id).farbe }} data-testid='cockpit-ampel' data-stand={id}><span className='sr-only'>{standVon(id).name}</span></span>
  const freigabeFarbe: Record<'gruen' | 'orange' | 'rot' | 'grau', string> = { gruen: '#16a34a', orange: '#f59e0b', rot: '#dc2626', grau: '#94a3b8' }
  const blatt = blattAus(step2, c.fassaden.map((f) => f.name))
  const pins = offen !== null ? lesePins(step2, offen) : []
  const pinAktiv = pins.find((p) => p.id === pinId) ?? null
  const pinNr = pinAktiv ? pins.indexOf(pinAktiv) + 1 : 0
  const pinsGesamt = zaehlePins(step2, c.fassaden.length)
  const ueStand = uebergabeStand(projekt?.data)
  const freiNeu = freimeldungen.filter((f) => f.status === 'neu').length
  const datumText = (iso: string) => (iso ? iso.split('-').reverse().join('.') : '')
  const fassadeStatus = (f: (typeof c.fassaden)[number]) => (f.ausPlan ? 'Aus Plan – prüfen' : f.erfasst ? 'Erfasst' : 'Offen')
  const kennzahl = (name: string, wert: React.ReactNode, zusatz?: string, testid?: string) => (
    <div className='min-w-[120px] border-l border-slate-200 pl-4 first:border-l-0 first:pl-0'>
      <p className='text-[11px] text-slate-500'>{name}</p>
      <p className='text-lg font-semibold leading-tight text-slate-900' data-testid={testid}>{wert}</p>
      {zusatz && <p className='text-[11px] text-slate-500'>{zusatz}</p>}
    </div>
  )

  return (
    <main className='mx-auto max-w-[1560px] space-y-3 p-3 sm:p-4' data-testid='aufmass-cockpit'>
      {/* Kopf: Projekt, Speicherstand, Sprung zum Angebot */}
      <header className='flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-5 py-3 text-white'>
        <div className='min-w-0'>
          <h1 className='truncate text-lg font-semibold' style={{ color: '#ffffff' }} data-testid='cockpit-projekt'><span className='font-normal' style={{ color: '#cbd5e1' }}>Aufmaß – </span>{c.projekt || 'Aufmaß ohne Namen'}</h1>
          <p className='truncate text-sm' style={{ color: '#cbd5e1' }}>{c.adresse || 'Adresse fehlt'}{(() => { const d = projekt?.data as { bauvorhabenNr?: string; angebotNr?: string; auftragsbestaetigungNr?: string } | null; if (!d) return null; const teile: string[] = []; if (d.bauvorhabenNr) teile.push(d.bauvorhabenNr); if (d.angebotNr) teile.push('Angebot ' + d.angebotNr); if (d.auftragsbestaetigungNr) teile.push('AB ' + d.auftragsbestaetigungNr); return teile.length > 0 ? <span data-testid='cockpit-nummern'> · {teile.join(' · ')}</span> : null })()}</p>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          {gesichert && <span className='inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-sm font-medium text-emerald-300' data-testid='cockpit-gesichert'><Check className='h-4 w-4' aria-hidden='true' />Gespeichert</span>}
          {darfCad && <button type='button' onClick={aufmassZuruecksetzen} disabled={laeuft} className='h-10 rounded-lg border border-red-300/60 px-3 text-sm font-medium text-red-200 hover:bg-red-500/15 disabled:opacity-50' title='Leert das ganze Aufmaß (Schritt 2 bis 6). Kunde, Baustelle und Termine bleiben.' data-testid='cockpit-zuruecksetzen'>Aufmaß zurücksetzen</button>}
          {darfCad && c.art !== 'bruecke' && <button type='button' onClick={imCadOeffnen} className='h-10 rounded-lg border border-white/25 px-3 text-sm font-medium hover:bg-white/10' data-testid='cockpit-cad'>In 3D ansehen (CAD)</button>}
          <Link href={schrittLink(6)} className='inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold text-white' style={{ background: AKZENT }} data-testid='cockpit-zum-angebot'>Zum Angebot <ArrowRight className='h-4 w-4' aria-hidden='true' /></Link>
        </div>
      </header>

      {/* Projektablauf des Büros: Anfrage → Aufmaß → Angebot → Auftrag → Aufbau → Abrechnung, mit dem nächsten Schritt */}
      {projekt && <Projektablauf projekt={{ ...projekt, id: projektId }} darfBuero={rolle === 'admin' || rolle === 'disponent'} onPhase={(phase) => setProjekt((p) => (p ? { ...p, dispo_phase: phase } : p))} onData={(teil) => setProjekt((p) => (p ? { ...p, data: { ...(p.data ?? {}), ...teil } } : p))} rechnungenStand={rechnungenStand} />}
      {/* Aufgaben zum Projekt: verteilen, Fälligkeit, abhaken */}
      {projekt && <ProjektAufgaben projektId={projektId} projekt={projekt as { name?: unknown; adresse?: unknown }} />}
      {/* Reiter: je Bereich eine Ansicht statt einer langen Seite */}
      <nav className='z-20 flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white/95 p-1.5 shadow-sm backdrop-blur lg:sticky lg:top-2' aria-label='Bereiche des Projekts' data-testid='cockpit-reiter'>
        {REITER.filter((t) => t.id !== 'geruest' || c.art !== 'bruecke').map((t) => (
          <button key={t.id} type='button' aria-current={aktReiter === t.id ? 'page' : undefined} onClick={() => waehleReiter(t.id)} data-testid={`cockpit-reiter-${t.id}`}
            className={`h-10 flex-1 whitespace-nowrap rounded-xl px-3 text-sm font-semibold transition ${aktReiter === t.id ? 'text-white shadow-sm' : 'text-slate-700 hover:bg-slate-100'}`}
            style={aktReiter === t.id ? { background: AKZENT } : undefined}>{t.name}</button>
        ))}
      </nav>
      {/* Bearbeiten eines Bereichs (Gebäude, Gerüst, Sicherheit, Material): immer oben unter den Reitern */}
      {bereichEdit && (
        <div ref={editorRef} className='scroll-mt-16'>
        <section className={`${tafel} min-w-0`} aria-label='Bereich bearbeiten' data-testid='cockpit-bereich-editor'>
          <div className='flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3'>
            <h2 className='text-[15px] font-semibold text-slate-900'>{bereichEdit.nr === 2 ? 'Gebäude – Balkone, Dach und weitere Angaben' : bereichEdit.nr === 3 ? 'Gerüst – Typ und Aufbau' : bereichEdit.nr === 4 ? 'Sicherheit und Umgebung' : 'Material und Termine'}</h2>
            <div className='flex gap-2'>
              <button type='button' onClick={() => setBereichEdit(null)} className={`${knopf} h-9`}>Abbrechen</button>
              <button type='button' disabled={laeuft} onClick={() => void bereichSpeichern()} className='h-9 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-bereich-speichern'>Speichern</button>
            </div>
          </div>
          <div className='p-4'>
            {bereichEdit.nr === 2 && (
              <div className='columns-1 gap-3 xl:columns-2 [&>*]:mb-3 [&>*]:break-inside-avoid' data-testid='cockpit-gebaeude-formular'>
                <GebaeudeAngabenFormular form={bereichEdit.form} setForm={(f) => setBereichEdit({ ...bereichEdit, form: f })} gewerke={gewerkeVonStep1(mitAbgeleitetenSchritten(projekt?.data).step1)} mitBreite />
              </div>
            )}
            {bereichEdit.nr === 3 && (
              <GeruestFormular form={bereichEdit.form} setForm={(f) => setBereichEdit({ ...bereichEdit, form: f })} abschnitte={bereichEdit.abschnitte}
                abschnittTypAendern={(i, typ) => setBereichEdit({ ...bereichEdit, abschnitte: bereichEdit.abschnitte.map((a, k) => (k === i ? { ...a, geruesttyp: typ } : a)) })}
                geruestTypen={sichtbareGeruesttypen(angeboten, [bereichEdit.form.geruesttyp, ...bereichEdit.abschnitte.map((a) => a.geruesttyp || '')])} />
            )}
            {bereichEdit.nr === 4 && <SicherheitFormular form={bereichEdit.form} setForm={(f) => setBereichEdit({ ...bereichEdit, form: f })} />}
            {bereichEdit.nr === 5 && <MaterialFormular form={bereichEdit.form} setForm={(f) => setBereichEdit({ ...bereichEdit, form: f })} />}
            {bereichEdit.meldung && <p role='alert' className='mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800' data-testid='cockpit-bereich-meldung'>{bereichEdit.meldung}</p>}
          </div>
        </section>
        </div>
      )}

      {aktReiter === 'angebot' && (
        <>
      {/* Angebot aus dem Aufmaß: Wert, Stand, Vorschau, PDF und Versand im Projekt (Preise werden weiter in Schritt 6 bearbeitet) */}
      {projekt && c.art !== 'bruecke' && <AngebotBlock projektId={projektId} projekt={projekt as { name?: unknown; data?: Record<string, unknown> | null; customer_id?: string | null }} darfBuero={rolle === 'admin' || rolle === 'disponent'} onStatus={(status) => setProjekt((p) => (p ? { ...p, data: { ...(p.data ?? {}), angebotsStatus: status } } : p))} onData={(teil) => setProjekt((p) => (p ? { ...p, data: { ...(p.data ?? {}), ...teil } } : p))} onNeuLaden={() => { fetch(`/api/projects?id=${encodeURIComponent(projektId)}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j?.success && j.project) setProjekt(j.project) }).catch(() => { /* Stand bleibt */ }) }} />}
      {/* Angebote ohne Aufmaß (Pauschalen, Miete, Fremdleistungen) gehören zum Projekt und stehen deshalb hier oben */}
      <FreieAngeboteBlock projectId={projektId} />
      {(rolle === 'admin' || rolle === 'disponent') && <NachunternehmerAngebote projectId={projektId} customerId={(projekt as { customer_id?: string | null } | null)?.customer_id} />}
      {projekt && (rolle === 'admin' || rolle === 'disponent') && <ProjektKorrespondenz projectId={projektId} customerId={(projekt as { customer_id?: string | null }).customer_id} projekt={projekt as { name?: unknown; adresse?: unknown }} />}
          <div className='grid items-start gap-3 lg:grid-cols-2'>
          <section className={tafel} data-testid='cockpit-planung'>
            <h2 className={tafelKopf}>Planung und Angebot</h2>
            <div className='space-y-2 p-4'>
              <p className={zeileFeld}><span>Material</span><span className='font-semibold text-slate-900'>{c.schritte[5]?.fertig ? 'berechnet' : 'noch nicht berechnet'}</span></p>
              {geruestFlaeche > 0 && <p className={zeileFeld}><span>Gerüstfläche</span><span className='font-semibold text-slate-900'>{zahl(geruestFlaeche)} m²</span></p>}
              {c.schritte[5]?.fertig && angebotsStatusText && <p className={zeileFeld}><span>Angebot</span><span className='font-semibold text-slate-900' data-testid='cockpit-angebotsstatus'>{angebotsStatusText}</span></p>}
              <p className='text-[11px] text-slate-500'>Materialberechnung, Preise, PDF, Versand und Rechnung laufen weiter in Schritt 6.</p>
              <Link href={schrittLink(6)} className='block pt-1 text-xs font-semibold hover:underline' style={{ color: AKZENT }} data-testid='cockpit-planung-oeffnen'>Planung und Angebot öffnen</Link>
            </div>
          </section>
          </div>
        </>
      )}
      {aktReiter === 'abrechnung' && (
        <>
      {/* Abrechnung im Projekt: Abschlag (65 %, Miete 100 %), Schlussrechnung und die Rechnungen dieses Projekts, ohne Wechsel auf die Kundenseite */}
      {projekt && <ProjektAbrechnung projektId={projektId} projekt={projekt as { name?: unknown; data?: Record<string, unknown> | null; customer_id?: string | null }} darfBuero={rolle === 'admin' || rolle === 'disponent'} onRechnungAngelegt={() => setRechnungenStand((n) => n + 1)} />}
        </>
      )}
      {aktReiter === 'material' && (
        <>
      {/* Material für das Lager: berechnete Stückliste, Verladeliste (PDF/Excel) und Übergabe ans Lager mit Aufbautag, im Projekt */}
      {projekt && darfCad && <MaterialBlock projektId={projektId} projekt={projekt} darfLager={rolle === 'admin' || rolle === 'disponent'} onLager={(wert) => setProjekt((p) => (p ? { ...p, data: { ...(p.data || {}), ladelisteLager: wert } } : p))} />}
      {/* Ladeliste von Hand (ohne berechnete Stückliste): Grundlage der Verladeliste für das Lager */}
      {projekt && darfCad && <Ladeliste projektId={projektId} lagerGespeichert={(projekt.data as { ladelisteLager?: unknown } | null)?.ladelisteLager} darfLager={rolle === 'admin' || rolle === 'disponent'} onLager={(wert) => setProjekt((p) => (p ? { ...p, data: { ...(p.data || {}), ladelisteLager: wert } } : p))} gespeichert={(projekt.data as { ladeliste?: unknown } | null)?.ladeliste} aufmass={(projekt.data as { schnellaufmass?: unknown } | null)?.schnellaufmass} systemVorgabe={(projekt.data as { step3?: { system?: string } } | null)?.step3?.system} onGespeichert={(wert) => setProjekt((p) => (p ? { ...p, data: { ...(p.data || {}), ladeliste: wert } } : p))} />}
          <div className='grid items-start gap-3 lg:grid-cols-2'>
          {c.art !== 'bruecke' && (
            <section className={tafel} data-testid='cockpit-material'>
              <h2 className={tafelKopf}>Material und Termine</h2>
              <div className='space-y-2 p-4'>
                {MATERIAL_ZEILEN.some(([k]) => feldText(s5[k]) !== '') ? MATERIAL_ZEILEN.filter(([k]) => feldText(s5[k]) !== '').map(([k, name]) => (
                  <p key={k} className={zeileFeld}><span>{name}</span><span className='font-semibold text-slate-900'>{feldText(s5[k])}</span></p>
                )) : <p className='text-sm text-slate-600'>Noch keine Angabe.</p>}
                <button type='button' onClick={() => bereichOeffnen(5)} className='block pt-1 text-xs font-semibold hover:underline' style={{ color: AKZENT }} data-testid='cockpit-material-bearbeiten'>Material bearbeiten</button>
              </div>
            </section>
          )}

          <form className={tafel} onSubmit={(e) => { e.preventDefault(); void termineSpeichern() }} data-testid='cockpit-standzeit'>
            <h2 className={tafelKopf}>Standzeit und Miete</h2>
            <div className='space-y-3 p-4'>
              <div className='grid grid-cols-2 gap-3'>
                <label className='block text-xs font-medium text-slate-600'>Aufbau<input type='date' className={feld} value={terminEingabe.aufbau} onChange={(e) => setTermine({ ...terminEingabe, aufbau: e.target.value })} data-testid='cockpit-aufbau' /></label>
                <label className='block text-xs font-medium text-slate-600'>Abbau<input type='date' className={feld} value={terminEingabe.abbau} onChange={(e) => setTermine({ ...terminEingabe, abbau: e.target.value })} data-testid='cockpit-abbau' /></label>
              </div>
              <p className={zeileFeld}><span>Standzeit</span><span className='font-semibold text-slate-900' data-testid='cockpit-standzeit-wochen'>{wochen !== null ? `${wochen} ${wochen === 1 ? 'Woche' : 'Wochen'}` : 'Termine fehlen'}</span></p>
              {miete.bedingung ? (
                <div className='space-y-1.5 rounded-lg bg-slate-50 p-3 text-sm' data-testid='cockpit-miete'>
                  <p className='text-xs text-slate-600'>{miete.bedingung}</p>
                  {miete.mietwochen !== null && <p className={zeileFeld}><span>Berechnete Mietwochen</span><span className='font-semibold text-slate-900'>{miete.mietwochen}</span></p>}
                  {miete.preisProWoche !== null && <p className={zeileFeld}><span>Miete je Woche</span><span className='font-semibold text-slate-900'>{euro(miete.preisProWoche)}</span></p>}
                  {miete.betrag !== null && <p className={`${zeileFeld} border-t border-slate-200 pt-1.5`}><span>Miete gesamt (netto)</span><span className='text-base font-semibold text-slate-900' data-testid='cockpit-miete-betrag'>{euro(miete.betrag)}</span></p>}
                  {miete.offen && <p className='text-xs text-amber-800'>{miete.offen}</p>}
                </div>
              ) : <p className='rounded-lg bg-slate-50 p-3 text-xs text-slate-600' data-testid='cockpit-miete-offen'>{miete.offen}</p>}
              <Link href={schrittLink(6)} className='block text-xs font-semibold hover:underline' style={{ color: AKZENT }}>Mietregel und Preise im Angebot (Schritt 6) festlegen</Link>
              {terminMeldung && <p role='alert' className='rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800'>{terminMeldung}</p>}
              {termine !== null && <button type='submit' disabled={laeuft} className='h-10 w-full rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-40' style={{ background: AKZENT }} data-testid='cockpit-termine-speichern'>Termine speichern</button>}
            </div>
          </form>

          <section className={tafel} data-testid='cockpit-uebergabe'>
            <h2 className={tafelKopf}>Übergabe</h2>
            <div className='space-y-2 p-4'>
              <p className={zeileFeld}><span>Übergeben am</span><span className='font-semibold text-slate-900' data-testid='cockpit-uebergabe-datum'>{datumText(ueStand.uebergabeDatum) || 'noch nicht'}</span></p>
              <p className={zeileFeld}><span>Beginn der Vorhaltung</span><span className='font-semibold text-slate-900' data-testid='cockpit-vorhaltung-beginn'>{datumText(ueStand.beginn) || 'nicht vereinbart'}</span></p>
              {ueStand.abbauFreigabe && <p className={zeileFeld}><span>Freigabe zum Abbau</span><span className='font-semibold text-slate-900'>{datumText(ueStand.abbauFreigabe)}</span></p>}
              {ueStand.abbauDatum && <p className={zeileFeld}><span>Abgebaut am</span><span className='font-semibold text-slate-900'>{datumText(ueStand.abbauDatum)}</span></p>}
              {uebergabeNeu ? (
                <div className='space-y-2 rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm' data-testid='cockpit-uebergabe-wahl'>
                  <p className='font-semibold text-slate-900'>Protokoll vom {datumText(uebergabeNeu.datum)} liegt in der Baustellenmappe. Was soll übernommen werden?</p>
                  {([
                    ['datumEintragen', 'Übergabedatum in die Vorhaltung eintragen', true],
                    ['beginnSetzen', ueStand.beginnFrei ? 'Vorhaltung beginnt an diesem Tag' : 'Beginn der Vorhaltung ist schon vereinbart oder abgerechnet', ueStand.beginnFrei],
                    ['fassadenGruen', 'Alle Fassaden auf „Abgenommen“ setzen', c.art !== 'bruecke'],
                  ] as const).map(([key, text, moeglich]) => (
                    <label key={key} className={`flex items-start gap-2 ${moeglich ? 'text-slate-800' : 'text-slate-400'}`}>
                      <input type='checkbox' className='mt-0.5 h-4 w-4' disabled={!moeglich} checked={moeglich && uebergabeNeu.wahl[key]} onChange={(e) => setUebergabeNeu({ ...uebergabeNeu, wahl: { ...uebergabeNeu.wahl, [key]: e.target.checked } })} data-testid={`cockpit-uebergabe-${key}`} />{text}
                    </label>
                  ))}
                  <p className='text-[11px] text-slate-500'>Preis, kostenlose Vorhaltezeit und Abrechnung legst du weiter in der Vorhaltung beim Kunden fest. Abgerechnet wird nie von selbst.</p>
                  <div className='flex gap-2'>
                    <button type='button' disabled={laeuft} onClick={() => void uebergabeUebernehmen()} className='h-10 flex-1 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-uebergabe-uebernehmen'>Übernehmen</button>
                    <button type='button' disabled={laeuft} onClick={() => setUebergabeNeu(null)} className={knopf}>Nichts übernehmen</button>
                  </div>
                </div>
              ) : (
                <div className='pt-1 text-sm text-slate-900' data-testid='cockpit-uebergabe-protokoll'>
                  <Uebergabeprotokoll projectId={projektId} titel='Übergabeprotokoll mit Unterschrift' onAbgelegt={(u) => { setUebergabeMeldung(null); setUebergabeNeu({ datum: u.datum, wahl: { datumEintragen: true, beginnSetzen: uebergabeStand(projekt?.data).beginnFrei, fassadenGruen: c.art !== 'bruecke' } }) }} />
                </div>
              )}
              {uebergabeMeldung && <p role={uebergabeMeldung.ok ? 'status' : 'alert'} className={`rounded-lg border p-3 text-sm ${uebergabeMeldung.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`} data-testid='cockpit-uebergabe-meldung'>{uebergabeMeldung.text}</p>}
            </div>
          </section>
          </div>
        </>
      )}
      {aktReiter === 'geruest' && (
          <div className='grid items-start gap-3 lg:grid-cols-2'>
          {c.art !== 'bruecke' && (
            <section className={tafel} data-testid='cockpit-geruest'>
              <h2 className={tafelKopf}>Gerüst</h2>
              <div className='space-y-2 p-4'>
                <p className={zeileFeld}><span>Gerüstsystem</span><span className='text-right font-semibold text-slate-900'>{geruest.system}</span></p>
                <p className={zeileFeld}><span>Gerüsttyp</span><span className='text-right font-semibold text-slate-900'>{geruest.typ}</span></p>
                <p className={zeileFeld}><span>Feldlänge</span><span className='font-semibold text-slate-900'>{geruest.feld}</span></p>
                {(() => { const b = abschnitteBerechnet.find((x) => x.bezeichnung.trim().toLowerCase() === (aktiv?.name ?? '').trim().toLowerCase()); return b ? <p className={zeileFeld}><span>{aktivName}: Felder × Lagen</span><span className='font-semibold text-slate-900' data-testid='cockpit-lagen'>{b.fields} × {b.levels}</span></p> : null })()}
                <button type='button' onClick={geruestOeffnen} className='block pt-1 text-xs font-semibold hover:underline' style={{ color: AKZENT }} data-testid='cockpit-geruest-bearbeiten'>Gerüst bearbeiten</button>
              </div>
            </section>
          )}

          {c.art !== 'bruecke' && (
            <section className={tafel} data-testid='cockpit-sicherheit'>
              <h2 className={tafelKopf}>Sicherheit und Umgebung</h2>
              <div className='space-y-2 p-4'>
                {Object.keys(s4).length > 0 ? (<>
                  <p className={zeileFeld}><span>Ankerung</span><span className='text-right font-semibold text-slate-900'>{ANKERUNG[feldText(s4.ankerung)] || 'offen'}{feldText(s4.ankerAbstand) ? ` · ${feldText(s4.ankerAbstand).replace('.', ',')} m` : ''}</span></p>
                  <p className={zeileFeld}><span>Untergrund</span><span className='text-right font-semibold text-slate-900'>{UNTERGRUND[feldText(s4.untergrund)] || 'offen'}</span></p>
                  <p className={zeileFeld}><span>Windlast-Zone</span><span className='font-semibold text-slate-900'>{feldText(s4.windzone) ? `Zone ${feldText(s4.windzone)}` : 'offen'}</span></p>
                  {Array.isArray(s4.gefahren) && s4.gefahren.length > 0 && <p className={zeileFeld}><span>Besondere Gefahren</span><span className='text-right font-semibold text-slate-900'>{(s4.gefahren as unknown[]).map(String).join(', ')}</span></p>}
                </>) : <p className='text-sm text-slate-600'>Noch nicht erfasst.</p>}
                <button type='button' onClick={() => bereichOeffnen(4)} className='block pt-1 text-xs font-semibold hover:underline' style={{ color: AKZENT }} data-testid='cockpit-sicherheit-bearbeiten'>Sicherheit bearbeiten</button>
              </div>
            </section>
          )}
          </div>
      )}
      {aktReiter === 'aufmass' && (
        <>
      {/* Aufmaß als Positionsliste (schneller Weg ins Angebot); die Erfassung nach Fassaden steht darunter */}
      <div id='cockpit-aufmass' className='scroll-mt-4'>{projekt && <Schnellaufmass projektId={projektId} projektName={c.projekt} customerId={(projekt as { customer_id?: string | null }).customer_id} gespeichert={(projekt.data as { schnellaufmass?: unknown } | null)?.schnellaufmass} darfAngebot={rolle === 'admin' || rolle === 'disponent'} fassaden={c.art === 'bruecke' ? [] : c.fassaden.map((f) => ({ name: f.name, laengeM: f.laengeM, hoeheM: f.hoeheM }))} onGespeichert={(wert) => setProjekt((p) => (p ? { ...p, data: { ...(p.data || {}), schnellaufmass: wert } } : p))} />}</div>
      {/* Nachaufmaß nach dem Aufbau: zweiter Stand neben dem Angebots-Aufmaß, ersetzt es oder bleibt daneben */}
      {projekt && c.art !== 'bruecke' && <Nachaufmass projektId={projektId} gespeichert={(projekt.data as { nachaufmass?: unknown } | null)?.nachaufmass} step2={(step2 ?? {}) as Record<string, unknown>} darfEntscheiden={rolle === 'admin' || rolle === 'disponent'} onGespeichert={(teil) => setProjekt((p) => (p ? { ...p, data: { ...(p.data ?? {}), ...teil } } : p))} />}
      {/* Die sechs Schritte des Aufmaßes */}
      <h2 className='px-2 text-xs font-semibold uppercase tracking-wide text-slate-500'>Aufmaß nach Fassaden</h2>
      <Schrittleiste schritte={c.schritte} hervor={bereichEdit ? bereichEdit.nr : c.naechster?.nr ?? null} href={schrittLink} intern={(nr) => nr >= 2 && nr <= 5 && c.art !== 'bruecke'} onWahl={(nr) => { if (nr === 2) { setBereichEdit(null); if (offen === null) oeffne(0) } else bereichOeffnen(nr as 3 | 4 | 5) }} />
      {freiNeu > 0 && <a href='#cockpit-freimeldungen' className='block rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm font-semibold text-sky-900 hover:bg-sky-100' data-testid='cockpit-freimeldung-banner'>{freiNeu === 1 ? 'Eine Freimeldung vom Auftraggeber ist eingegangen' : `${freiNeu} Freimeldungen vom Auftraggeber sind eingegangen`} – ansehen</a>}
      {cadMeldung && <p role='alert' className='rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900' data-testid='cockpit-cad-meldung'>{cadMeldung}</p>}

      <div className='grid items-start gap-3 lg:grid-cols-[270px_minmax(0,1fr)_330px]'>
        {/* ── Links: Gebäudestruktur und Planerkennung ── */}
        <div className='space-y-3'>
          <section className={tafel} aria-label={teile}>
            <h2 className={tafelKopf}>Gebäudestruktur</h2>
            <ul className='p-2'>
              {gruppen.map((g) => (
                <Fragment key={g.name || '–'}>
                  {mitAmpel && baNamen.length > 0 && <li className='flex items-center gap-2 px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500' data-testid='cockpit-bauabschnitt'>{punkt(g.stand, true)}<span className='truncate'>{g.name || 'Ohne Bauabschnitt'}</span></li>}
                  {g.indizes.map((i) => { const f = c.fassaden[i]; return (
                <li key={i}>
                  <button type='button' onClick={() => (c.art === 'bruecke' ? undefined : oeffne(i))} aria-pressed={offen === i} data-testid='cockpit-fassade'
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${offen === i ? 'text-white' : 'text-slate-800 hover:bg-slate-50'}`} style={offen === i ? { background: AKZENT } : undefined}>
                    {mitAmpel && punkt(leseAbschnitt(step2, i).stand)}
                    {mitAmpel && (() => { const fi = freigabeInfo(step2, i, geruestAbschnitte); return fi ? <span title={`Nutzungsfreigabe: ${fi.label}`} className='inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white' style={{ background: freigabeFarbe[fi.ton] }} data-testid='cockpit-freigabe-punkt'><span className='sr-only'>Nutzungsfreigabe: {fi.label}</span></span> : null })()}
                    <span className='min-w-0 flex-1'>
                      <span className='block truncate font-medium'>{f.name}{i === 0 && c.art !== 'bruecke' ? ' · Vorderseite' : ''}</span>
                      <span className={`block text-[11px] ${offen === i ? 'text-white/85' : 'text-slate-500'}`}>{f.erfasst ? `${zahl(f.laengeM as number)} × ${zahl(f.hoeheM as number)} m · ${zahl(f.flaecheM2 as number)} m²` : f.fehlt}</span>
                    </span>
                    <span title={fassadeStatus(f)} className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${f.erfasst && !f.ausPlan ? 'bg-emerald-500 text-white' : offen === i ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-700'}`}>
                      {f.erfasst && !f.ausPlan ? <Check className='h-3 w-3' aria-hidden='true' /> : <CircleDashed className='h-3 w-3' aria-hidden='true' />}<span className='sr-only'>{fassadeStatus(f)}</span>
                    </span>
                  </button>
                </li>
                  ) })}
                </Fragment>
              ))}
            </ul>
            {mitAmpel && (
              <p className='flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-100 px-3 py-2 text-[11px] text-slate-500' data-testid='cockpit-ampel-legende'>
                <span className='w-full text-[10px] uppercase tracking-wide text-slate-400'>Abrechnung (Aufmaß)</span>
                {STAENDE.map((st) => <span key={st.id} className='inline-flex items-center gap-1'><span className='inline-block h-2 w-2 rounded-full' style={{ background: st.farbe }} aria-hidden='true' />{st.id === 'rot' ? 'Angebot' : st.id === 'gelb' ? 'In Aufbau' : 'Abgenommen'}</span>)}
                {geruestAbschnitte.length > 0 && <><span className='w-full text-[10px] uppercase tracking-wide text-slate-400'>Nutzungsfreigabe (Baustellenmappe)</span><span className='inline-flex items-center gap-1'><span className='inline-block h-2 w-2 rounded-full' style={{ background: freigabeFarbe.gruen }} aria-hidden='true' />Freigegeben</span><span className='inline-flex items-center gap-1'><span className='inline-block h-2 w-2 rounded-full' style={{ background: freigabeFarbe.orange }} aria-hidden='true' />Aufbau / Umbau</span><span className='inline-flex items-center gap-1'><span className='inline-block h-2 w-2 rounded-full' style={{ background: freigabeFarbe.rot }} aria-hidden='true' />Gesperrt / Abbau</span></>}
              </p>
            )}
            {c.art !== 'bruecke' ? (
              <div className='flex flex-wrap gap-1.5 border-t border-slate-100 p-3' data-testid='cockpit-fassade-neu'>
                {fehlendeSeiten.map((n) => <button key={n} type='button' disabled={laeuft} onClick={() => void anlegen(n)} className={`${knopf} h-9 px-2.5 text-[13px]`}><Plus className='h-3.5 w-3.5' aria-hidden='true' />{n}</button>)}
                <button type='button' disabled={laeuft} onClick={() => void anlegen('')} className={`${knopf} h-9 px-2.5 text-[13px]`}><Plus className='h-3.5 w-3.5' aria-hidden='true' />Weitere Fassade</button>
              </div>
            ) : <div className='border-t border-slate-100 p-3'><Link href={schrittLink(2)} className='text-sm font-semibold hover:underline' style={{ color: AKZENT }}>Maße in Schritt 2 bearbeiten</Link></div>}
          </section>

          {c.art !== 'bruecke' && (
            <section className={tafel} data-testid='cockpit-plan'>
              <h2 className={tafelKopf}>Planerkennung</h2>
              <div className='space-y-3 p-4'>
                <p className='text-xs text-slate-600'>DXF-Zeichnung lesen: Umriss, Wandhöhe, Dach, Fenster und Türen. Die Datei bleibt in diesem Browser. PDF-Pläne und Bilder wertest du hier aus.</p>
                <button type='button' onClick={() => { setBereichEdit(null); setPlanAuswertung(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className='block text-xs font-semibold hover:underline' style={{ color: AKZENT }} data-testid='cockpit-plan-auswerten'>PDF-Plan oder Bild auswerten</button>
                <Link href={schrittLink(2)} className='block text-xs text-slate-500 hover:underline' data-testid='cockpit-plan-seite'>3D-Scan (LiDAR) auf der Seite „Gebäude“</Link>
                <label className={`${knopf} w-full cursor-pointer border-dashed`}>
                  DXF-Datei wählen
                  <input type='file' accept='.dxf' className='hidden' onChange={(e) => { const f = e.target.files?.[0]; if (f) void planLesen(f); e.target.value = '' }} data-testid='cockpit-plan-datei' />
                </label>
                {planMeldung && <p role='status' className='rounded-lg bg-slate-100 p-3 text-xs text-slate-800' data-testid='cockpit-plan-meldung'>{planMeldung}</p>}
                {plan && (
                  <div className='space-y-3' data-testid='cockpit-plan-ergebnis'>
                    <p className='truncate text-sm font-semibold text-slate-900'>{plan.name}</p>
                    <ul className='divide-y divide-slate-100 rounded-lg border border-slate-200'>
                      {planPunkte(plan.ergebnis).map((pkt) => (
                        <li key={pkt.id} className='px-3 py-2 text-xs' data-testid='cockpit-plan-punkt'>
                          <span className='flex items-center justify-between gap-2'><span className='font-medium text-slate-900'>{pkt.name}</span><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${PLAN_FARBE[pkt.status]}`}>{PLAN_NAME[pkt.status]}</span></span>
                          <span className='mt-0.5 block text-slate-600'>{pkt.text}</span>
                        </li>
                      ))}
                    </ul>
                    {plan.ergebnis.ok && (
                      planFrage
                        ? <div className='space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900'><p>Die vorhandenen Fassaden mit ihren Maßen und Öffnungen werden ersetzt. Fortfahren?</p><div className='flex gap-2'><button type='button' disabled={laeuft} onClick={() => void planUebernehmen()} className='h-9 rounded-lg bg-amber-600 px-3 font-semibold text-white disabled:opacity-50' data-testid='cockpit-plan-ersetzen'>Ja, ersetzen</button><button type='button' onClick={() => setPlanFrage(false)} className='h-9 rounded-lg border border-amber-300 px-3'>Abbrechen</button></div></div>
                        : <button type='button' disabled={laeuft} onClick={() => void planUebernehmen()} className='h-10 w-full rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-plan-uebernehmen'>Erkannte Gebäudedaten übernehmen</button>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* ── Mitte: Ansicht der gewählten Fassade, darunter die Kalkulation ── */}
        <div className='min-w-0 space-y-3'>
        {planAuswertung && (
          <section className={`${tafel} min-w-0`} aria-label='Plan auswerten' data-testid='cockpit-plan-auswertung'>
            <div className='flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3'>
              <h2 className='text-[15px] font-semibold text-slate-900'>PDF-Plan oder Bild auswerten</h2>
              <button type='button' onClick={() => setPlanAuswertung(false)} className={`${knopf} h-9`}>Schließen</button>
            </div>
            <div className='space-y-4 p-4'>
              {ausSchritt1 && <p className='rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900' data-testid='cockpit-grundriss-aus-schritt1'>Die Auswertung deines Plans aus Schritt 1 liegt vor. Das meiste ist schon im Aufmaß. Prüfe unten, was noch offen ist, und übernimm es mit einem Klick.</p>}
              <p className='text-xs text-slate-600'>Grundriss oder Ansicht als PDF oder Bild hochladen. Aus Vektor-Plänen werden die Maße aus den Zeichenlinien gelesen, sonst schätzt die KI. Übernommen wird erst auf deinen Klick.</p>
              <GrundrissUpload sessionId={uploadSitzung} projectId={projektId} onDaten={grundrissMelden} onPlan={setPdfPlan} />
              {planSeiten && planSeiten.fassaden.length > 0 && (
                <div className='rounded-lg border border-slate-300 bg-slate-50 p-3' data-testid='cockpit-plan-seiten'>
                  <p className='text-sm font-semibold text-slate-900'>Fassadenseiten aus dem Plan ({planSeiten.titel})</p>
                  <p className='mt-0.5 text-xs text-slate-600'>Aus den Zeichenlinien gelesen: jede Außenkante als eigene Fassade, Umfang {planSeiten.umfangM.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m. Die Lage ist so benannt, wie sie auf dem Plan liegt.</p>
                  <table className='mt-2 w-full text-sm'>
                    <thead><tr className='text-left text-[11px] uppercase tracking-wide text-slate-500'><th className='py-1 font-medium'>Fassade</th><th className='py-1 text-right font-medium'>Länge</th></tr></thead>
                    <tbody className='divide-y divide-slate-200'>
                      {planSeiten.fassaden.map((f, i) => <tr key={i} data-testid='cockpit-plan-seite'><td className='py-1.5 pr-3 text-slate-700'>{f.name}</td><td className='py-1.5 text-right font-semibold tabular-nums text-slate-900'>{f.laengeM.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m</td></tr>)}
                    </tbody>
                  </table>
                  <ul className='mt-2 space-y-0.5 text-xs text-slate-600'>
                    <li>Ein Grundriss enthält keine Wandhöhen. Die Höhe trägst du nach der Übernahme je Fassade ein.</li>
                    {planSeiten.versprunge > 0 && <li>{planSeiten.versprunge} {planSeiten.versprunge === 1 ? 'kurzer Versprung' : 'kurze Versprünge'} unter 1 m {planSeiten.versprunge === 1 ? 'ist' : 'sind'} keine eigene Fassade geworden.</li>}
                    {planSeiten.offeneSeite && <li className='text-amber-800'>Eine Seite ist im Plan offen (Anbau an ein anderes Gebäude). Dort ist keine Fassade angelegt, bitte prüfen.</li>}
                  </ul>
                  <label className='mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-700'>Wandhöhe für alle Fassaden (m)<input className='h-10 w-24 rounded-lg border border-slate-300 bg-white px-2 text-right text-sm text-slate-900' inputMode='decimal' value={planHoehe} onChange={(e) => setPlanHoehe(e.target.value)} placeholder='z. B. 9,50' data-testid='cockpit-plan-hoehe' /><span className='text-xs text-slate-500'>leer lassen, wenn die Höhen verschieden sind</span></label>
                  <div className='mt-3'><button type='button' disabled={laeuft} onClick={() => void planSeitenUebernehmen()} className='h-10 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-plan-seiten-uebernehmen'>Als Fassaden ins Aufmaß übernehmen</button></div>
                </div>
              )}
              {grundrissDaten && (() => {
                const zeilen = grundrissVorschau(step2, grundrissDaten)
                return zeilen.length === 0 ? <p className='rounded-lg bg-slate-50 p-3 text-xs text-slate-600' data-testid='cockpit-grundriss-leer'>Aus der Auswertung ließ sich nichts für das Aufmaß ableiten.</p> : (
                  <div className='rounded-lg border border-slate-300 bg-slate-50 p-3' data-testid='cockpit-grundriss-vorschau'>
                    <p className='text-sm font-semibold text-slate-900'>Erkannt – was soll ins Aufmaß?</p>
                    <table className='mt-2 w-full text-sm'>
                      <thead><tr className='text-left text-[11px] uppercase tracking-wide text-slate-500'><th className='py-1 font-medium'>Angabe</th><th className='py-1 font-medium'>Im Aufmaß</th><th className='py-1 font-medium'>Erkannt</th></tr></thead>
                      <tbody className='divide-y divide-slate-200'>
                        {zeilen.map((z) => <tr key={z.feld} data-testid='cockpit-grundriss-zeile'><td className='py-1.5 pr-3 text-slate-700'>{z.name}</td><td className='py-1.5 pr-3 tabular-nums text-slate-500'>{z.alt || '–'}</td><td className={`py-1.5 font-semibold tabular-nums ${z.geschaetzt ? 'text-amber-800' : 'text-slate-900'}`}>{z.neu}</td></tr>)}
                      </tbody>
                    </table>
                    {zeilen.some((z) => z.geschaetzt) && <p className='mt-2 text-xs text-amber-800'>Die Höhe ist nur geschätzt. Bitte vor Ort oder am Plan nachmessen.</p>}
                    <div className='mt-3 flex flex-wrap gap-2'>
                      <button type='button' disabled={laeuft} onClick={() => void grundrissUebernehmen(false)} className='h-10 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-grundriss-ergaenzen'>Nur leere Felder füllen</button>
                      <button type='button' disabled={laeuft} onClick={() => void grundrissUebernehmen(true)} className={knopf} data-testid='cockpit-grundriss-ersetzen'>Vorhandene Werte ersetzen</button>
                    </div>
                  </div>
                )
              })()}
              {grundrissMeldung && <p role={grundrissMeldung.ok ? 'status' : 'alert'} className={`rounded-lg border p-3 text-sm ${grundrissMeldung.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`} data-testid='cockpit-grundriss-meldung'>{grundrissMeldung.text}</p>}
            </div>
          </section>
        )}
        {!planAuswertung && grundrissMeldung?.ok && <p role='status' className='rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800' data-testid='cockpit-grundriss-erfolg'>{grundrissMeldung.text}</p>}
        {!bereichEdit && (
        <section className={`${tafel} min-w-0`} aria-label='Fassadenansicht'>
          <div className='flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3'>
            <h2 className='text-[15px] font-semibold text-slate-900'>{c.art === 'bruecke' ? 'Brücke' : `${aktivName} – Aufmaß`}</h2>
            {aktiv?.erfasst && c.art !== 'bruecke' && (
              <div className='flex flex-wrap gap-1.5'>
                <button type='button' disabled={laeuft} onClick={() => neu('fenster')} className={`${knopf} h-9`} data-testid='cockpit-fenster-neu'><Plus className='h-3.5 w-3.5' aria-hidden='true' />Fenster</button>
                <button type='button' disabled={laeuft} onClick={() => neu('tuer')} className={`${knopf} h-9`} data-testid='cockpit-tuer-neu'><Plus className='h-3.5 w-3.5' aria-hidden='true' />Tür</button>
                <button type='button' disabled={laeuft} aria-pressed={pinModus} onClick={() => { setPinModus(!pinModus); setPinId(null); setOeffnungId(null) }} className={`${knopf} h-9 ${pinModus ? 'border-[#e8590c] bg-orange-50 text-[#e8590c]' : ''}`} data-testid='cockpit-pin-neu'><MapPin className='h-3.5 w-3.5' aria-hidden='true' />{pinModus ? 'In die Zeichnung tippen' : 'Foto-Pin'}</button>
              </div>
            )}
          </div>
          <div className='p-4'>
            {c.art === 'bruecke' ? (
              <p className='rounded-xl bg-slate-50 p-6 text-sm text-slate-600'>Brücken werden in Schritt 2 mit Spannweiten und Breiten erfasst. Hier siehst du links die Felder und unten die Summe.</p>
            ) : aktiv?.erfasst && offen !== null ? (
              <div className='space-y-3' data-testid='cockpit-ansicht'>
                <div className='rounded-xl bg-slate-50 p-2'>
                  <FassadenAnsicht laengeM={aktiv.laengeM as number} hoeheM={aktiv.hoeheM as number} oeffnungen={oeffnungen} gewaehlt={oeffnungId}
                    pins={pins.map((p) => ({ id: p.id, xM: p.xM, yM: p.yM, foto: !!p.fotoPfad }))} gewaehlterPin={pinId} onPin={(id) => pinWaehlen(pins.find((p) => p.id === id) ?? null)}
                    pinSetzen={pinModus} onPinSetzen={(xM, yM) => { setPinModus(false); void pinSichern({ id: crypto.randomUUID(), xM, yM, notiz: '' }) }}
                    onWaehlen={(id) => { if (id) setPinId(null); waehleOeffnung(id) }} onVerschieben={(id, abstandM) => { const o = oeffnungen.find((x) => x.id === id); if (o) void sichereOeffnung({ ...o, abstandM }) }}
                    onLaenge={() => { feldLaenge.current?.focus(); feldLaenge.current?.select() }} onHoehe={() => { feldHoehe.current?.focus(); feldHoehe.current?.select() }} />
                </div>
                <p className='text-xs text-slate-500'>Öffnung antippen zum Ändern, ziehen zum Verschieben. Maß in Rot antippen, um Länge oder Höhe zu ändern.</p>
                {pinAktiv && (
                  <div className='space-y-3 rounded-xl bg-slate-50 p-3' data-testid='cockpit-pin'>
                    <p className='text-sm font-semibold text-slate-900'>Pin {pinNr} <span className='font-normal text-slate-600'>· {zahl(pinAktiv.xM)} m von links, {zahl(pinAktiv.yM)} m über Gelände</span></p>
                    <div className='flex flex-wrap items-start gap-3'>
                      {pinAktiv.fotoPfad && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <a href={fotoUrl(pinAktiv.fotoPfad)} target='_blank' rel='noreferrer'><img src={fotoUrl(pinAktiv.fotoPfad)} alt={`Foto zu Pin ${pinNr}`} className='h-24 w-32 rounded-lg border border-slate-300 object-cover' data-testid='cockpit-pin-foto' /></a>
                      )}
                      <div className='min-w-[220px] flex-1 space-y-2'>
                        <label className='block text-xs font-medium text-slate-600'>Notiz<input className={feld} maxLength={PIN_NOTIZ_MAX} placeholder='z. B. Glasvordach, Leitung, weicher Untergrund' value={pinNotiz} onChange={(e) => setPinNotiz(e.target.value)} data-testid='cockpit-pin-notiz' /></label>
                        <label className={`${knopf} h-10 cursor-pointer ${pinFotoLaeuft || laeuft ? 'pointer-events-none opacity-50' : ''}`}>
                          <Camera className='h-4 w-4' aria-hidden='true' />{pinFotoLaeuft ? 'Foto wird hochgeladen …' : pinAktiv.fotoPfad ? 'Foto ersetzen' : 'Foto aufnehmen oder wählen'}
                          <input type='file' accept='image/*' capture='environment' className='sr-only' disabled={pinFotoLaeuft || laeuft} onChange={(e) => { const d = e.target.files?.[0]; e.target.value = ''; void pinFoto(pinAktiv, d) }} data-testid='cockpit-pin-datei' />
                        </label>
                      </div>
                    </div>
                    <div className='flex gap-2'>
                      <button type='button' disabled={laeuft || pinFotoLaeuft} onClick={() => void pinSichern({ ...pinAktiv, notiz: pinNotiz })} className='h-11 rounded-lg px-5 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-pin-speichern'>Speichern</button>
                      <button type='button' disabled={laeuft || pinFotoLaeuft} onClick={() => void pinEntfernen(pinAktiv.id)} className='h-11 rounded-lg border border-red-200 px-3 text-sm font-medium text-red-700' data-testid='cockpit-pin-entfernen'>Pin entfernen</button>
                    </div>
                    <p className='text-[11px] text-slate-500'>Das Foto liegt bei den Fotos der Baustelle. Beim Entfernen des Pins bleibt es dort erhalten.</p>
                  </div>
                )}
                {pins.length > 0 && !pinAktiv && (
                  <ul className='flex flex-wrap gap-1.5' aria-label='Foto-Pins' data-testid='cockpit-pin-liste'>
                    {pins.map((p, i) => <li key={p.id}><button type='button' onClick={() => pinWaehlen(p)} className={`${knopf} h-8 px-2.5 text-xs`}><span className='flex h-4 w-4 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white'>{i + 1}</span>{p.notiz || 'ohne Notiz'}{p.fotoPfad && <Camera className='h-3 w-3 text-emerald-700' aria-label='mit Foto' />}</button></li>)}
                  </ul>
                )}
                {oeffnungId && oeffnungen.some((x) => x.id === oeffnungId) && (
                  <div className='grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 xl:grid-cols-4' data-testid='cockpit-oeffnung'>
                    {([['breite', 'Breite (m)'], ['hoehe', 'Höhe (m)'], ['abstand', 'Abstand von links (m)'], ['bruestung', 'Brüstung (m)']] as const).map(([k, name]) => (
                      <label key={k} className='text-xs font-medium text-slate-600'>{name}<input className={feld} inputMode='decimal' value={oe[k]} onChange={(e) => setOe({ ...oe, [k]: e.target.value })} data-testid={`cockpit-oeffnung-${k}`} /></label>
                    ))}
                    <div className='col-span-2 flex items-end gap-2 xl:col-span-4'>
                      <button type='button' disabled={laeuft} onClick={uebernehmeOeffnung} className='h-11 rounded-lg px-5 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-oeffnung-uebernehmen'>Übernehmen</button>
                      <button type='button' disabled={laeuft} onClick={() => void loescheOeffnung()} className='h-11 rounded-lg border border-red-200 px-3 text-sm font-medium text-red-700' data-testid='cockpit-oeffnung-entfernen'>Entfernen</button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className='flex min-h-[320px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center'>
                <Home className='h-8 w-8 text-slate-400' aria-hidden='true' />
                <p className='text-sm font-medium text-slate-800'>{aktiv ? `${aktivName}: Länge und Höhe fehlen noch` : 'Links eine Fassade wählen'}</p>
                <p className='max-w-sm text-xs text-slate-500'>Rechts Länge und Höhe eintragen und speichern – dann erscheint hier die maßstäbliche Ansicht mit Fenstern, Türen und Maßketten.</p>
              </div>
            )}
            {/* Leiste aller Fassaden */}
            {c.art !== 'bruecke' && c.fassaden.length > 1 && (
              <div className='mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4' aria-label='Alle Fassaden'>
                {c.fassaden.map((f, i) => (
                  <button key={i} type='button' onClick={() => oeffne(i)} className={`rounded-xl border p-2 text-left ${offen === i ? '' : 'border-slate-200 hover:border-slate-300'}`} style={offen === i ? { borderColor: AKZENT, boxShadow: `0 0 0 1px ${AKZENT}` } : undefined}>
                    <svg viewBox='0 0 100 48' className='h-12 w-full' aria-hidden='true'>
                      <rect x='0' y='0' width='100' height='48' rx='4' fill='#f1f5f9' />
                      {f.erfasst && (() => { const k = Math.min(84 / (f.laengeM as number), 34 / (f.hoeheM as number)); const w = (f.laengeM as number) * k, h = (f.hoeheM as number) * k; return <rect x={50 - w / 2} y={42 - h} width={w} height={h} fill='#ffffff' stroke='#475569' strokeWidth='1.2' /> })()}
                      <line x1='4' y1='42' x2='96' y2='42' stroke='#94a3b8' strokeWidth='1' />
                    </svg>
                    <span className='mt-1 flex items-center justify-between gap-1 text-xs'><span className='truncate font-medium text-slate-800'>{f.name}</span><span className={`h-2 w-2 shrink-0 rounded-full ${f.erfasst && !f.ausPlan ? 'bg-emerald-500' : 'bg-amber-400'}`} aria-hidden='true' /></span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
        )}

        {c.art !== 'bruecke' && (
          <section className={tafel} data-testid='cockpit-blatt'>
            <div className='flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3'>
              <h2 className='text-[15px] font-semibold text-slate-900'>Aufmaßblatt</h2>
              <Link href={schrittLink(6)} className='text-xs font-semibold hover:underline' style={{ color: AKZENT }} data-testid='cockpit-blatt-pdf'>Als PDF mit Unterschrift (Schritt 6)</Link>
            </div>
            <div className='p-4'>
              {blatt.zeilen.length > 0 ? (
                <>
                  <div className='overflow-x-auto'>
                    <table className='w-full min-w-[520px] text-sm'>
                      <thead>
                        <tr className='border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500'>
                          <th className='w-10 py-1.5 font-medium'>Pos.</th><th className='py-1.5 font-medium'>Fassade</th><th className='py-1.5 font-medium'>Rechnung</th><th className='py-1.5 text-right font-medium'>Fläche</th>
                        </tr>
                      </thead>
                      <tbody className='divide-y divide-slate-100'>
                        {blatt.zeilen.map((z) => (
                          <tr key={z.pos} className='align-top' data-testid='cockpit-blatt-zeile'>
                            <td className='py-2 tabular-nums text-slate-500'>{z.pos}</td>
                            <td className='py-2 pr-3'>
                              <button type='button' onClick={() => oeffne(z.fassade)} className='text-left font-medium text-slate-900 hover:underline'>{z.bezeichnung}</button>
                              {z.bauabschnitt && <span className='block text-[11px] text-slate-500'>{z.bauabschnitt}</span>}
                            </td>
                            <td className='py-2 pr-3 tabular-nums text-slate-700'>
                              <span className='block whitespace-nowrap' data-testid='cockpit-blatt-formel'>{z.formel}</span>
                              {z.abzug && <span className='block text-slate-600'>{z.abzug}</span>}
                              {z.hinweis && <span className='block text-[11px] text-amber-800'>{z.hinweis}</span>}
                            </td>
                            <td className='whitespace-nowrap py-2 text-right font-semibold tabular-nums text-slate-900'>{zahl(z.flaecheM2)} m²</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        {blatt.jeBauabschnitt.map((g) => (
                          <tr key={g.name} className='border-t border-slate-200 text-slate-600' data-testid='cockpit-blatt-ba'>
                            <td colSpan={3} className='py-1.5'>Summe {g.name}</td>
                            <td className='whitespace-nowrap py-1.5 text-right tabular-nums'>{zahl(g.flaecheM2)} m²</td>
                          </tr>
                        ))}
                        <tr className='border-t border-slate-300'>
                          <td colSpan={3} className='py-2 font-semibold text-slate-900'>Gesamtfläche</td>
                          <td className='whitespace-nowrap py-2 text-right text-base font-semibold tabular-nums text-slate-900' data-testid='cockpit-blatt-gesamt'>{zahl(blatt.gesamtM2)} m²</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <p className='mt-2 text-[11px] text-slate-500'>Fläche = Länge × Höhe der eingetragenen Maße. Welche Maße abgerechnet werden, regelt der Vertrag.</p>
                </>
              ) : <p className='rounded-lg bg-slate-50 p-3 text-xs text-slate-600' data-testid='cockpit-blatt-leer'>Noch keine Fassade mit Länge und Höhe.</p>}
            </div>
          </section>
        )}
        {darfPreise && (
          <section className={tafel} data-testid='cockpit-kalkulation'>
            <div className='flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3'>
              <h2 className='text-[15px] font-semibold text-slate-900'>Kalkulation</h2>
              <div className='flex flex-wrap items-center gap-3'>
                <Link href={schrittLink(6)} className='text-xs font-semibold hover:underline' style={{ color: AKZENT }} data-testid='cockpit-kalk-oeffnen'>Preise und Angebot anpassen</Link>
                {c.art !== 'bruecke' && <button type='button' disabled={rechnet || laeuft} onClick={() => void neuBerechnen()} className='h-9 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-neu-berechnen'>{rechnet ? 'Rechnet …' : kalk.vorhanden ? 'Neu berechnen' : 'Jetzt berechnen'}</button>}
              </div>
            </div>
            <div className='p-4'>
              {rechenFrage && (
                <div className='mb-3 space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900' data-testid='cockpit-rechen-frage'>
                  <p className='font-semibold'>Das Angebot ist schon {angebotsStatusText || 'versendet'}. Neu berechnen ändert Material und Angebotswert.</p>
                  <div className='flex gap-2'>
                    <button type='button' onClick={() => void neuBerechnen(true)} className='h-9 rounded-lg bg-amber-700 px-3 text-sm font-semibold text-white' data-testid='cockpit-rechen-trotzdem'>Trotzdem neu berechnen</button>
                    <button type='button' onClick={() => setRechenFrage(false)} className={`${knopf} h-9`}>Abbrechen</button>
                  </div>
                </div>
              )}
              {veraltet === true && !rechenFrage && !rechnet && (
                <div className='mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900' data-testid='cockpit-kalk-veraltet'>
                  <p><span className='font-semibold'>Maße oder Angaben geändert.</span> Die Kalkulation zeigt noch den alten Stand.</p>
                  <button type='button' disabled={laeuft} onClick={() => void neuBerechnen()} className='h-9 rounded-lg bg-amber-700 px-3 text-sm font-semibold text-white disabled:opacity-50' data-testid='cockpit-kalk-veraltet-knopf'>Neu berechnen</button>
                </div>
              )}
              {rechenMeldung && <p role={rechenMeldung.ok ? 'status' : 'alert'} className={`mb-3 rounded-lg border p-3 text-sm ${rechenMeldung.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`} data-testid='cockpit-rechen-meldung'>{rechenMeldung.text}</p>}
              {kalk.vorhanden ? (
                <>
                  <div className='overflow-x-auto'>
                    <table className='w-full min-w-[520px] text-sm'>
                      <thead>
                        <tr className='border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500'>
                          <th className='w-10 py-1.5 font-medium'>Pos.</th><th className='py-1.5 font-medium'>Leistung</th><th className='py-1.5 text-right font-medium'>Menge</th><th className='py-1.5 text-right font-medium'>Einzelpreis</th><th className='py-1.5 text-right font-medium'>Gesamt</th>
                        </tr>
                      </thead>
                      <tbody className='divide-y divide-slate-100'>
                        {kalk.zeilen.map((z, i) => (
                          <tr key={i} data-testid='cockpit-kalk-zeile'>
                            <td className='py-2 tabular-nums text-slate-500'>{i + 1}</td>
                            <td className='py-2 pr-3 font-medium text-slate-900'>{z.bezeichnung}</td>
                            <td className='whitespace-nowrap py-2 text-right tabular-nums text-slate-700'>{zahl(z.menge)} {z.einheit}</td>
                            <td className='whitespace-nowrap py-2 text-right tabular-nums text-slate-700'>{euro(z.einzelpreis)}</td>
                            <td className='whitespace-nowrap py-2 text-right font-semibold tabular-nums text-slate-900'>{euro(z.gesamt)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className='border-t border-slate-300'>
                          <td colSpan={4} className='py-2 font-semibold text-slate-900'>Zwischensumme Angebot (netto)</td>
                          <td className='whitespace-nowrap py-2 text-right text-base font-semibold tabular-nums text-slate-900' data-testid='cockpit-kalk-netto'>{euro(kalk.netto)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <p className='mt-2 text-[11px] text-slate-500'>{veraltet === false ? 'Die Kalkulation passt zu den aktuellen Maßen und Angaben.' : veraltet === null ? 'Stand der letzten Berechnung. Ob seither Maße geändert wurden, zeigt das Cockpit ab der nächsten Berechnung an.' : 'Stand der letzten Berechnung.'}</p>
                </>
              ) : <p className='rounded-lg bg-slate-50 p-3 text-xs text-slate-600' data-testid='cockpit-kalk-offen'>Noch keine Preise. Sie entstehen mit der Berechnung.</p>}
            </div>
          </section>
        )}
        </div>

        {/* ── Rechts: Daten der Fassade, Dach, Standzeit und Miete ── */}
        <div className='space-y-3'>
          {c.art !== 'bruecke' && offen !== null && aktiv && (
            <form className={tafel} onSubmit={(e) => { e.preventDefault(); uebernehmen() }} data-testid='cockpit-fassade-bearbeiten'>
              <h2 className={tafelKopf}>Fassadendaten – {aktivName}</h2>
              <div className='space-y-3 p-4'>
                {offen > 0 && <label className='block text-xs font-medium text-slate-600'>Bezeichnung<input className={feld} value={eingabe.bezeichnung} onChange={(e) => setEingabe({ ...eingabe, bezeichnung: e.target.value })} placeholder='z. B. Rückseite, Anbau, Giebel Ost' data-testid='cockpit-eingabe-bezeichnung' /></label>}
                <div className='grid grid-cols-2 gap-3'>
                  <label className='block text-xs font-medium text-slate-600'>Fassadenlänge (m)<input className={feld} inputMode='decimal' value={eingabe.laenge} onChange={(e) => setEingabe({ ...eingabe, laenge: e.target.value })} placeholder='z. B. 18,40' ref={feldLaenge} data-testid='cockpit-eingabe-laenge' /></label>
                  <label className='block text-xs font-medium text-slate-600'>Wandhöhe (m)<input className={feld} inputMode='decimal' value={eingabe.hoehe} onChange={(e) => setEingabe({ ...eingabe, hoehe: e.target.value })} placeholder='z. B. 6,50' ref={feldHoehe} data-testid='cockpit-eingabe-hoehe' /></label>
                </div>
                <p className={zeileFeld}><span>Fläche</span><span className='font-semibold text-slate-900'>{aktiv.erfasst ? `${zahl(aktiv.flaecheM2 as number)} m²` : 'offen'}</span></p>
                <p className={zeileFeld}><span>Fenster und Türen</span><span className='font-semibold text-slate-900'>{oeffnungen.length}</span></p>
                <p className={zeileFeld}><span>Stand</span><span className={`font-semibold ${aktiv.erfasst && !aktiv.ausPlan ? 'text-emerald-700' : 'text-amber-700'}`}>{fassadeStatus(aktiv)}</span></p>
                <fieldset className='border-t border-slate-100 pt-3' data-testid='cockpit-besonderheiten'>
                  <legend className='text-xs font-semibold text-slate-900'>Besonderheiten</legend>
                  <div className='mt-2 flex flex-wrap gap-1.5'>
                    {BESONDERHEITEN.map((b) => { const an = extra.besonderheiten.includes(b.id); return (
                      <button key={b.id} type='button' aria-pressed={an} onClick={() => setExtra({ ...extra, besonderheiten: an ? extra.besonderheiten.filter((x) => x !== b.id) : [...extra.besonderheiten, b.id] })} data-testid={`cockpit-besonderheit-${b.id}`}
                        className={`rounded-full border px-3 py-1.5 text-xs font-medium ${an ? 'text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`} style={an ? { background: AKZENT, borderColor: AKZENT } : undefined}>{b.name}</button>
                    ) })}
                  </div>
                  <p className={`${zeileFeld} mt-3`}><span>Balkone</span><span className='font-semibold text-slate-900'>{extraGespeichert?.balkone ?? 0}</span></p>
                  <button type='button' onClick={() => bereichOeffnen(2)} className='mt-1 block text-xs font-semibold hover:underline' style={{ color: AKZENT }} data-testid='cockpit-balkone-bearbeiten'>Balkone bearbeiten</button>
                  <label className='mt-3 block text-xs font-medium text-slate-600'>Notiz<textarea className='mt-1 block min-h-[72px] w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-slate-500 focus:outline-none' maxLength={1000} value={extra.notiz} onChange={(e) => setExtra({ ...extra, notiz: e.target.value })} placeholder='z. B. Balkon rechts, Ausladung 1,20 m' data-testid='cockpit-notiz' /></label>
                  <p className='mt-1 text-[11px] text-slate-500'>Hinweise für Planung und Kalkulation. Sie ändern keine Menge und stehen nicht im Angebot.</p>
                </fieldset>
                <fieldset className='border-t border-slate-100 pt-3' data-testid='cockpit-freigabe'>
                  <legend className='text-xs font-semibold text-slate-900'>Nutzungsfreigabe</legend>
                  {(() => { const aktuell = offen !== null ? leseFreigabe(step2, offen) : ''; const fi = offen !== null ? freigabeInfo(step2, offen, geruestAbschnitte) : null; const name = c.fassaden[offen ?? 0]?.name || ''; const vorschlag = aktuell || vorschlagZuordnung(name, geruestAbschnitte); return (
                    <>
                      <label className='mt-2 block text-xs font-medium text-slate-600'>Gerüstabschnitt (Baustellenmappe)
                        <select className={feld} value={aktuell} onChange={(e) => void freigabeSpeichern(e.target.value)} disabled={laeuft || geruestAbschnitte.length === 0} data-testid='cockpit-freigabe-waehlen'>
                          <option value=''>— nicht verknüpft —</option>
                          {geruestAbschnitte.map((a) => <option key={a.id} value={a.id}>{a.bezeichnung}</option>)}
                        </select>
                      </label>
                      {fi ? (
                        <p className='mt-2 flex items-center gap-2 text-xs text-slate-700' data-testid='cockpit-freigabe-stand'><span className='inline-block h-2.5 w-2.5 rounded-full' style={{ background: freigabeFarbe[fi.ton] }} aria-hidden='true' />Stand laut Baustellenmappe: <span className='font-semibold'>{fi.label}</span></p>
                      ) : !aktuell && vorschlag ? (
                        <p className='mt-2 text-[11px] text-slate-500'>Vorschlag: der gleichnamige Abschnitt „{geruestAbschnitte.find((a) => a.id === vorschlag)?.bezeichnung}". <button type='button' className='font-semibold hover:underline' style={{ color: AKZENT }} onClick={() => void freigabeSpeichern(vorschlag)} data-testid='cockpit-freigabe-vorschlag'>übernehmen</button></p>
                      ) : geruestAbschnitte.length === 0 ? (
                        <p className='mt-2 text-[11px] text-slate-500'>Gerüstabschnitte gibt es noch keine. <Link href={`/kunden/${(projekt?.data as { customer_id?: string } | null)?.customer_id ?? ''}?baustelle=${projektId}&tab=mappe`} className='font-semibold hover:underline' style={{ color: AKZENT }}>In der Baustellenmappe anlegen</Link></p>
                      ) : <p className='mt-2 text-[11px] text-slate-500'>Verknüpfung noch nicht gesetzt. Status, Freigabe und befähigte Person pflegst du in der Baustellenmappe.</p>}
                    </>
                  ) })()}
                </fieldset>
                <fieldset className='border-t border-slate-100 pt-3'>
                  <legend className='text-xs font-semibold text-slate-900'>Bauabschnitt und Stand</legend>
                  <label className='mt-2 block text-xs font-medium text-slate-600'>Bauabschnitt
                    <input className={feld} list='cockpit-ba-liste' maxLength={40} placeholder='z. B. BA 1' value={ba.bauabschnitt} onChange={(e) => setBa({ ...ba, bauabschnitt: e.target.value })} data-testid='cockpit-ba-name' />
                    <datalist id='cockpit-ba-liste'>{baNamen.map((n) => <option key={n} value={n} />)}</datalist>
                  </label>
                  <div className='mt-2 space-y-1.5' role='radiogroup' aria-label='Stand'>
                    {STAENDE.map((st) => (
                      <button key={st.id} type='button' role='radio' aria-checked={ba.stand === st.id} onClick={() => setBa({ ...ba, stand: st.id })} data-testid={`cockpit-stand-${st.id}`}
                        className={`flex h-10 w-full items-center gap-2 rounded-lg border px-3 text-left text-sm ${ba.stand === st.id ? 'border-slate-900 bg-slate-50 font-semibold text-slate-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
                        <span className='inline-block h-3 w-3 shrink-0 rounded-full' style={{ background: st.farbe }} aria-hidden='true' />{st.name}
                      </button>
                    ))}
                  </div>
                </fieldset>
                {meldung && <p role='alert' className='rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800'>{meldung}</p>}
                <button type='submit' disabled={laeuft} className='h-11 w-full rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-eingabe-speichern'>{laeuft ? 'Speichert …' : aktiv.ausPlan ? 'Geprüft – speichern' : 'Speichern'}</button>
                {offen > 0 && (
                  <div className='border-t border-slate-100 pt-3 text-sm'>
                    {entfernenFrage
                      ? <span className='flex flex-wrap items-center gap-2 text-red-800'>Diese Fassade mit ihren Maßen und Balkonen entfernen?<button type='button' disabled={laeuft} onClick={entfernen} className='h-9 rounded-lg bg-red-600 px-3 font-semibold text-white disabled:opacity-50' data-testid='cockpit-eingabe-entfernen-ja'>Ja, entfernen</button><button type='button' onClick={() => setEntfernenFrage(false)} className='h-9 rounded-lg border border-slate-300 px-3'>Abbrechen</button></span>
                      : <button type='button' onClick={() => setEntfernenFrage(true)} className='text-red-700 hover:underline' data-testid='cockpit-eingabe-entfernen'>Fassade entfernen</button>}
                  </div>
                )}
              </div>
            </form>
          )}
          {meldung && offen === null && <p role='alert' className='rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800'>{meldung}</p>}

          {c.art !== 'bruecke' && (
            <form className={tafel} onSubmit={(e) => { e.preventDefault(); void dachSpeichern() }} data-testid='cockpit-dach'>
              <h2 className={tafelKopf}>Dach</h2>
              <div className='space-y-3 p-4'>
                <div className='grid grid-cols-2 gap-3'>
                  <label className='block text-xs font-medium text-slate-600'>Dachform
                    <select className={feld} value={dachEingabe.dachform} onChange={(e) => setDach({ ...dachEingabe, dachform: e.target.value })} data-testid='cockpit-dachform'>
                      <option value=''>nicht angegeben</option>
                      {DACHFORMEN.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </label>
                  <label className='block text-xs font-medium text-slate-600'>Firsthöhe (m)<input className={feld} inputMode='decimal' value={dachEingabe.firsthoehe} onChange={(e) => setDach({ ...dachEingabe, firsthoehe: e.target.value })} placeholder='z. B. 9,40' data-testid='cockpit-firsthoehe' /></label>
                </div>
                <p className='text-[11px] text-slate-500'>Für die 3D-Ansicht. Die Gerüstfläche rechnet sich aus der Wandhöhe.</p>
                <button type='button' onClick={() => bereichOeffnen(2)} className='block text-xs font-semibold hover:underline' style={{ color: AKZENT }} data-testid='cockpit-gebaeude-bearbeiten'>Balkone, Fassadenmaterial, Klassen und Hindernisse bearbeiten</button>
                {dachMeldung && <p role='alert' className='rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800'>{dachMeldung}</p>}
                {dach !== null && <button type='submit' disabled={laeuft} className='h-10 w-full rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-40' style={{ background: AKZENT }} data-testid='cockpit-dach-speichern'>Dach speichern</button>}
              </div>
            </form>
          )}

          {darfFreimeldungSehen && (
            <section className={tafel} id='cockpit-freimeldungen' data-testid='cockpit-freimeldungen'>
              <h2 className={tafelKopf}>Freimeldungen vom Auftraggeber</h2>
              <div className='space-y-2 p-4'>
                {ueStand.abbauAbmeldung && <p className={zeileFeld}><span>Abmeldung in der Vorhaltung</span><span className='font-semibold text-slate-900' data-testid='cockpit-abmeldung'>{datumText(ueStand.abbauAbmeldung)}</span></p>}
                {freimeldungen.length === 0 && <p className='rounded-lg bg-slate-50 p-3 text-xs text-slate-600' data-testid='cockpit-freimeldung-leer'>Noch keine Freimeldung. Der Auftraggeber kann das Gerüst über den QR-Code der Baustellenmappe freimelden.</p>}
                <ul className='space-y-2'>
                  {freimeldungen.map((f) => (
                    <li key={f.id} className={`rounded-lg border p-3 text-sm ${f.status === 'neu' ? 'border-sky-300 bg-sky-50' : 'border-slate-200 bg-white'}`} data-testid='cockpit-freimeldung'>
                      <p className='flex items-baseline justify-between gap-2'><span className='font-semibold text-slate-900'>Frei ab {datumText(f.frei_ab)}</span><span className={`text-xs font-semibold ${f.status === 'neu' ? 'text-sky-800' : f.status === 'bestaetigt' ? 'text-emerald-700' : 'text-slate-500'}`} data-testid='cockpit-freimeldung-status'>{FREIMELDUNG_STATUS[f.status]}</span></p>
                      <p className='text-slate-700'>{f.bereich ? `Bereich: ${f.bereich}` : 'Gesamtes Gerüst'} · gemeldet von {f.name} am {datumText(f.created_at.slice(0, 10))}</p>
                      {f.bemerkung && <p className='mt-1 text-xs text-slate-600'>{f.bemerkung}</p>}
                      {f.status === 'neu' && darfFreimeldungBearbeiten && (
                        <div className='mt-2 flex gap-2'>
                          <button type='button' disabled={laeuft} onClick={() => void freimeldungBearbeiten(f, 'bestaetigt')} className='h-9 flex-1 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-freimeldung-bestaetigen'>Bestätigen</button>
                          <button type='button' disabled={laeuft} onClick={() => void freimeldungBearbeiten(f, 'abgelehnt')} className={`${knopf} h-9`} data-testid='cockpit-freimeldung-ablehnen'>Ablehnen</button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {freiMeldung && <p role={freiMeldung.ok ? 'status' : 'alert'} className={`rounded-lg border p-3 text-sm ${freiMeldung.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`} data-testid='cockpit-freimeldung-meldung'>{freiMeldung.text}</p>}
                {freimeldungen.some((f) => f.status === 'bestaetigt') && <Link href='/disposition?bereich=aufgaben' className='block text-xs font-semibold hover:underline' style={{ color: AKZENT }} data-testid='cockpit-freimeldung-dispo'>Abbau in der Disposition planen</Link>}
                <p className='text-[11px] text-slate-500'>Bestätigen trägt die Abmeldung in die Vorhaltung ein, setzt die Meldung am Gerüst und legt in der Disposition die Aufgabe „Abbau planen“ an. Der Abbau-Einsatz selbst wird dort geplant.</p>
              </div>
            </section>
          )}
        </div>
      </div>
        </>
      )}

      {/* Fußleiste: Projektübersicht und nächster Schritt */}
      <footer className='z-10 rounded-2xl lg:sticky lg:bottom-2 border border-slate-200 bg-white/95 shadow-[0_4px_16px_rgba(15,23,42,0.10)] backdrop-blur' aria-label='Projektübersicht'>
        <div className='flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5'>
          <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
            <div className='hidden sm:block'><p className='text-sm font-semibold text-slate-900'>Projektübersicht</p><p className='text-[11px] text-slate-500' data-testid='cockpit-fortschritt'>{c.fertig} von {c.schritte.length} Schritten</p></div>
            {kennzahl(teile, `${c.erfasst} / ${c.fassaden.length}`, undefined, 'cockpit-erfasst')}
            {kennzahl(c.art === 'bruecke' ? 'Fläche der Felder' : 'Fassadenfläche', c.flaecheM2 !== null ? `${zahl(c.flaecheM2)} m²` : 'offen', undefined, 'cockpit-flaeche')}
            {kennzahl('Gerüstfläche', geruestFlaeche > 0 ? `${zahl(geruestFlaeche)} m²` : 'offen', geruestFlaeche > 0 ? 'berechnet' : 'nach Schritt 6')}
            {c.art !== 'bruecke' && kennzahl('Besonderheiten', String(besonderheitenZahl), undefined, 'cockpit-besonderheiten-zahl')}
            {c.art !== 'bruecke' && pinsGesamt > 0 && kennzahl('Foto-Pins', String(pinsGesamt), undefined, 'cockpit-pins-zahl')}
            {kennzahl('Standzeit', wochen !== null ? `${wochen} Wo.` : 'offen')}
            {miete.betrag !== null && kennzahl('Miete (netto)', euro(miete.betrag))}
            {darfPreise && kalk.vorhanden && kennzahl('Angebot (netto)', euro(kalk.netto), veraltet === true ? 'veraltet' : undefined, 'cockpit-kalk-fuss')}
          </div>
          {c.naechster && c.naechster.nr >= 3 && c.naechster.nr <= 5 && c.art !== 'bruecke' ? (
            <button type='button' disabled={laeuft} onClick={() => {
                // Ist der Bereich schon offen, speichert der Knopf die Eingabe (vorher öffnete er ihn neu und verwarf die Auswahl)
                if (bereichEdit && bereichEdit.nr === c.naechster!.nr) { weiterNachSpeichern.current = true; void bereichSpeichern().then((ok) => { if (!ok) weiterNachSpeichern.current = false }); return }
                bereichOeffnen(c.naechster!.nr as 3 | 4 | 5)
              }} className='inline-flex h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50' style={{ background: AKZENT }} data-testid='cockpit-naechster' title={c.naechster.stand}>
              {bereichEdit && bereichEdit.nr === c.naechster.nr ? 'Speichern & weiter' : `Weiter: ${c.naechster.nr}. ${c.naechster.name}`} <ArrowRight className='h-4 w-4' aria-hidden='true' />
            </button>
          ) : c.naechster && c.naechster.nr === 2 && c.art !== 'bruecke' ? (
            <button type='button' onClick={() => { setBereichEdit(null); const i = c.fassaden.findIndex((f) => !f.erfasst); oeffne(i >= 0 ? i : 0); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className='inline-flex h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold text-white' style={{ background: AKZENT }} data-testid='cockpit-naechster' title={c.naechster.stand}>
              Weiter: 2. Gebäude <ArrowRight className='h-4 w-4' aria-hidden='true' />
            </button>
          ) : c.naechster ? (
            <Link href={schrittLink(c.naechster.nr)} className='inline-flex h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold text-white' style={{ background: AKZENT }} data-testid='cockpit-naechster' title={c.naechster.stand}>
              Weiter: {c.naechster.nr}. {c.naechster.name} <ArrowRight className='h-4 w-4' aria-hidden='true' />
            </Link>
          ) : <span className='inline-flex h-11 items-center gap-2 rounded-lg bg-emerald-50 px-4 text-sm font-semibold text-emerald-800' data-testid='cockpit-fertig'><Check className='h-4 w-4' aria-hidden='true' />Alle sechs Schritte erledigt</span>}
        </div>
      </footer>
    </main>
  )
}
