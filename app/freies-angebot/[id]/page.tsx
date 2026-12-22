'use client'

import { use, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import FreiesAngebotAbrechnung from '@/components/FreiesAngebotAbrechnung'
import MailDateienWahl, { dateienFuerVersand } from '@/components/MailDateienWahl'
import { useRouter } from 'next/navigation'
import { normalisiereKatalog, type LeistungKatalogEintrag } from '@/lib/leistungskatalog'
import { entwurfLohntSich, entwurfSchluessel, entwurfText, leseEntwurf, type EntwurfStand } from '@/lib/freies-angebot-entwurf'
import AbsenderWahl from '@/components/AbsenderWahl'
import { absenderFeld } from '@/lib/mail-absender-wahl'
import { stelleLayoutSicher } from '@/lib/dokument-layout-client'
import { dataUriMitAgb, dokumentBlob, speichereDokument } from '@/lib/dokument-layout-pdf'
import { erzeugeFreiesAngebotPdf } from '@/lib/freies-angebot-pdf'
import { bedingungenDerFirma, waehleBedingung, bedingungKurz } from '@/lib/zahlungsbedingungen'
import { abArt, setzeEin, vorlageFuer, waehleArt } from '@/lib/belegvorlage-maker'
import { generateAbPdf } from '@/lib/ab-pdf'
import { briefanrede, ersetzeStandardAnrede } from '@/lib/briefanrede'
import {
  EVENTUAL_TEXT, MAIL_PRUEFUNG, leseGrundstandzeit, setzeGrundstandzeit, zeitEinheit, dauerEinheit, zeitraumAus, tageZwischen, zeitFaktor, STANDARD_EINLEITUNG, STANDARD_SCHLUSS, STATUS, STATUS_TEXT, UST_SAETZE, bereinigePositionen, eur, leseZahl, mailEntwurf, abMailEntwurf, abPdfName, pdfName, rechneEingabe, zahlungSatz as satzAus, abPositionen,
  type AngebotStatus, type FreiePosition,
  baustellenAnsprechpartner, empfaengerVorschlag,
} from '@/lib/freies-angebot'
import { leseAngebotsstand, nettoVergleich } from '@/lib/freies-angebot-fassung'
import FassungsVergleich from '@/components/freies-angebot/FassungsVergleich'
import { fasseZuPauschale, summeAuswahl, zusammenfassbareIndizes } from '@/lib/freies-angebot-pauschale'
import SchreibenEinlesenDialog from '@/components/freies-angebot/SchreibenEinlesenDialog'
import LvEinlesenDialog from '@/components/freies-angebot/LvEinlesenDialog'
import AngebotEinlesenDialog from '@/components/freies-angebot/AngebotEinlesenDialog'
import { ZEILE_KFM, ZEILE_PL, einzelNamen, ohneSammelzeilen, leseZeile, setzeZeile as setzeBuerozeile, type Buerokraft } from '@/lib/sachbearbeiter'
import NachunternehmerBeauftragen from '@/components/NachunternehmerBeauftragen'
import EinplanungFelder, { leereEinplanung, type EinplanungWert } from '@/components/auftrag/EinplanungFelder'
import FormatTextarea, { type Baustein } from '@/components/freies-angebot/FormatTextarea'

// ============================================================
// SCAFFOLD OS – Freies Angebot bearbeiten: Kunde (vorhanden oder neu), Baustelle zuordnen, Positionen frei schreiben,
// Umsatzsteuersatz wählen, als PDF ansehen und per E-Mail versenden. „neu“ als Kennung legt ein neues Angebot an.
// ============================================================

interface Kunde { id: string; name: string; contact_person?: string | null; email?: string | null; street?: string | null; zip?: string | null; city?: string | null; land?: string | null; kundentyp?: string | null; anrede?: string | null; kundennummer?: string | null; zahlungsbedingung_id?: string | null }
interface Projekt { id: string; name: string; adresse?: string | null; ap_name?: string | null; ap_email?: string | null; ap_tel?: string | null }
interface Zeile { text: string; menge: string; einheit: string; ep: string; eventual: boolean; titel?: boolean; /** Textzeile ohne Menge und Preis */ hinweis?: boolean; /** Mietdauer bei Zeit-Einheiten (bei Stk/Tag, Stk/Wo, Stk/Monat in deren Einheit, sonst in Wochen) */ zeitraum?: string; zeitraumVon?: string; zeitraumBis?: string }
interface Gespeichert { id: string; nummer: string; status: AngebotStatus; versendet_am: string | null; versendet_an: string | null; annahme_token?: string | null; angenommen_am?: string | null; angenommen_von?: string | null; antwort_notiz?: string | null; ab_nummer?: string | null; bestellnummer?: string | null; ab_erstellt_am?: string | null; rechnungen?: { id: string; nummer: string }[]; anlage_name?: string | null; annahme_art?: string | null; annahme_durch?: string | null; annahme_datum?: string | null; annahme_notiz?: string | null; annahme_beleg_name?: string | null; positionen_angebot?: FreiePosition[] | null }
/** übernimmt aus der Antwort der API, was die Seite vom gespeicherten Angebot braucht */
/** Wandelt eine gespeicherte Position in eine Zeile des Editors. */
const zeileAusPosition = (p: FreiePosition): Zeile => (p.hinweis ? leererHinweis(p.text) : p.titel ? { text: p.text, menge: '', einheit: '', ep: '', eventual: false, titel: true } : { text: p.text, menge: zahlText(p.menge), einheit: p.einheit, ep: zahlText(p.ep), ...(p.zeitraum ? { zeitraum: String(p.zeitraum) } : {}), ...(p.zeitraumVon ? { zeitraumVon: p.zeitraumVon } : {}), ...(p.zeitraumBis ? { zeitraumBis: p.zeitraumBis } : {}), eventual: p.eventual })
const alsGespeichert = (a: Record<string, unknown>): Gespeichert => ({ id: String(a.id), nummer: String(a.nummer), status: a.status as AngebotStatus, versendet_am: (a.versendet_am as string) ?? null, versendet_an: (a.versendet_an as string) ?? null, annahme_token: (a.annahme_token as string) ?? null, angenommen_am: (a.angenommen_am as string) ?? null, angenommen_von: (a.angenommen_von as string) ?? null, antwort_notiz: (a.antwort_notiz as string) ?? null, ab_nummer: (a.ab_nummer as string) ?? null, bestellnummer: (a.bestellnummer as string) ?? null, ab_erstellt_am: (a.ab_erstellt_am as string) ?? null, rechnungen: Array.isArray(a.rechnungen) ? (a.rechnungen as { id: string; nummer: string }[]) : [], anlage_name: (a.anlage_name as string) ?? null, annahme_art: (a.annahme_art as string) ?? null, annahme_durch: (a.annahme_durch as string) ?? null, annahme_datum: (a.annahme_datum as string) ?? null, annahme_notiz: (a.annahme_notiz as string) ?? null, annahme_beleg_name: (a.annahme_beleg_name as string) ?? null , positionen_angebot: leseAngebotsstand(a.positionen_angebot) })

const feld = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm'
const knopf = 'rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50'
const heuteIso = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
/** Eingabe wie „-100,50“ oder „1.200“ in Euro; leer oder ungültig = kein Wert */
const zahl = (t: string): number | null => { const n = Number(t.trim().replace(/\./g, '').replace(',', '.')); return t.trim() && Number.isFinite(n) && n !== 0 ? Math.round(n * 100) / 100 : null }
const zahlText = (n: number, stellen = 2) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: 3 })
const leereZeile = (): Zeile => ({ text: '', menge: '1,00', einheit: 'Stk', ep: '', eventual: false })
const leererHinweis = (text = ''): Zeile => ({ text, menge: '', einheit: '', ep: '', eventual: false, hinweis: true })
const leererTitel = (): Zeile => ({ text: '', menge: '', einheit: '', ep: '', eventual: false, titel: true })
const anschrift = (k: Kunde | null): string[] => (k ? [k.contact_person || '', k.street || '', [k.zip, k.city].filter(Boolean).join(' '), k.land && k.land !== 'Deutschland' ? k.land : ''].filter(Boolean) : [])

export default function FreiesAngebotSeite({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const neu = id === 'neu'
  const [bereit, setBereit] = useState(false)
  const [ladeFehler, setLadeFehler] = useState('')
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [arbeit, setArbeit] = useState('')
  const [lvOffen, setLvOffen] = useState(false)
  const [angebotLesenOffen, setAngebotLesenOffen] = useState(false)
  const [schreibenOffen, setSchreibenOffen] = useState(false)
  const [bausteine, setBausteine] = useState<Baustein[]>([])
  // Leistungskatalog der Firma: eine Auswahl füllt eine neue Position mit Bezeichnung, Einheit und Preis (ohne die Tabelle bleibt die Liste leer)
  const [katalog, setKatalog] = useState<LeistungKatalogEintrag[]>([])
  useEffect(() => {
    let aktuell = true
    fetch('/api/leistungskatalog', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktuell && j?.success) setKatalog(normalisiereKatalog(j.eintraege).filter((k) => k.is_active !== false)) }).catch(() => {})
    return () => { aktuell = false }
  }, [])
  const ausKatalog = (id: string) => {
    const k = katalog.find((x) => x.id === id)
    if (!k) return
    const text = [k.bezeichnung, k.beschreibung].filter((t) => t && t.trim()).join('\n')
    const ze = zeitEinheit(k.einheit)
    setZeilen((l) => [...l, { text, menge: '1', einheit: k.einheit || 'Stk', ep: k.preis === null ? '' : String(k.preis).replace('.', ','), eventual: false, ...(ze ? { zeitraum: '' } : {}) }])
    setGeaendert(true)
  }
  // Anlage aus den Dokumenten der Baustelle wählen: null = Liste nicht geladen/zu
  const [baustellenDocs, setBaustellenDocs] = useState<{ liste: { id: string; name: string; bezeichnung: string }[]; ohneBaustelle: boolean } | null>(null)
  // Büro-Logins für die Auswahl Sachbearbeiter / Projektleiter
  const [buero, setBuero] = useState<{ personen: Buerokraft[]; ich: string }>({ personen: [], ich: '' })
  // Namen, die die Belegvorlage gemeinsam in einer Zeile nennt: bleiben einzeln wählbar, auch nach der Wahl einer Person
  const [vorlagenNamen, setVorlagenNamen] = useState<string[]>([])
  const [firma, setFirma] = useState<Record<string, unknown> | null>(null)
  const [kunden, setKunden] = useState<Kunde[]>([])
  const [projektStand, setProjektStand] = useState<{ kundeId: string; liste: Projekt[] }>({ kundeId: '', liste: [] })
  const [gespeichert, setGespeichert] = useState<Gespeichert | null>(null)
  const [geaendert, setGeaendert] = useState(false)

  const [kopf, setKopf] = useState({ nummer: '', datum: heuteIso(), gueltigBis: '', kundeId: '', projektId: '', objekt: '', sachbearbeiter: '', einleitung: '', schlusstext: '', zahlungsbedingung: '', ust: '19' })
  // Mengen nur ca.-Angaben (Angebot ohne Aufmaß); die Spalte wird nur gesendet, wenn sie gebraucht wird oder schon da ist
  const [mengenCa, setMengenCa] = useState(false)
  const hatMengenCaSpalte = useRef(false)
  const [mietbedingungen, setMietbedingungen] = useState(false)
  const hatMietbedingungenSpalte = useRef(false)
  const [zeilen, setZeilen] = useState<Zeile[]>([leereZeile()])
  // „Zu einer Pauschale zusammenfassen“: Auswahl der Positionen und Pauschalpreis
  const [pauschale, setPauschale] = useState<{ wahl: number[]; preis: string } | null>(null)
  const [kundenSuche, setKundenSuche] = useState('')
  const [neuerKunde, setNeuerKunde] = useState<null | { name: string; kundentyp: string; contact_person: string; street: string; zip: string; city: string; email: string }>(null)
  const [mail, setMail] = useState<null | { to: string; betreff: string; nachricht: string }>(null)
  // Ansprechpartner des Kunden (Kundenstamm + weitere Kontakte): im Versand wählbar, setzt Empfänger und Anrede der Mail
  const [kontakte, setKontakte] = useState<{ id: string; anrede: string; name: string; email: string; rolle: string; primaer: boolean }[]>([])
  const [kontaktWahl, setKontaktWahl] = useState('')
  useEffect(() => {
    const kid = kopf.kundeId
    let aktuell = true
    // ohne Kunden: Liste leeren (asynchron, damit der Effekt selbst keinen Zustand setzt)
    const lauf = kid ? fetch(`/api/kunden-kontakte?customer_id=${kid}`, { cache: 'no-store' }).then((r) => r.json()) : Promise.resolve({ success: true, contacts: [] })
    lauf.then((j) => {
      if (!aktuell || !j?.success) return
      setKontakte(((j.contacts || []) as { id: string; anrede?: string | null; name: string; email?: string | null; rolle?: string | null; is_primary?: boolean | null }[]).filter((k) => k.name).map((k) => ({ id: k.id, anrede: k.anrede || '', name: k.name, email: k.email || '', rolle: k.rolle || '', primaer: !!k.is_primary })))
    }).catch(() => {})
    return () => { aktuell = false }
  }, [kopf.kundeId])
  /** Alle wählbaren Ansprechpartner: zuerst der aus dem Kundenstamm, dann die weiteren Kontakte */
  const ansprechpartnerListe = useMemo(() => {
    const k = kunden.find((x) => x.id === kopf.kundeId)
    const stamm = k?.contact_person?.trim() ? [{ id: 'stamm', anrede: k.anrede || '', name: k.contact_person.trim(), email: k.email || '' }] : []
    const bau = baustellenAnsprechpartner((kopf.kundeId && projektStand.kundeId === kopf.kundeId ? projektStand.liste : []).find((x) => x.id === kopf.projektId))
    const vorn = bau ? [bau] : []
    return [...vorn, ...stamm.filter((x) => x.name !== bau?.name), ...kontakte.filter((x) => !stamm.some((s) => s.name === x.name) && x.name !== bau?.name)]
  }, [kunden, kopf.kundeId, kopf.projektId, kontakte, projektStand])
  const waehleAnsprechpartner = (id: string) => {
    setKontaktWahl(id)
    const a = ansprechpartnerListe.find((x) => x.id === id)
    const k = kunden.find((x) => x.id === kopf.kundeId)
    if (!a || !mail || !k || !gespeichert) return
    const anrede = briefanrede({ anrede: a.anrede || k.anrede, ansprechpartner: a.name, name: k.name, kundentyp: k.kundentyp })
    const neu = mailEntwurf({ nummer: gespeichert.nummer, objekt: kopf.objekt, ansprechpartner: a.name, briefanrede: anrede, firmenname: String(firma?.company_name || '') })
    setMail({ to: a.email || k.email || '', betreff: mail.betreff, nachricht: neu.nachricht })
  }
  // Auftragsbestätigung: Dialog nach „angenommen“ (Bestellnummer, Mail an den Kunden)
  const [abKontaktWahl, setAbKontaktWahl] = useState('')
  const waehleAbAnsprechpartner = (id: string) => {
    setAbKontaktWahl(id)
    const a = ansprechpartnerListe.find((x) => x.id === id)
    const k = kunden.find((x) => x.id === kopf.kundeId)
    if (!a || !abDialog || !k || !gespeichert?.ab_nummer) return
    const anrede = briefanrede({ anrede: a.anrede || k.anrede, ansprechpartner: a.name, name: k.name, kundentyp: k.kundentyp })
    const neu = abMailEntwurf({ abNummer: gespeichert.ab_nummer, objekt: kopf.objekt, ansprechpartner: a.name, briefanrede: anrede, firmenname: String(firma?.company_name || '') })
    setAbDialog({ ...abDialog, to: a.email || k.email || '', nachricht: neu.nachricht })
  }
  const [abDateien, setAbDateien] = useState<File[]>([])
  const [abDialog, setAbDialog] = useState<null | { to: string; betreff: string; nachricht: string }>(null)
  // Position, bei der „Andere Anzahl“ gewählt wurde, solange noch keine Zahl im Text steht
  const [andereGrund, setAndereGrund] = useState<number | null>(null)
  const [vorschau, setVorschau] = useState<string | null>(null)
  const [vorschauArt, setVorschauArt] = useState<'angebot' | 'ab'>('angebot')
  const [bestellnummer, setBestellnummer] = useState('')
  const [aufAbVor, setAufAbVor] = useState('')
  const [aufAbNach, setAufAbNach] = useState('')
  // Adresse der Vorschau wieder freigeben
  useEffect(() => () => { if (vorschau) URL.revokeObjectURL(vorschau) }, [vorschau])
  // „Zurück“ im Browser schließt die Vorschau, statt die Seite zu verlassen
  useEffect(() => {
    if (!vorschau) return
    window.history.pushState({ faVorschau: true }, '')
    const zurueck = () => setVorschau(null)
    window.addEventListener('popstate', zurueck)
    return () => window.removeEventListener('popstate', zurueck)
  }, [vorschau])
  const schliesseVorschau = () => { if (window.history.state?.faVorschau) window.history.back(); else setVorschau(null) }
  // Ungespeicherte Änderungen: vor dem Verlassen oder Neuladen der Seite warnen – auch beim Klick auf einen Menüpunkt
  // (Links innerhalb der App lösen kein beforeunload aus, darum werden Klicks auf Links abgefangen)
  useEffect(() => {
    if (!geaendert) return
    const warne = (e: BeforeUnloadEvent) => { e.preventDefault() }
    const linkKlick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || a.target === '_blank' || a.href.startsWith('blob:') || a.hasAttribute('download')) return
      const ziel = new URL(a.href, window.location.href)
      if (ziel.origin !== window.location.origin || ziel.pathname === window.location.pathname) return
      if (!window.confirm('Das Angebot ist noch nicht gespeichert. Seite trotzdem verlassen? Der Entwurf bleibt auf diesem Gerät erhalten.')) { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('beforeunload', warne)
    document.addEventListener('click', linkKlick, true)
    return () => { window.removeEventListener('beforeunload', warne); document.removeEventListener('click', linkKlick, true) }
  }, [geaendert])
  // Entwurf im Browser: jede Änderung wird gesichert (kurz verzögert), beim Speichern gelöscht
  const [entwurf, setEntwurf] = useState<EntwurfStand<typeof kopf, Zeile> | null>(null)
  useEffect(() => {
    if (!bereit || !geaendert) return
    const t = setTimeout(() => { try { localStorage.setItem(entwurfSchluessel(id), JSON.stringify({ kopf, zeilen, ust: kopf.ust, zeit: new Date().toISOString() })) } catch { /* Speicher voll oder gesperrt: dann eben kein Entwurf */ } }, 400)
    return () => clearTimeout(t)
  }, [bereit, geaendert, kopf, zeilen, id])
  const loescheEntwurf = () => { try { localStorage.removeItem(entwurfSchluessel(id)) } catch { /* egal */ } setEntwurf(null) }
  const stelleEntwurfHer = () => { if (!entwurf) return; setKopf(entwurf.kopf); setZeilen(entwurf.zeilen); setGeaendert(true); setEntwurf(null); setMeldung({ ok: true, text: 'Entwurf wiederhergestellt – bitte prüfen und speichern.' }) }

  const setze = (teil: Partial<typeof kopf>) => { setKopf((k) => ({ ...k, ...teil })); setGeaendert(true) }
  const setzeZeile = (i: number, teil: Partial<Zeile>) => { setZeilen((l) => l.map((z, j) => (j === i ? { ...z, ...teil } : z))); setGeaendert(true) }
  const kunde = kunden.find((k) => k.id === kopf.kundeId) || null
  const projekte = kopf.kundeId && projektStand.kundeId === kopf.kundeId ? projektStand.liste : []
  const bedingungen = useMemo(() => bedingungenDerFirma(firma), [firma])
  // Ist eine Baustelle zugeordnet, das Feld „Objekt“ aber leer (z. B. Angebot aus der Baustelle heraus begonnen), steht die Adresse der Baustelle automatisch drin
  useEffect(() => {
    if (kopf.objekt.trim() || !kopf.projektId) return
    const p = (kopf.kundeId && projektStand.kundeId === kopf.kundeId ? projektStand.liste : []).find((x) => x.id === kopf.projektId)
    const adresse = (p?.adresse || '').trim()
    if (!adresse || adresse.startsWith('(')) return
    void Promise.resolve().then(() => setKopf((k) => (k.objekt.trim() || k.projektId !== kopf.projektId ? k : { ...k, objekt: adresse })))
    setGeaendert(true)
  }, [kopf.objekt, kopf.projektId, kopf.kundeId, projektStand])

  /** Texte aus der Belegvorlage für Angebote (gewerblich/privat), sonst Standardtexte. */
  function vorlagenTexte(k: Kunde | null, f: Record<string, unknown> | null, nummer: string, objekt: string) {
    const art = waehleArt(k?.kundentyp === 'privat' ? 'angebot_privat' : 'angebot_gewerblich', f)
    const v = vorlageFuer(art, f)
    const ein = (t: string) => setzeEin(t, { kunde: k?.name || '', anrede: briefanrede({ anrede: k?.anrede, ansprechpartner: k?.contact_person, name: k?.name, kundentyp: k?.kundentyp }), angebot_nummer: nummer, kundennummer: k?.kundennummer || '', datum: heuteIso().split('-').reverse().join('.'), objekt, projekt: objekt, firmenname: String(f?.company_name || '') }).trim()
    const schluss = [...v.hinweise.map((h) => [h.titel, h.text].filter(Boolean).join('\n')), v.schluss, v.hervorgehoben, v.fusshinweis].map((t) => ein(t || '')).filter(Boolean).join('\n\n')
    return { einleitung: ein(v.einleitung) || ersetzeStandardAnrede(STANDARD_EINLEITUNG, briefanrede({ anrede: k?.anrede, ansprechpartner: k?.contact_person, name: k?.name, kundentyp: k?.kundentyp })), schlusstext: schluss || STANDARD_SCHLUSS, sachbearbeiter: ohneSammelzeilen(ein(v.sachbearbeiter)) }
  }
  const zahlungFuer = (k: Kunde | null, liste = bedingungen) => { const b = waehleBedingung(liste, k?.zahlungsbedingung_id); return b ? satzAus(b) : 'Zahlbar innerhalb von 14 Tagen ohne Abzug.' }

  // Textbausteine für die Auswahl über Einleitung und Schlusstext (ohne die Tabelle bleibt die Liste leer)
  useEffect(() => {
    let aktuell = true
    fetch('/api/textbausteine', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktuell && j?.success) setBausteine(j.bausteine) }).catch(() => {})
    return () => { aktuell = false }
  }, [])

  useEffect(() => {
    let aktuell = true
    fetch('/api/freie-angebote/sachbearbeiter', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktuell && j?.success) setBuero({ personen: j.personen, ich: j.ich }) }).catch(() => {})
    return () => { aktuell = false }
  }, [])

  useEffect(() => {
    let aktuell = true
    void (async () => {
      try {
        const [cj, kj, aj] = await Promise.all([
          fetch('/api/company', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
          fetch('/api/kunden', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
          neu ? Promise.resolve(null) : fetch(`/api/freie-angebote?id=${id}`, { cache: 'no-store' }).then((r) => r.json()),
        ])
        if (!aktuell) return
        const f = (cj?.company ?? null) as Record<string, unknown> | null
        setFirma(f)
        setKunden(((kj?.kunden || []) as Kunde[]).filter((k) => k.name))
        // Aus „Anfragen & Angebote“ → „Angebot aus LV“: das Fenster zum Einlesen gleich öffnen
        if (new URLSearchParams(window.location.search).get('lv') === '1') setLvOffen(true)
        if (neu) {
          const t = vorlagenTexte(null, f, '', '')
          const liste = bedingungenDerFirma(f)
          // Aus dem Projekt gekommen (?projekt=…&kunde=…): Kunde und Baustelle sind vorbelegt, das Angebot bleibt beim Projekt
          const url = new URLSearchParams(window.location.search)
          const vorKunde = url.get('kunde') || ''
          const vorProjekt = url.get('projekt') || ''
          const kListe = ((kj?.kunden || []) as Kunde[]).filter((k) => k.name)
          const k = vorKunde ? kListe.find((x) => x.id === vorKunde) || null : null
          setKopf((kopf) => ({ ...kopf, ...vorlagenTexte(k, f, '', ''), ...(k ? {} : t), zahlungsbedingung: zahlungFuer(k, liste), kundeId: k ? k.id : '', projektId: k && vorProjekt ? vorProjekt : '' }))
        } else {
          if (!aj?.success) throw new Error(aj?.error || 'Das Angebot konnte nicht geladen werden.')
          const a = aj.angebot
          setGespeichert(alsGespeichert(a)); setBestellnummer(a.bestellnummer || '')
          setKopf({ nummer: a.nummer, datum: a.datum, gueltigBis: a.gueltig_bis || '', kundeId: a.customer_id || '', projektId: a.project_id || '', objekt: a.objekt || '', sachbearbeiter: a.sachbearbeiter || '', einleitung: a.einleitung || '', schlusstext: a.schlusstext || '', zahlungsbedingung: a.zahlungsbedingung || '', ust: String(a.ust_satz).replace('.', ',') })
          setMengenCa(a.mengen_ca === true); hatMengenCaSpalte.current = 'mengen_ca' in a
          setMietbedingungen(a.mietbedingungen === true); hatMietbedingungenSpalte.current = 'mietbedingungen' in a
          const pos = (a.positionen || []) as FreiePosition[]
          setZeilen(pos.length ? pos.map(zeileAusPosition) : [leereZeile()])
        }
        setBereit(true)
        // Nicht gespeicherten Entwurf von diesem Gerät anbieten (wird erst nach dem Laden geprüft, damit er nicht mit leeren Feldern verglichen wird)
        setTimeout(() => { if (!aktuell) return; try { const e = leseEntwurf<typeof kopf, Zeile>(localStorage.getItem(entwurfSchluessel(id))); setKopf((k) => { setZeilen((z) => { if (entwurfLohntSich(e, { kopf: k, zeilen: z, ust: k.ust })) setEntwurf(e); return z }); return k }) } catch { /* kein Speicher */ } }, 0)
      } catch (e) { if (aktuell) setLadeFehler((e as Error).message) }
    })()
    return () => { aktuell = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // Baustellen des gewählten Kunden
  useEffect(() => {
    const kundeId = kopf.kundeId
    if (!kundeId) return
    let aktuell = true
    fetch(`/api/freie-angebote?projekte_von=${kundeId}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktuell && j.success) setProjektStand({ kundeId, liste: j.projekte }) }).catch(() => {})
    return () => { aktuell = false }
  }, [kopf.kundeId])

  const positionen = useMemo(() => bereinigePositionen(zeilen), [zeilen])
  const ustSatz = leseZahl(kopf.ust) ?? 19
  // Summe schon beim Tippen: jede Zeile mit Menge und Preis zählt, auch wenn die Beschreibung noch fehlt
  const summen = useMemo(() => rechneEingabe(zeilen, ustSatz), [zeilen, ustSatz])
  const gefilterteKunden = useMemo(() => { const s = kundenSuche.trim().toLowerCase(); return s ? kunden.filter((k) => k.name.toLowerCase().includes(s) || (k.kundennummer || '').toLowerCase().includes(s)) : kunden }, [kunden, kundenSuche])

  function waehleKunde(kundeId: string) {
    const k = kunden.find((x) => x.id === kundeId) || null
    // Texte und Zahlungsbedingung passend zum Kunden vorschlagen, solange noch nichts gespeichert ist
    setze({ kundeId, projektId: '', ...(gespeichert ? {} : { ...vorlagenTexte(k, firma, kopf.nummer, kopf.objekt), zahlungsbedingung: zahlungFuer(k) }) })
  }
  async function legeKundeAn() {
    if (!neuerKunde) return
    if (!neuerKunde.name.trim()) { setMeldung({ ok: false, text: 'Bitte den Namen des Kunden eintragen.' }); return }
    setArbeit('Kunde wird angelegt …'); setMeldung(null)
    try {
      const body = Object.fromEntries(Object.entries(neuerKunde).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v))
      const r = await fetch('/api/kunden', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Der Kunde konnte nicht angelegt werden.')
      const k = j.kunde as Kunde
      setKunden((l) => [...l, k].sort((a, b) => a.name.localeCompare(b.name, 'de')))
      setNeuerKunde(null); setKundenSuche('')
      setze({ kundeId: k.id, projektId: '', ...(gespeichert ? {} : { ...vorlagenTexte(k, firma, kopf.nummer, kopf.objekt), zahlungsbedingung: zahlungFuer(k) }) })
      setMeldung({ ok: true, text: `Kunde „${k.name}“ angelegt.` })
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }) } finally { setArbeit('') }
  }
  async function legeBaustelleAn() {
    if (!kunde) return
    setArbeit('Baustelle wird angelegt …'); setMeldung(null)
    try {
      const r = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: kunde.name, adresse: kopf.objekt.trim() || undefined, customer_id: kunde.id, data: {} }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.id) throw new Error(j.error || 'Die Baustelle konnte nicht angelegt werden.')
      setProjektStand((p) => ({ kundeId: kunde.id, liste: [{ id: j.id, name: kunde.name, adresse: kopf.objekt.trim() || null }, ...(p.kundeId === kunde.id ? p.liste : [])] }))
      setze({ projektId: j.id })
      // Das Angebot gleich mitspeichern, damit es nicht verloren geht (die Baustelle steht sonst ohne Angebot in der Liste)
      const hatPosition = positionen.ok && positionen.positionen.some((p) => !p.titel && !p.hinweis)
      if (hatPosition) {
        setArbeit('')
        const g = await speichere({ project_id: j.id })
        if (g) { setMeldung({ ok: true, text: `Baustelle angelegt und Angebot ${g.nummer} gespeichert.` }); return }
      }
      setMeldung({ ok: true, text: hatPosition ? 'Baustelle angelegt und zugeordnet. Das Angebot konnte noch nicht gespeichert werden – bitte „Speichern“ drücken.' : 'Baustelle angelegt und zugeordnet. Bitte eine Position eintragen und das Angebot speichern.' })
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }) } finally { setArbeit('') }
  }

  /** Speichert das Angebot; liefert den gespeicherten Stand oder null bei einem Fehler. */
  async function speichere(extra: Record<string, unknown> = {}): Promise<Gespeichert | null> {
    setMeldung(null)
    if (!positionen.ok) { setMeldung({ ok: false, text: positionen.fehler }); window.scrollTo({ top: 0, behavior: 'smooth' }); return null }
    if (!gespeichert && positionen.positionen.filter((p) => !p.titel && !p.hinweis).length === 0) { setMeldung({ ok: false, text: 'Bitte mindestens eine Position mit Text eintragen.' }); return null }
    setArbeit('Speichert …')
    try {
      const daten = {
        nummer: kopf.nummer.trim(), datum: kopf.datum, gueltig_bis: kopf.gueltigBis, customer_id: kopf.kundeId || null, project_id: kopf.projektId || null, objekt: kopf.objekt, sachbearbeiter: kopf.sachbearbeiter,
        einleitung: kopf.einleitung, schlusstext: kopf.schlusstext, zahlungsbedingung: kopf.zahlungsbedingung, ust_satz: ustSatz, positionen: positionen.positionen, bestellnummer, ...(mengenCa || hatMengenCaSpalte.current ? { mengen_ca: mengenCa } : {}), ...(mietbedingungen || hatMietbedingungenSpalte.current ? { mietbedingungen } : {}), ...extra,
      }
      const r = await fetch('/api/freie-angebote', { method: gespeichert ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(gespeichert ? { id: gespeichert.id, ...daten } : daten) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Speichern fehlgeschlagen.')
      const a = j.angebot
      const g = alsGespeichert(a)
      setGespeichert(g); setKopf((k) => ({ ...k, nummer: a.nummer })); setGeaendert(false)
      try { localStorage.removeItem(entwurfSchluessel(id)); if (neu) localStorage.removeItem(entwurfSchluessel(a.id)) } catch { /* egal */ }
      setEntwurf(null)
      setMeldung({ ok: true, text: `Angebot ${a.nummer} gespeichert.` })
      if (neu) router.replace(`/freies-angebot/${a.id}`)
      return g
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }); return null } finally { setArbeit('') }
  }
  async function bauePdf(nummer: string) {
    await stelleLayoutSicher()
    return erzeugeFreiesAngebotPdf({
      nummer, datum: kopf.datum, gueltigBis: kopf.gueltigBis || null, kundeName: kunde?.name || '', kundeAnschrift: anschrift(kunde), kundennummer: kunde?.kundennummer || null,
      objekt: kopf.objekt.trim() || null, sachbearbeiter: kopf.sachbearbeiter.trim() || null, einleitung: kopf.einleitung.trim() || null, positionen: gespeichert?.positionen_angebot ?? (positionen.ok ? positionen.positionen : []),
      ustSatz, zahlungsbedingung: kopf.zahlungsbedingung.trim() || null, schlusstext: kopf.schlusstext.trim() || null, mengenCa, mietbedingungen, firma,
    })
  }
  /** Vorschau des aktuellen Stands, ohne zu speichern. Ohne Nummer steht „Entwurf“ im Dokument. */
  async function zeigeVorschau() {
    setMeldung(null)
    if (!positionen.ok) { setMeldung({ ok: false, text: positionen.fehler }); window.scrollTo({ top: 0, behavior: 'smooth' }); return }
    setArbeit('Vorschau wird erstellt …')
    try { setVorschauArt('angebot'); setVorschau(URL.createObjectURL(await dokumentBlob(await bauePdf(kopf.nummer.trim() || gespeichert?.nummer || 'Entwurf'), 'angebot'))) }
    catch (e) { setMeldung({ ok: false, text: (e as Error).message || 'Die Vorschau konnte nicht erstellt werden.' }) } finally { setArbeit('') }
  }
  async function ladePdf() {
    const g = await speichere()
    if (!g) return
    setArbeit('PDF wird erstellt …')
    try { await speichereDokument(await bauePdf(g.nummer), 'angebot', pdfName(g.nummer)) }
    catch (e) { setMeldung({ ok: false, text: (e as Error).message || 'Die PDF konnte nicht erstellt werden.' }) } finally { setArbeit('') }
  }
  // Anlagen der Anfrage (Skizze, Fremdangebot): gehen beim Versand mit und stehen im Versandfenster
  const [anfrageAnlagen, setAnfrageAnlagen] = useState<{ id: string; name: string }[]>([])
  async function ladeAnfrageAnlagen(projektId: string) {
    setAnfrageAnlagen([])
    if (!projektId) return
    try {
      const j = await fetch(`/api/projekt-anlage?id=${projektId}`, { cache: 'no-store' }).then((r) => r.json())
      if (j?.success && Array.isArray(j.anlagen)) setAnfrageAnlagen(j.anlagen.map((x: { id: string; name: string }) => ({ id: x.id, name: x.name })))
    } catch { /* Anzeige optional */ }
  }
  // Für diesen Versand abgewählte Anhänge (bleiben in der Anfrage / am Angebot gespeichert)
  const [ohneAnlagen, setOhneAnlagen] = useState<string[]>([])
  const [ohneAngebotsAnlage, setOhneAngebotsAnlage] = useState(false)
  async function oeffneVersand() {
    setOhneAnlagen([]); setOhneAngebotsAnlage(false)
    if (!kunde) { setMeldung({ ok: false, text: 'Bitte zuerst einen Kunden wählen.' }); return }
    const g = await speichere()
    if (!g) return
    void ladeAnfrageAnlagen(kopf.projektId)
    // Ist an der Baustelle ein Ansprechpartner hinterlegt, ist er die Vorauswahl (Empfänger + Anrede); sonst wie bisher der Kunde
    const bau = empfaengerVorschlag(ansprechpartnerListe)
    setKontaktWahl(bau ? bau.id : '')
    setMail({ to: (bau && bau.email) || kunde.email || '', ...mailEntwurf({ nummer: g.nummer, objekt: kopf.objekt, ansprechpartner: bau ? bau.name : null, briefanrede: briefanrede({ anrede: bau ? bau.anrede || undefined : kunde.anrede, ansprechpartner: bau ? bau.name : kunde.contact_person, name: kunde.name, kundentyp: kunde.kundentyp }), firmenname: String(firma?.company_name || '') }) })
  }
  /** Legt die PDF-Anlage beim gespeicherten Angebot ab (höchstens 3 MB, eine je Angebot). */
  async function ladeAnlageHoch(datei: File | undefined) {
    if (!datei || !gespeichert) return
    if (datei.size > 3 * 1024 * 1024) { setMeldung({ ok: false, text: 'Die Anlage ist zu groß (höchstens 3 MB).' }); return }
    if (!/\.pdf$/i.test(datei.name) && datei.type !== 'application/pdf') { setMeldung({ ok: false, text: 'Bitte eine PDF-Datei wählen.' }); return }
    setArbeit('Anlage wird hochgeladen …'); setMeldung(null)
    try {
      const pdfBase64 = await new Promise<string>((ok, nein) => { const l = new FileReader(); l.onload = () => ok(String(l.result)); l.onerror = () => nein(new Error('Datei nicht lesbar.')); l.readAsDataURL(datei) })
      const r = await fetch('/api/freie-angebote/anlage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: gespeichert.id, name: datei.name, pdfBase64 }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Anlage konnte nicht abgelegt werden.')
      setGespeichert({ ...gespeichert, anlage_name: j.anlage_name })
      setMeldung({ ok: true, text: 'Anlage abgelegt. Sie wird beim Versand des Angebots mitgeschickt.' })
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }) } finally { setArbeit('') }
  }
  /** Zeigt die PDFs aus den Dokumenten der Baustelle zur Auswahl. */
  async function zeigeBaustellenDokumente() {
    if (!gespeichert) return
    setArbeit('Dokumente werden geladen …'); setMeldung(null)
    try {
      const j = await fetch(`/api/freie-angebote/anlage?id=${gespeichert.id}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null)
      if (!j?.success) throw new Error(j?.error || 'Die Dokumente konnten nicht geladen werden.')
      setBaustellenDocs({ liste: j.dokumente, ohneBaustelle: !!j.ohneBaustelle })
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }) } finally { setArbeit('') }
  }
  async function nimmAnlageAusDokument(mediaId: string) {
    if (!gespeichert) return
    setArbeit('Anlage wird übernommen …'); setMeldung(null)
    try {
      const r = await fetch('/api/freie-angebote/anlage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: gespeichert.id, mediaId }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Anlage konnte nicht übernommen werden.')
      setGespeichert({ ...gespeichert, anlage_name: j.anlage_name })
      setBaustellenDocs(null)
      setMeldung({ ok: true, text: 'Anlage übernommen. Sie wird beim Versand des Angebots mitgeschickt.' })
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }) } finally { setArbeit('') }
  }
  async function entferneAnlage() {
    if (!gespeichert) return
    setArbeit('Anlage wird entfernt …'); setMeldung(null)
    try {
      const j = await fetch(`/api/freie-angebote/anlage?id=${gespeichert.id}`, { method: 'DELETE' }).then((r) => r.json()).catch(() => null)
      if (!j?.success) throw new Error(j?.error || 'Die Anlage konnte nicht entfernt werden.')
      setGespeichert({ ...gespeichert, anlage_name: null })
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }) } finally { setArbeit('') }
  }
  async function sende() {
    if (!mail || !gespeichert) return
    if (!MAIL_PRUEFUNG.test(mail.to.trim())) { setMeldung({ ok: false, text: 'Bitte eine gültige E-Mail-Adresse eintragen.' }); return }
    setArbeit('Angebot wird versendet …'); setMeldung(null)
    try {
      const doc = await bauePdf(gespeichert.nummer)
      const pdfBase64 = await dataUriMitAgb(doc.output('datauristring'), 'angebot')
      const r = await fetch('/api/freie-angebote/senden', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: gespeichert.id, to: mail.to.trim(), betreff: mail.betreff, nachricht: mail.nachricht, pdfBase64, ohneAnlagen, ohneAngebotsAnlage, ...absenderFeld('angebot') }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Das Angebot konnte nicht versendet werden.')
      if (j.angebot) setGespeichert(alsGespeichert(j.angebot))
      setMeldung({ ok: true, text: `Angebot ${gespeichert.nummer} an ${mail.to.trim()} versendet.` }); setMail(null)
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }) } finally { setArbeit('') }
  }
  /** Baut das PDF der Auftragsbestätigung (Vorlage mit/ohne Bestellnummer, Nummer aus dem Nummernkreis). */
  async function baueAbPdf(abNummer: string) {
    if (!kunde) throw new Error('Bitte zuerst einen Kunden wählen.')
    await stelleLayoutSicher()
    const f = firma || {}
    return generateAbPdf({
      abNummer, bestellnummer: bestellnummer.trim() || null, kundenNr: kunde.kundennummer || null, objekt: kopf.objekt.trim() || null, datum: heuteIso(), kundenname: kunde.name, ansprechpartner: kunde.contact_person || null, anrede: kunde.anrede || null, kundentyp: kunde.kundentyp || null,
      kundenadresse: [kunde.street || '', [kunde.zip, kunde.city].filter(Boolean).join(' '), kunde.land && kunde.land !== 'Deutschland' ? kunde.land : ''].filter(Boolean),
      ...abPositionen(positionen.ok ? positionen.positionen : [], ustSatz), zahlungsziel: kopf.zahlungsbedingung.trim() || null, rechnungen: [], aufAbschlagVorEur: zahl(aufAbVor), aufAbschlagNachEur: zahl(aufAbNach), mietbedingungen, firma: f, vorlage: vorlageFuer(waehleArt(abArt(bestellnummer), f), f),
    })
  }
  /** Auftragsbestätigung zum angenommenen Angebot: Vorlage mit/ohne Bestellnummer, Nummer aus dem Nummernkreis. */
  async function erstelleAb() {
    if (!gespeichert || !kunde || !positionen.ok) return
    // „angenommen“ mitsenden: Fehlt die Nummer der Auftragsbestätigung noch, vergibt der Server sie dabei
    const g = await speichere({ bestellnummer, ab_erstellt: true, status: 'angenommen' })
    if (!g) return
    if (!g.ab_nummer) { setMeldung({ ok: false, text: 'Für die Auftragsbestätigung ist keine Nummer vergeben. Bitte den Nummernkreis für Auftragsbestätigungen in den Einstellungen prüfen und den Stand noch einmal auf „angenommen“ setzen.' }); return }
    setArbeit('Auftragsbestätigung wird erstellt …')
    try {
      const doc = await baueAbPdf(g.ab_nummer)
      await speichereDokument(doc, 'auftragsbestaetigung', abPdfName(g.ab_nummer))
      setMeldung({ ok: true, text: `Auftragsbestätigung ${g.ab_nummer} erstellt.` })
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message || 'Die Auftragsbestätigung konnte nicht erstellt werden.' }) } finally { setArbeit('') }
  }
  /** Stand ändern. Wechselt er auf „angenommen“, geht gleich das Fenster zur Auftragsbestätigung auf (Mail an den Kunden). */
  async function aendereStand(neuerStand: string) {
    const vorher = gespeichert?.status
    // Von Hand auf „angenommen“: erst festhalten, wie der Auftrag erteilt wurde (E-Mail, Telefon …), dann speichern
    if (neuerStand === 'angenommen' && vorher !== 'angenommen') { setAnnahme({ art: 'email', durch: '', datum: heuteIso(), notiz: '', datei: null, plan: leereEinplanung(heuteIso()) }); return }
    await speichere({ status: neuerStand })
  }
  const [annahme, setAnnahme] = useState<null | { art: string; durch: string; datum: string; notiz: string; datei: File | null; plan: EinplanungWert }>(null)
  /** Speichert die Auftragserteilung (und legt die Kunden-Mail als Beleg ab), setzt „angenommen“ und öffnet die Auftragsbestätigung. */
  async function bestaetigeAnnahme() {
    if (!annahme || !gespeichert) return
    if (annahme.art === 'telefon' && !annahme.durch.trim()) { setMeldung({ ok: false, text: 'Bitte eintragen, wer den Auftrag telefonisch erteilt hat.' }); return }
    const plan = annahme.plan
    const planen = plan.an && !!kopf.projektId
    if (planen && !(Number(plan.dauer.replace(',', '.')) > 0)) { setMeldung({ ok: false, text: 'Bitte die Dauer eintragen (Stunden, Tage oder Wochen) oder das Einplanen abwählen.' }); return }
    if (annahme.datei && annahme.datei.size > 3 * 1024 * 1024) { setMeldung({ ok: false, text: 'Die Datei ist zu groß (höchstens 3 MB).' }); return }
    const datei = annahme.datei
    setArbeit('Auftrag wird festgehalten …'); setMeldung(null)
    try {
      if (datei) {
        const dateiBase64 = await new Promise<string>((ok, nein) => { const l = new FileReader(); l.onload = () => ok(String(l.result)); l.onerror = () => nein(new Error('Datei nicht lesbar.')); l.readAsDataURL(datei) })
        const r = await fetch('/api/freie-angebote/annahme-beleg', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: gespeichert.id, name: datei.name, dateiBase64 }) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.success) throw new Error(j.error || 'Die Datei konnte nicht abgelegt werden.')
      }
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }); setArbeit(''); return }
    setArbeit('')
    const g = await speichere({ status: 'angenommen', annahme_art: annahme.art, annahme_durch: annahme.durch, annahme_datum: annahme.datum, annahme_notiz: annahme.notiz })
    if (!g) return
    setAnnahme(null)
    if (planen) {
      try {
        const r = await fetch('/api/auftrag-termin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: kopf.projektId, variante: plan.variante, von: plan.von, von_zeit: plan.von_zeit, dauer_wert: plan.dauer, dauer_einheit: plan.einheit, regie: plan.regie, sub_name: plan.sub }) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.success) throw new Error(j.error || 'Der Termin konnte nicht eingetragen werden.')
        setMeldung({ ok: true, text: `Angenommen. Im Terminplan eingetragen: ${plan.von.split('-').reverse().join('.')} bis ${String(j.bis).split('-').reverse().join('.')}.` })
      } catch (e) { setMeldung({ ok: false, text: `Angenommen, aber nicht im Terminplan eingetragen: ${(e as Error).message}` }) }
    }
    if (datei) setGespeichert((x) => (x ? { ...x, annahme_beleg_name: datei.name } : x))
    await oeffneAbDialog(g)
  }
  /** Bereitet die Mail mit der Auftragsbestätigung vor. Ohne Kunden oder Nummer bleibt es bei einem Hinweis. */
  /** Vorschau der Auftragsbestätigung (ohne zu senden oder zu speichern); Nummer wie sie beim Versand verwendet wird. */
  async function zeigeAbVorschau() {
    setMeldung(null)
    if (!gespeichert) return
    if (!kunde) { setMeldung({ ok: false, text: 'Für die Auftragsbestätigung bitte zuerst einen Kunden wählen.' }); return }
    if (!gespeichert.ab_nummer) { setMeldung({ ok: false, text: 'Für die Auftragsbestätigung ist keine Nummer vergeben. Bitte den Nummernkreis für Auftragsbestätigungen in den Einstellungen prüfen und den Stand noch einmal auf „angenommen“ setzen.' }); return }
    if (!positionen.ok) { setMeldung({ ok: false, text: positionen.fehler }); return }
    setArbeit('Vorschau wird erstellt …')
    try { setVorschauArt('ab'); setVorschau(URL.createObjectURL(await dokumentBlob(await baueAbPdf(gespeichert.ab_nummer), 'auftragsbestaetigung'))) }
    catch (e) { setMeldung({ ok: false, text: (e as Error).message || 'Die Vorschau konnte nicht erstellt werden.' }) } finally { setArbeit('') }
  }
  async function oeffneAbDialog(basis?: Gespeichert) {
    const g = basis ?? gespeichert
    if (!g) return
    if (!kunde) { setMeldung({ ok: false, text: 'Für die Auftragsbestätigung bitte zuerst einen Kunden wählen.' }); return }
    if (!g.ab_nummer) { setMeldung({ ok: false, text: 'Für die Auftragsbestätigung ist keine Nummer vergeben. Bitte den Nummernkreis für Auftragsbestätigungen in den Einstellungen prüfen.' }); return }
    const bau = empfaengerVorschlag(ansprechpartnerListe)
    setAbKontaktWahl(bau ? bau.id : '')
    setAbDialog({ to: (bau && bau.email) || kunde.email || '', ...abMailEntwurf({ abNummer: g.ab_nummer, objekt: kopf.objekt, ansprechpartner: bau ? bau.name : null, briefanrede: briefanrede({ anrede: bau ? bau.anrede || undefined : kunde.anrede, ansprechpartner: bau ? bau.name : kunde.contact_person, name: kunde.name, kundentyp: kunde.kundentyp }), firmenname: String(firma?.company_name || '') }) })
  }
  /** Erstellt die Auftragsbestätigung und schickt sie per Mail an den Kunden (nur auf ausdrücklichen Klick). */
  async function sendeAb() {
    if (!abDialog || !gespeichert || !kunde || !positionen.ok) return
    if (!MAIL_PRUEFUNG.test(abDialog.to.trim())) { setMeldung({ ok: false, text: 'Bitte eine gültige E-Mail-Adresse eintragen.' }); return }
    setArbeit('Auftragsbestätigung wird versendet …'); setMeldung(null)
    try {
      // Bestellnummer und „erstellt“ speichern; die Nummer der Auftragsbestätigung vergibt der Server bei „angenommen“
      const g = await speichere({ bestellnummer, ab_erstellt: true, status: 'angenommen' })
      if (!g?.ab_nummer) throw new Error('Für die Auftragsbestätigung ist keine Nummer vergeben.')
      setArbeit('Auftragsbestätigung wird versendet …')
      const doc = await baueAbPdf(g.ab_nummer)
      const pdfBase64 = await dataUriMitAgb(doc.output('datauristring'), 'auftragsbestaetigung')
      const r = await fetch('/api/freie-angebote/ab-senden', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: g.id, to: abDialog.to.trim(), betreff: abDialog.betreff, nachricht: abDialog.nachricht, pdfBase64, freieAnhaenge: await dateienFuerVersand(abDateien), ...absenderFeld('angebot') }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Auftragsbestätigung konnte nicht versendet werden.')
      setMeldung({ ok: true, text: `Auftragsbestätigung ${g.ab_nummer} an ${abDialog.to.trim()} versendet.` }); setAbDialog(null); setAbDateien([])
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }) } finally { setArbeit('') }
  }
  /** Übergibt die festen Positionen an das Rechnungsformular. Dort werden Steuerfall, Datum und Zahlungsziel geprüft und die Rechnung angelegt. */
  const [abrechnen, setAbrechnen] = useState(false)
  const annahmeLink = gespeichert?.annahme_token && typeof window !== 'undefined' ? `${window.location.origin}/angebot/frei/${gespeichert.annahme_token}` : ''
  async function loesche() {
    if (!gespeichert || !window.confirm(`Das Angebot ${gespeichert.nummer} endgültig löschen?`)) return
    const j = await fetch(`/api/freie-angebote?id=${gespeichert.id}`, { method: 'DELETE' }).then((r) => r.json()).catch(() => null)
    if (!j?.success) { setMeldung({ ok: false, text: j?.error || 'Löschen fehlgeschlagen.' }); return }
    router.push('/freies-angebot')
  }

  if (ladeFehler) return <main className="mx-auto max-w-5xl p-4"><div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{ladeFehler}</div><Link href="/freies-angebot" className="mt-3 inline-block text-sm text-blue-700 underline">Zur Übersicht</Link></main>
  if (!bereit) return <main className="mx-auto max-w-5xl p-4 text-sm text-slate-500">Lade …</main>
  const ustIstStandard = (UST_SAETZE as readonly number[]).includes(ustSatz)

  return (
    <main className="mx-auto max-w-5xl p-4 text-slate-900">
      <Link href="/freies-angebot" className="text-sm text-blue-700 hover:underline">← Alle freien Angebote</Link>
      <div className="mt-2 mb-4 flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 flex-1 text-xl font-bold" data-testid="fa-titel">{gespeichert ? `Angebot ${gespeichert.nummer}` : 'Neues freies Angebot'}</h1>
        {gespeichert && <select className={feld + ' !w-auto'} value={gespeichert.status} aria-label="Stand des Angebots" onChange={(e) => void aendereStand(e.target.value)}>{STATUS.map((s) => <option key={s} value={s}>{STATUS_TEXT[s]}</option>)}</select>}
      </div>
      {gespeichert?.versendet_am && <p className="mb-3 text-sm text-slate-600">Zuletzt versendet am {new Date(gespeichert.versendet_am).toLocaleDateString('de-DE')} an {gespeichert.versendet_an}.</p>}
      {meldung && <div className={`mb-4 rounded-md border px-4 py-2 text-sm ${meldung.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`} data-testid="fa-meldung">{meldung.text}</div>}
      {entwurf && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900" data-testid="fa-entwurf">
          <span>{entwurfText(entwurf.zeit)}</span>
          <button type="button" className="rounded-md bg-[#e8590c] px-3 py-1 font-semibold text-white hover:bg-[#d9480f]" onClick={stelleEntwurfHer} data-testid="fa-entwurf-herstellen">Entwurf wiederherstellen</button>
          <button type="button" className="rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50" onClick={loescheEntwurf} data-testid="fa-entwurf-verwerfen">Verwerfen</button>
        </div>
      )}

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4" data-testid="fa-kunde">
        <h2 className="mb-2 text-base font-semibold">1. Kunde</h2>
        {!neuerKunde ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <label className="text-sm">Suchen<input className={feld} placeholder="Name oder Kundennummer" value={kundenSuche} onChange={(e) => setKundenSuche(e.target.value)} /></label>
            <label className="text-sm md:col-span-2">Kunde
              <select className={feld} value={kopf.kundeId} onChange={(e) => waehleKunde(e.target.value)} data-testid="fa-kunde-wahl">
                <option value="">– bitte wählen –</option>
                {kunde && !gefilterteKunden.some((k) => k.id === kunde.id) && <option value={kunde.id}>{kunde.name}</option>}
                {gefilterteKunden.map((k) => <option key={k.id} value={k.id}>{k.name}{k.kundennummer ? ` (${k.kundennummer})` : ''}{k.city ? `, ${k.city}` : ''}</option>)}
              </select>
            </label>
            <div className="md:col-span-3 flex flex-wrap items-center gap-3">
              <button type="button" className={knopf} onClick={() => setNeuerKunde({ name: kundenSuche.trim(), kundentyp: 'gewerblich', contact_person: '', street: '', zip: '', city: '', email: '' })} data-testid="fa-kunde-neu">Neuer Kunde</button>
              {kunde && <span className="text-sm text-slate-600">{[kunde.name, ...anschrift(kunde)].join(' · ')}{kunde.email ? ` · ${kunde.email}` : ''} · <Link href={`/kunden/${kunde.id}`} className="text-blue-700 underline">Kundenakte</Link></span>}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="text-sm">Name / Firma *<input className={feld} maxLength={200} value={neuerKunde.name} onChange={(e) => setNeuerKunde({ ...neuerKunde, name: e.target.value })} /></label>
            <label className="text-sm">Kundentyp<select className={feld} value={neuerKunde.kundentyp} onChange={(e) => setNeuerKunde({ ...neuerKunde, kundentyp: e.target.value })}><option value="gewerblich">gewerblich</option><option value="privat">privat</option></select></label>
            <label className="text-sm">Ansprechpartner<input className={feld} value={neuerKunde.contact_person} onChange={(e) => setNeuerKunde({ ...neuerKunde, contact_person: e.target.value })} /></label>
            <label className="text-sm">E-Mail<input type="email" className={feld} value={neuerKunde.email} onChange={(e) => setNeuerKunde({ ...neuerKunde, email: e.target.value })} /></label>
            <label className="text-sm md:col-span-2">Straße und Hausnummer<input className={feld} value={neuerKunde.street} onChange={(e) => setNeuerKunde({ ...neuerKunde, street: e.target.value })} /></label>
            <label className="text-sm">PLZ<input className={feld} value={neuerKunde.zip} onChange={(e) => setNeuerKunde({ ...neuerKunde, zip: e.target.value })} /></label>
            <label className="text-sm">Ort<input className={feld} value={neuerKunde.city} onChange={(e) => setNeuerKunde({ ...neuerKunde, city: e.target.value })} /></label>
            <div className="md:col-span-2 flex gap-3">
              <button type="button" disabled={!!arbeit} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50" onClick={() => void legeKundeAn()} data-testid="fa-kunde-anlegen">Kunde anlegen und übernehmen</button>
              <button type="button" className={knopf} onClick={() => setNeuerKunde(null)}>Abbrechen</button>
            </div>
          </div>
        )}
      </section>

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4" data-testid="fa-kopf">
        <h2 className="mb-2 text-base font-semibold">2. Angebotsdaten und Baustelle</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="text-sm">Angebotsnummer<input className={feld} maxLength={40} placeholder="wird beim Speichern vergeben" value={kopf.nummer} onChange={(e) => setze({ nummer: e.target.value })} /></label>
          <label className="text-sm">Datum<input type="date" className={feld} value={kopf.datum} onChange={(e) => setze({ datum: e.target.value })} /></label>
          <label className="text-sm">Gültig bis<input type="date" className={feld} value={kopf.gueltigBis} onChange={(e) => setze({ gueltigBis: e.target.value })} /></label>
          <label className="text-sm md:col-span-3">Objekt<input className={feld} maxLength={300} placeholder="z. B. Musterstraße 2, 12345 Musterstadt" value={kopf.objekt} onChange={(e) => setze({ objekt: e.target.value })} /></label>
          <label className="text-sm md:col-span-3">Bestellnummer des Kunden (falls vorhanden; steht auf Auftragsbestätigung und Rechnung)<input className={feld} maxLength={80} value={bestellnummer} onChange={(e) => { setBestellnummer(e.target.value); setGeaendert(true) }} data-testid="fa-bestellnummer-kopf" /></label>
          <label className="text-sm md:col-span-2">Baustelle zuordnen
            <select className={feld} value={kopf.projektId} disabled={!kunde} data-testid="fa-projekt-wahl" onChange={(e) => { const p = projekte.find((x) => x.id === e.target.value); setze({ projektId: e.target.value, ...(p && !kopf.objekt.trim() && p.adresse && !p.adresse.startsWith('(') ? { objekt: p.adresse } : {}) }) }}>
              <option value="">{kunde ? 'keine Zuordnung' : 'zuerst Kunde wählen'}</option>
              {projekte.map((p) => <option key={p.id} value={p.id}>{p.name}{p.adresse && !p.adresse.startsWith('(') ? ` – ${p.adresse}` : ''}</option>)}
            </select>
          </label>
          <div className="flex items-end"><button type="button" disabled={!kunde || !!arbeit} className={knopf + ' w-full'} onClick={() => void legeBaustelleAn()} data-testid="fa-projekt-neu">Neue Baustelle anlegen</button></div>
          {[{ anfang: ZEILE_KFM, titel: 'Kaufmännischer Sachbearbeiter', test: 'fa-kfm' }, { anfang: ZEILE_PL, titel: 'Projektleiter', test: 'fa-pl' }].map((f) => {
            const aktuell = leseZeile(kopf.sachbearbeiter, f.anfang)
            const meinName = buero.personen.find((p) => p.id === buero.ich)?.name || ''
            return (
              <label key={f.anfang} className="text-sm md:col-span-3 lg:col-span-1">{f.titel}
                <select className={feld} value={aktuell} data-testid={f.test} onChange={(e) => { const n = einzelNamen(aktuell); if (n.length) setVorlagenNamen((v) => Array.from(new Set([...v, ...n]))); setze({ sachbearbeiter: setzeBuerozeile(kopf.sachbearbeiter, f.anfang, e.target.value) }) }}>
                  <option value="">– keine Angabe –</option>
                  {aktuell && !buero.personen.some((p) => p.name === aktuell) && <option value={aktuell}>{aktuell}</option>}
                  {Array.from(new Set([...vorlagenNamen, ...einzelNamen(aktuell)])).filter((n) => !buero.personen.some((p) => p.name === n)).map((n) => <option key={`einzel-${n}`} value={n}>{n}</option>)}
                  {buero.personen.map((p) => <option key={p.id} value={p.name}>{p.name}{p.id === buero.ich ? ' (ich)' : ''}</option>)}
                </select>
                {f.anfang === ZEILE_KFM && meinName && aktuell !== meinName && <button type="button" className="mt-1 text-xs text-blue-700 underline" onClick={() => setze({ sachbearbeiter: setzeBuerozeile(kopf.sachbearbeiter, f.anfang, meinName) })} data-testid="fa-kfm-ich">Mich eintragen ({meinName})</button>}
              </label>
            )
          })}
          <label className="text-sm md:col-span-3">Sachbearbeiter (je Zeile ein Eintrag, steht bei den Angebotsdaten)<textarea rows={2} className={feld} maxLength={600} value={kopf.sachbearbeiter} onChange={(e) => setze({ sachbearbeiter: e.target.value })} /></label>
        </div>
      </section>

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4" data-testid="fa-positionen">
        <h2 className="mb-2 text-base font-semibold">3. Text und Positionen</h2>
        <div className="mb-3 text-sm"><span className="block">Einleitung</span><FormatTextarea testId="fa-einleitung" rows={3} className={feld} maxLength={6000} value={kopf.einleitung} onChange={(t) => setze({ einleitung: t })} bausteine={bausteine} /></div>
        <div className="space-y-3">
          {zeilen.map((z, i) => {
            const menge = leseZahl(z.menge), ep = leseZahl(z.ep)
            const reihe = (
              <div className="col-span-2 flex items-end justify-end gap-2 md:col-span-2">
                <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-40" disabled={i === 0} aria-label="Position nach oben" onClick={() => { setZeilen((l) => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n }); setGeaendert(true) }}>↑</button>
                <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-40" disabled={i === zeilen.length - 1} aria-label="Position nach unten" onClick={() => { setZeilen((l) => { const n = [...l]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n }); setGeaendert(true) }}>↓</button>
                <button type="button" className="rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50" aria-label="Position entfernen" onClick={() => { setZeilen((l) => (l.length > 1 ? l.filter((_, j) => j !== i) : [leereZeile()])); setGeaendert(true) }}>Entfernen</button>
              </div>
            )
            if (z.hinweis) {
              return (
                <div key={i} className="rounded-md border border-dashed border-slate-400 bg-white p-3" data-testid="fa-textzeile">
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-12">
                    <div className="col-span-2 text-xs font-semibold md:col-span-10">Textzeile (freier Text im Angebot, ohne Menge und Preis)<FormatTextarea testId="fa-textzeile-text" rows={3} className={feld} maxLength={3000} value={z.text} onChange={(t) => setzeZeile(i, { text: t })} /></div>
                    {reihe}
                  </div>
                </div>
              )
            }
            if (z.titel) {
              return (
                <div key={i} className="rounded-md border border-slate-400 bg-slate-100 p-3" data-testid="fa-titelzeile">
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-12">
                    <label className="col-span-2 text-xs font-semibold md:col-span-10">Titel (Überschrift, zum Beispiel „Linke Haushälfte“)<input className={feld} maxLength={300} value={z.text} placeholder="z. B. Linke Haushälfte" onChange={(e) => setzeZeile(i, { text: e.target.value })} data-testid="fa-titel-text" /></label>
                    {reihe}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">Die Positionen darunter gehören zu diesem Titel. Am Ende des Titels steht im Angebot seine Summe.</p>
                </div>
              )
            }
            return (
              <div key={i} className={`rounded-md border p-3 ${z.eventual ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`} data-testid="fa-zeile">
                <div className="grid grid-cols-2 gap-2 md:grid-cols-12">
                  <label className="text-xs md:col-span-2">Menge<input className={feld} inputMode="decimal" value={z.menge} onChange={(e) => setzeZeile(i, { menge: e.target.value })} /></label>
                  <label className="text-xs md:col-span-2">Einheit<input className={feld} maxLength={20} list="fa-einheiten" value={z.einheit} onChange={(e) => setzeZeile(i, { einheit: e.target.value })} /></label>
                  <label className="text-xs md:col-span-3">Einzelpreis netto €<input className={feld} inputMode="decimal" placeholder="z. B. 4.960,80" value={z.ep} onChange={(e) => setzeZeile(i, { ep: e.target.value })} /></label>
                  <div className="text-xs md:col-span-3">Gesamt<p className="px-1 py-2 text-sm font-semibold">{menge !== null && ep !== null ? `${eur(Math.round(menge * zeitFaktor({ einheit: z.einheit, zeitraum: Number(z.zeitraum) || 0 }) * ep * 100))} €` : '–'}{z.eventual && <span className="block text-xs font-normal text-amber-800">nicht in der Summe</span>}</p></div>
                  {reihe}
                </div>
                {(() => {
                  const ze = dauerEinheit(z.einheit)
                  const nurWochen = !zeitEinheit(z.einheit)
                  if (z.hinweis || z.titel) return null
                  const tage = z.zeitraumVon && z.zeitraumBis ? tageZwischen(z.zeitraumVon, z.zeitraumBis) : null
                  const setzeZeitraum = (von: string, bis: string) => { const n = von && bis ? zeitraumAus(von, bis, z.einheit) : null; setzeZeile(i, { zeitraumVon: von, zeitraumBis: bis, ...(n ? { zeitraum: String(n) } : {}) }) }
                  return (
                    <div className="mt-2 grid grid-cols-2 gap-2 rounded border border-sky-200 bg-sky-50 p-2 md:grid-cols-12" data-testid="fa-mietdauer">
                      <label className="text-xs md:col-span-2">Mietdauer ({ze.mehrzahl})<input className={feld} inputMode="numeric" value={z.zeitraum ?? ''} placeholder={nurWochen ? 'z. B. 52' : 'z. B. 35'} onChange={(e) => setzeZeile(i, { zeitraum: e.target.value })} data-testid="fa-zeitraum" /></label>
                      <label className="text-xs md:col-span-3">Mietbeginn<input type="date" className={feld} value={z.zeitraumVon ?? ''} onChange={(e) => setzeZeitraum(e.target.value, z.zeitraumBis ?? '')} /></label>
                      <label className="text-xs md:col-span-3">Mietende (Rückgabetag)<input type="date" className={feld} value={z.zeitraumBis ?? ''} onChange={(e) => setzeZeitraum(z.zeitraumVon ?? '', e.target.value)} /></label>
                      <p className="text-xs text-slate-700 md:col-span-4 md:self-center">{nurWochen ? 'Optional. Mit Mietdauer gilt der Einzelpreis je Woche: Gesamt = Menge × Wochen × Einzelpreis. Ohne Mietdauer bleibt die Position wie bisher.' : 'Gesamt = Menge × Mietdauer × Einzelpreis, ab dem ersten Tag (keine Grundstandzeit).'}{tage !== null ? ` Der Zeitraum hat ${tage} Tage${ze.tage > 1 ? `, aufgerundet ${Math.max(1, Math.ceil(tage / ze.tage))} ${ze.mehrzahl}` : ''}.` : ''}</p>
                    </div>)
                })()}
                <div className="mt-2 text-xs">Beschreibung{!z.text.trim() && z.ep.trim() !== '' && <span className="ml-2 font-semibold text-red-700">fehlt: Ohne Beschreibung kann die Position nicht gespeichert werden.</span>}<FormatTextarea testId={`fa-pos-text-${i}`} rows={z.text.split('\n').length > 3 ? 7 : 3} className={feld} maxLength={3000} value={z.text} onChange={(t) => setzeZeile(i, { text: t })} /></div>
                {!z.eventual && (() => {
                  const gz = leseGrundstandzeit(z.text)
                  const wahl = andereGrund === i ? 'x' : gz === null ? '' : gz === 0 ? '0' : gz === 4 ? '4' : 'x'
                  return (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm" data-testid="fa-grundstandzeit">
                      <label className="flex items-center gap-2">Grundstandzeit
                        <select className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" value={wahl} data-testid="fa-grund-wahl" onChange={(e) => {
                          const v = e.target.value
                          if (v === '') { setAndereGrund(null); setzeZeile(i, { text: setzeGrundstandzeit(z.text, null) }) }
                          else if (v === 'x') { setAndereGrund(i) }
                          else { setAndereGrund(null); setzeZeile(i, { text: setzeGrundstandzeit(z.text, Number(v)) }) }
                        }}>
                          <option value="">nicht angeben</option>
                          <option value="0">0 Wochen</option>
                          <option value="4">4 Wochen</option>
                          <option value="x">Andere Anzahl …</option>
                        </select>
                      </label>
                      {wahl === 'x' && (
                        <label className="flex items-center gap-2">Wochen
                          <input className="w-20 rounded-md border border-slate-300 px-2 py-1.5 text-sm" inputMode="numeric" maxLength={3} value={gz === null ? '' : String(gz)} data-testid="fa-grund-wochen" onChange={(e) => {
                            const n = e.target.value.replace(/\D/g, '').slice(0, 3)
                            setzeZeile(i, { text: setzeGrundstandzeit(z.text, n === '' ? null : Number(n)) })
                          }} />
                        </label>
                      )}
                      <span className="text-xs text-slate-600">Die Auswahl schreibt die Zeile „Grundstandzeit: … Wochen“ unter die Beschreibung. Du kannst sie dort auch von Hand ändern.</span>
                    </div>
                  )
                })()}
                <label className="mt-2 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={z.eventual} onChange={(e) => setzeZeile(i, { eventual: e.target.checked })} data-testid="fa-eventual" /><span>Eventualposition, zum Beispiel Miete nach der Grundstandzeit<span className="block text-xs text-slate-600">{z.eventual ? `Im Angebot steht „${EVENTUAL_TEXT}“ nur mit Einzelpreis; die Position zählt nicht in die Summe. Die tatsächliche Mietzeit trägst du später beim Abrechnen ein.` : 'Nicht angekreuzt: Die Position zählt voll in die Summe.'}</span></span></label>
              </div>
            )
          })}
        </div>
        {schreibenOffen && (
          <SchreibenEinlesenDialog
            onSchliessen={() => setSchreibenOffen(false)}
            onUebernehmen={(neu) => {
              setZeilen((l) => [...l.filter((z) => z.text.trim() || z.ep.trim() || z.titel || z.hinweis), ...neu.map((z) => (z.hinweis ? leererHinweis(z.text) : z))])
              setGeaendert(true); setSchreibenOffen(false)
              setMeldung({ ok: true, text: `${neu.filter((z) => !z.hinweis).length} Positionen aus dem Schreiben übernommen. Bitte Texte, Mengen und Preise noch einmal prüfen.` })
            }}
          />
        )}
        {angebotLesenOffen && (
          <AngebotEinlesenDialog
            onSchliessen={() => setAngebotLesenOffen(false)}
            onUebernehmen={(neu, texte) => {
              setZeilen((l) => [...l.filter((z) => z.text.trim() || z.ep.trim() || z.titel || z.hinweis), ...neu.map((z) => (z.hinweis ? leererHinweis(z.text) : { text: z.text, menge: z.menge, einheit: z.einheit, ep: z.ep, eventual: z.eventual }))])
              if (texte.einleitung || texte.schlusstext) setKopf((k) => ({ ...k, ...(texte.einleitung ? { einleitung: texte.einleitung } : {}), ...(texte.schlusstext ? { schlusstext: texte.schlusstext } : {}) }))
              setGeaendert(true); setAngebotLesenOffen(false)
              setMeldung({ ok: true, text: `${neu.filter((z) => !z.hinweis).length} Positionen aus dem Angebot übernommen. Bitte Texte, Mengen und Preise prüfen, bevor du speicherst.` })
            }}
          />
        )}
        {lvOffen && (
          <LvEinlesenDialog
            onSchliessen={() => setLvOffen(false)}
            onUebernehmen={(neu) => {
              setZeilen((l) => {
                const belegt = l.filter((z) => z.text.trim() || z.ep.trim() || z.titel)
                // Gibt es schon Positionen ohne Titel davor, würden Titel danach den Angebotsaufbau stören: dann nur die Positionen übernehmen
                const ersteBelegte = belegt[0]
                const ohneTitel = belegt.length > 0 && !ersteBelegte?.titel
                const zeilenNeu = ohneTitel ? neu.filter((z) => !z.titel) : neu
                return [...belegt, ...zeilenNeu]
              })
              setGeaendert(true); setLvOffen(false)
              setMeldung({ ok: true, text: `${neu.filter((z) => !z.titel).length} Positionen aus dem Leistungsverzeichnis übernommen. Bitte Mengen prüfen und die Einzelpreise eintragen.` })
            }}
          />
        )}
        <datalist id="fa-einheiten">{['Stk', 'Stk/Tag', 'Stk/Wo', 'Stk/Monat', 'psch', 'm²', 'm', 'lfm', 'Std', 'Wo.', 'm²/Wo.', 'Tag', 't'].map((e) => <option key={e} value={e} />)}</datalist>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className={knopf} onClick={() => { setZeilen((l) => [...l, leererTitel()]); setGeaendert(true) }} data-testid="fa-titel-neu">Titel hinzufügen</button>
          <button type="button" className={knopf} onClick={() => { setZeilen((l) => [...l, leererHinweis()]); setGeaendert(true) }} data-testid="fa-text-neu">Textzeile hinzufügen</button>
          {bausteine.length > 0 && (
            <select className={`${feld} w-auto max-w-sm`} value="" aria-label="Textbaustein als Textzeile hinzufügen" onChange={(e) => { const b = bausteine.find((x) => x.id === e.target.value); if (b) { setZeilen((l) => [...l, leererHinweis(b.text)]); setGeaendert(true) } e.target.value = '' }} data-testid="fa-textbaustein-zeile">
              <option value="">Textbaustein als Textzeile …</option>
              {bausteine.map((b) => <option key={b.id} value={b.id}>{b.titel}</option>)}
            </select>
          )}
          <button type="button" className={knopf} onClick={() => { setZeilen((l) => [...l, leereZeile()]); setGeaendert(true) }} data-testid="fa-zeile-neu">Position hinzufügen</button>
          <button type="button" className={knopf} disabled={zusammenfassbareIndizes(zeilen).length < 2} onClick={() => setPauschale((p) => (p ? null : { wahl: zusammenfassbareIndizes(zeilen), preis: '' }))} data-testid="fa-pauschale-offen">Positionen zu einer Pauschale zusammenfassen</button>
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={mengenCa} onChange={(e) => { setMengenCa(e.target.checked); setGeaendert(true) }} data-testid="fa-mengen-ca" />Mengen sind ca.-Angaben (Aufmaß folgt vor Ort)</label>
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={mietbedingungen} onChange={(e) => { setMietbedingungen(e.target.checked); setGeaendert(true) }} data-testid="fa-mietbedingungen" />Mietbedingungen hinter Angebot und Auftragsbestätigung anhängen (Text unter Einstellungen → Dokumente)</label>
          {katalog.length > 0 && (
            <select className={`${feld} w-auto max-w-sm`} value="" aria-label="Aus Leistungskatalog hinzufügen" onChange={(e) => { ausKatalog(e.target.value); e.target.value = '' }} data-testid="fa-katalog">
              <option value="">Aus Leistungskatalog hinzufügen …</option>
              {[...new Set(katalog.map((k) => k.kategorie || 'Sonstiges'))].map((kat) => (
                <optgroup key={kat} label={kat}>{katalog.filter((k) => (k.kategorie || 'Sonstiges') === kat).map((k) => <option key={k.id} value={k.id}>{k.bezeichnung}{k.einheit ? ` (${k.einheit}` : ''}{k.preis !== null && k.preis !== undefined ? `${k.einheit ? ', ' : ' ('}${k.preis.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €)` : k.einheit ? ')' : ''}</option>)}</optgroup>
              ))}
            </select>
          )}
          <button type="button" className="rounded-md border border-orange-600 bg-orange-500 px-3 py-2 text-sm font-semibold text-white hover:bg-orange-600" onClick={() => setLvOffen(true)} data-testid="fa-lv-einlesen">LV aus PDF einlesen</button>
          <button type="button" className={knopf} onClick={() => setSchreibenOffen(true)} data-testid="fa-schreiben-einlesen">Bestehendes Schreiben einlesen (PDF)</button>
          <button type="button" className={knopf} onClick={() => setAngebotLesenOffen(true)} data-testid="fa-angebot-einlesen">Eigenes Angebot einlesen (PDF mit Preisen)</button>
          <button type="button" className={knopf} onClick={() => { setZeilen((l) => [...l, { text: 'Miete nach der Grundstandzeit', menge: '1,00', einheit: 'Stk/Wo.', ep: '', eventual: true }]); setGeaendert(true) }} data-testid="fa-miete-neu">Miete nach Grundstandzeit hinzufügen</button>
        </div>
        {pauschale && (
          <div className="mt-3 rounded-md border border-slate-300 bg-slate-50 p-3 text-sm" data-testid="fa-pauschale">
            <p className="mb-2 font-semibold">Positionen zu einer Pauschale zusammenfassen</p>
            <p className="mb-2 text-xs text-slate-600">Die Texte aller gewählten Positionen bleiben in der Pauschale stehen. Titel, Textzeilen und Eventualpositionen („nur EP“) bleiben unverändert. Mengen und Einzelpreise der gewählten Positionen entfallen, es zählt der Pauschalpreis.</p>
            <ul className="mb-2 space-y-1">
              {zusammenfassbareIndizes(zeilen).map((i) => (
                <li key={i}><label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={pauschale.wahl.includes(i)} onChange={(e) => setPauschale((p) => (p ? { ...p, wahl: e.target.checked ? [...p.wahl, i] : p.wahl.filter((x) => x !== i) } : p))} /><span>{zeilen[i].text.split('\n')[0].slice(0, 110)} <span className="text-xs text-slate-500">({zeilen[i].menge} {zeilen[i].einheit} × {zeilen[i].ep || '–'} €)</span></span></label></li>
              ))}
            </ul>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm">Pauschalpreis netto in € (leer = Summe der gewählten: {summeAuswahl(zeilen, pauschale.wahl).toLocaleString('de-DE', { minimumFractionDigits: 2 })})<input className={feld} inputMode="decimal" value={pauschale.preis} onChange={(e) => setPauschale((p) => (p ? { ...p, preis: e.target.value } : p))} data-testid="fa-pauschale-preis" /></label>
              <button type="button" className={knopf} disabled={pauschale.wahl.length < 2} data-testid="fa-pauschale-ok" onClick={() => { const neu = fasseZuPauschale(zeilen, pauschale.wahl, pauschale.preis); if (!neu) { setMeldung({ ok: false, text: 'Bitte mindestens zwei Positionen wählen und einen gültigen Pauschalpreis eintragen.' }); return } setZeilen(neu); setGeaendert(true); setPauschale(null); setMeldung({ ok: true, text: 'Die Positionen sind zu einer Pauschale zusammengefasst. Bitte speichern.' }) }}>Zusammenfassen</button>
              <button type="button" className={knopf} onClick={() => setPauschale(null)}>Abbrechen</button>
            </div>
          </div>
        )}
        {!positionen.ok && <p className="mt-2 text-sm text-red-700">{positionen.fehler}</p>}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="text-sm">Umsatzsteuer
              <select className={feld} value={ustIstStandard ? String(ustSatz) : 'anderer'} onChange={(e) => setze({ ust: e.target.value === 'anderer' ? '17' : e.target.value })} data-testid="fa-ust">
                {UST_SAETZE.map((s) => <option key={s} value={s}>{s} %</option>)}
                <option value="anderer">anderer Satz</option>
              </select>
            </label>
            {!ustIstStandard && <label className="mt-2 block text-sm">Satz in %<input className={feld} inputMode="decimal" value={kopf.ust} onChange={(e) => setze({ ust: e.target.value })} /></label>}
            <p className="mt-1 text-xs text-slate-500">Welcher Satz gilt (z. B. bei Baustellen im Ausland oder § 13b), entscheidest du; im Zweifel den Steuerberater fragen.</p>
          </div>
          <div className="rounded-md bg-slate-50 p-3 text-sm" data-testid="fa-summen">
            <div className="flex justify-between"><span>Nettosumme</span><span>{eur(summen.nettoCent)} €</span></div>
            <div className="flex justify-between"><span>USt. {summen.ustSatz.toLocaleString('de-DE')} %</span><span>{eur(summen.ustCent)} €</span></div>
            <div className="flex justify-between font-bold"><span>Bruttosumme</span><span>{eur(summen.bruttoCent)} €</span></div>
            {zeilen.some((z) => z.eventual && z.ep.trim() !== '') && <p className="mt-2 border-t border-slate-200 pt-2 text-xs text-slate-600" data-testid="fa-eventual-hinweis">Nicht in der Summe: {zeilen.filter((z) => z.eventual && z.ep.trim() !== '').length} Eventualposition(en), die nur mit Einzelpreis im Angebot stehen.</p>}
          </div>
        </div>
      </section>

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-base font-semibold">4. Zahlungsbedingung und Schlusstext</h2>
        {bedingungen.length > 1 && (
          <label className="mb-2 block text-sm">Zahlungsbedingung übernehmen
            <select className={feld} value="" onChange={(e) => { const b = bedingungen.find((x) => x.id === e.target.value); if (b) setze({ zahlungsbedingung: satzAus(b) }) }}>
              <option value="">– aus den Einstellungen wählen –</option>
              {bedingungen.map((b) => <option key={b.id} value={b.id}>{b.name || bedingungKurz(b)}</option>)}
            </select>
          </label>
        )}
        <label className="mb-3 block text-sm">Zahlungsbedingung (Text im Angebot)<textarea rows={2} className={feld} maxLength={1000} value={kopf.zahlungsbedingung} onChange={(e) => setze({ zahlungsbedingung: e.target.value })} /></label>
        <div className="text-sm"><span className="block">Schlusstext (Hinweise, Bedingungen, Gruß)</span><FormatTextarea testId="fa-schlusstext" rows={6} className={feld} maxLength={20000} value={kopf.schlusstext} onChange={(t) => setze({ schlusstext: t })} bausteine={bausteine} /></div>
        <button type="button" className="mt-2 text-xs text-blue-700 underline" onClick={() => setze(vorlagenTexte(kunde, firma, kopf.nummer, kopf.objekt))}>Einleitung, Schlusstext und Sachbearbeiter neu aus der Belegvorlage übernehmen</button>
      </section>

      {gespeichert && (
        <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4" data-testid="fa-auftrag">
          <h2 className="mb-2 text-base font-semibold">5. Annahme, Auftragsbestätigung und Rechnung</h2>
          {gespeichert.status === 'angenommen' ? <p className="mb-2 text-sm text-green-800">✓ Angenommen{gespeichert.angenommen_am ? ` am ${new Date(gespeichert.angenommen_am).toLocaleDateString('de-DE')}` : ''}{gespeichert.angenommen_von ? ` · ${gespeichert.angenommen_von}` : ''}</p>
            : gespeichert.status === 'abgelehnt' ? <p className="mb-2 text-sm text-red-700">Abgelehnt.</p>
            : <p className="mb-2 text-sm text-slate-600">Noch nicht angenommen. Der Kunde kann über den Link in der Angebots-Mail annehmen; oder du setzt den Stand oben von Hand auf „angenommen“.</p>}
          {gespeichert.status === 'angenommen' && (gespeichert.annahme_notiz || gespeichert.annahme_beleg_name) && (
            <p className="mb-2 text-sm text-slate-700" data-testid="fa-annahme-info">{gespeichert.annahme_notiz ? `Notiz: ${gespeichert.annahme_notiz}` : ''}{gespeichert.annahme_notiz && gespeichert.annahme_beleg_name ? ' · ' : ''}{gespeichert.annahme_beleg_name && <a className="text-blue-700 underline" href={`/api/freie-angebote/annahme-beleg?id=${gespeichert.id}`} target="_blank" rel="noreferrer">Beleg: {gespeichert.annahme_beleg_name}</a>}</p>
          )}
          {gespeichert.antwort_notiz && <p className="mb-2 rounded bg-slate-50 px-3 py-2 text-sm">Bemerkung des Kunden: {gespeichert.antwort_notiz}</p>}
          {annahmeLink && (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-600">Link für den Kunden:</span>
              <input readOnly className="min-w-0 flex-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-xs" value={annahmeLink} onFocus={(e) => e.target.select()} aria-label="Link zur Annahme" />
              <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50" onClick={() => { void navigator.clipboard?.writeText(annahmeLink); setMeldung({ ok: true, text: 'Link kopiert.' }) }}>Kopieren</button>
            </div>
          )}
          {gespeichert.status === 'angenommen' && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {gespeichert.positionen_angebot && positionen.ok && JSON.stringify(bereinigePositionen(gespeichert.positionen_angebot)) !== JSON.stringify(positionen) && (() => {
                const v = nettoVergleich(gespeichert.positionen_angebot, positionen.positionen)
                const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
                return (
                  <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm md:col-span-3" data-testid="fa-stand-annahme">
                    <p>Die Positionen weichen vom angenommenen Angebot ab (netto bei Annahme {eur(v.angebotEur)}, jetzt {eur(v.aktuellEur)}). Das Angebots-PDF zeigt weiter den Stand bei Annahme; Auftragsbestätigung und Abrechnung nutzen die jetzigen Positionen.</p>
                    <FassungsVergleich alt={gespeichert.positionen_angebot as FreiePosition[]} neu={positionen.positionen} />
                    <button type="button" className={knopf + ' mt-2'} data-testid="fa-stand-annahme-zurueck" onClick={() => { const p = gespeichert.positionen_angebot as FreiePosition[]; setZeilen(p.map(zeileAusPosition)); setGeaendert(true); setMeldung({ ok: true, text: 'Die Positionen sind auf den Stand bei Annahme zurückgesetzt. Bitte speichern.' }) }}>Positionen auf den Stand bei Annahme zurücksetzen</button>
                  </div>
                )
              })()}
              <label className="text-sm">Bestellnummer des Kunden (falls vorhanden)<input className={feld} maxLength={80} value={bestellnummer} onChange={(e) => setBestellnummer(e.target.value)} /></label>
              <label className="text-sm">Auf-/Abschlag vor Steuer in € (optional, Abschlag mit Minus)<input className={feld} inputMode="decimal" value={aufAbVor} onChange={(e) => setAufAbVor(e.target.value)} data-testid="fa-ab-aufab-vor" /></label>
              <label className="text-sm">Auf-/Abschlag nach Steuer in € (optional)<input className={feld} inputMode="decimal" value={aufAbNach} onChange={(e) => setAufAbNach(e.target.value)} data-testid="fa-ab-aufab-nach" /></label>
              <div className="flex items-end"><button type="button" disabled={!!arbeit || !kunde} onClick={() => void erstelleAb()} className={knopf + ' w-full'} data-testid="fa-ab">Auftragsbestätigung erstellen{gespeichert.ab_nummer ? ` (${gespeichert.ab_nummer})` : ''}</button></div>
              <div className="flex items-end"><button type="button" disabled={!!arbeit || !kunde} onClick={() => void oeffneAbDialog()} className={knopf + ' w-full'} data-testid="fa-ab-mail">Auftragsbestätigung per E-Mail senden</button></div>
              <div className="flex items-end"><button type="button" disabled={!!arbeit || !kunde || !gespeichert.ab_nummer} onClick={() => void zeigeAbVorschau()} className={knopf + ' w-full'} data-testid="fa-ab-vorschau">Auftragsbestätigung ansehen (Vorschau)</button></div>
              <div className="flex items-end"><button type="button" disabled={!!arbeit || !kunde || geaendert} onClick={() => setAbrechnen(true)} className={knopf + ' w-full'} data-testid="fa-rechnung">Abrechnen / Rechnung vorbereiten</button></div>
              {!!gespeichert.rechnungen?.length && <p className="text-sm md:col-span-3" data-testid="fa-rechnungen">Erstellte Rechnungen: {gespeichert.rechnungen.map((r) => <Link key={r.id} href={`/rechnungen/${r.id}`} className="mr-2 text-blue-700 underline">{r.nummer}</Link>)}</p>}
              <p className="text-xs text-slate-500 md:col-span-3">{gespeichert.ab_erstellt_am ? `Auftragsbestätigung zuletzt erstellt am ${new Date(gespeichert.ab_erstellt_am).toLocaleDateString('de-DE')}. ` : ''}„Abrechnen“ öffnet eine Auswahl: feste Positionen sind vorausgewählt, bei Eventualpositionen (z. B. Miete) trägst du die tatsächliche Mietzeit ein. Danach öffnet sich das Rechnungsformular; Steuersatz und Steuerfall (z. B. Luxemburg) wählst und prüfst du dort.{geaendert ? ' Bitte zuerst speichern.' : ''}</p>
            </div>
          )}
        </section>
      )}

      <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4" data-testid="fa-anlage">
        <h2 className="mb-1 text-base font-semibold">Anlage zum Angebot</h2>
        <p className="mb-2 text-xs text-slate-500">Optional eine PDF ablegen, z. B. ein Angebot eines Partners oder das LV – hochladen oder aus den Dokumenten der Baustelle wählen. Sie wird beim Versand per E-Mail als zweiter Anhang mitgeschickt und hat keine Wirkung auf Positionen, Summen oder Abrechnung.</p>
        {!gespeichert ? <p className="text-sm text-slate-600">Bitte das Angebot zuerst speichern, dann kann eine Anlage abgelegt werden.</p>
          : gespeichert.anlage_name ? (
            <p className="flex flex-wrap items-center gap-3 text-sm"><span data-testid="fa-anlage-name">{gespeichert.anlage_name}</span>
              <label className={knopf + ' cursor-pointer'}>Ersetzen<input type="file" accept="application/pdf,.pdf" className="hidden" disabled={!!arbeit} onChange={(e) => { void ladeAnlageHoch(e.target.files?.[0]); e.target.value = '' }} /></label>
              <button type="button" disabled={!!arbeit} onClick={() => void zeigeBaustellenDokumente()} className={knopf} data-testid="fa-anlage-aus-baustelle">Aus Baustellen-Dokumenten</button>
              <button type="button" disabled={!!arbeit} onClick={() => void entferneAnlage()} className="text-sm text-red-600 underline" data-testid="fa-anlage-entfernen">Entfernen</button></p>
          ) : (
            <label className={knopf + ' inline-block cursor-pointer'}>PDF auswählen<input type="file" accept="application/pdf,.pdf" className="hidden" disabled={!!arbeit} data-testid="fa-anlage-datei" onChange={(e) => { void ladeAnlageHoch(e.target.files?.[0]); e.target.value = '' }} /></label>
          )}
        {gespeichert && !gespeichert.anlage_name && (
          <button type="button" disabled={!!arbeit} onClick={() => void zeigeBaustellenDokumente()} className={knopf + ' ml-2'} data-testid="fa-anlage-aus-baustelle">Aus Baustellen-Dokumenten</button>
        )}
        {gespeichert && baustellenDocs && (
          <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3" data-testid="fa-anlage-dokumente">
            {baustellenDocs.ohneBaustelle ? <p className="text-sm text-slate-600">Dem Angebot ist keine Baustelle zugeordnet. Bitte oben die Baustelle wählen und das Angebot speichern.</p>
              : baustellenDocs.liste.length === 0 ? <p className="text-sm text-slate-600">In den Dokumenten der Baustelle liegt keine PDF.</p>
              : <ul className="divide-y divide-slate-200 text-sm">{baustellenDocs.liste.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 py-1.5"><span>{d.bezeichnung ? `${d.bezeichnung} – ` : ''}{d.name}</span>
                  <button type="button" disabled={!!arbeit} onClick={() => void nimmAnlageAusDokument(d.id)} className={knopf} data-testid="fa-anlage-waehlen">Übernehmen</button></li>))}</ul>}
            <button type="button" onClick={() => setBaustellenDocs(null)} className="mt-2 text-xs text-slate-500 underline">Schließen</button>
          </div>
        )}
      </section>

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-slate-200 bg-white px-4 py-3">
        <button type="button" disabled={!!arbeit} onClick={() => void speichere()} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50" data-testid="fa-speichern">{arbeit || 'Speichern'}</button>
        <button type="button" disabled={!!arbeit} onClick={() => void zeigeVorschau()} className={knopf} data-testid="fa-vorschau">Vorschau</button>
        <button type="button" disabled={!!arbeit} onClick={() => void ladePdf()} className={knopf} data-testid="fa-pdf">Speichern und PDF herunterladen</button>
        <button type="button" disabled={!!arbeit} onClick={() => void oeffneVersand()} className="rounded-md bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d9480f] disabled:opacity-50" data-testid="fa-versand">Per E-Mail versenden …</button>
        {geaendert && <span className="text-xs text-amber-700">Ungespeicherte Änderungen</span>}
        {meldung && !meldung.ok && <span className="text-sm font-semibold text-red-700" data-testid="fa-fehler-unten">{meldung.text}</span>}
        {gespeichert && <button type="button" onClick={() => void loesche()} className="ml-auto rounded-md border border-red-200 px-3 py-2 text-sm text-red-600 hover:bg-red-50">Löschen</button>}
      </div>

      {abrechnen && gespeichert && positionen.ok && (
        <FreiesAngebotAbrechnung onClose={() => setAbrechnen(false)} angebot={{ id: gespeichert.id, nummer: gespeichert.nummer, ab_nummer: gespeichert.ab_nummer, bestellnummer: bestellnummer.trim() || null, objekt: kopf.objekt.trim() || null, project_id: kopf.projektId || null, positionen: positionen.positionen, customers: kunde ? { name: kunde.name, street: kunde.street, zip: kunde.zip, city: kunde.city } : null }} />
      )}

      {vorschau && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={vorschauArt === 'ab' ? 'Vorschau der Auftragsbestätigung' : 'Vorschau des Angebots'}>
          <div className="flex h-[92vh] w-full max-w-4xl flex-col rounded-lg bg-white shadow-xl" data-testid="fa-vorschau-dialog">
            <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-2">
              <h2 className="min-w-0 flex-1 text-base font-semibold">{vorschauArt === 'ab' ? `Vorschau Auftragsbestätigung ${gespeichert?.ab_nummer || ''}` : 'Vorschau'}{vorschauArt === 'angebot' && (geaendert || !gespeichert) ? ' (noch nicht gespeichert)' : ''}</h2>
              <button type="button" className={knopf} onClick={schliesseVorschau}>Schließen</button>
            </div>
            <iframe src={vorschau} title={vorschauArt === 'ab' ? 'Vorschau der Auftragsbestätigung' : 'Vorschau des Angebots'} className="min-h-0 w-full flex-1" />
          </div>
        </div>
      )}

      {mail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Angebot versenden">
          <div className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-lg bg-white p-4 shadow-xl" data-testid="fa-versand-dialog">
            <h2 className="mb-3 text-base font-semibold">Angebot {gespeichert?.nummer} versenden</h2>
            <AbsenderWahl zweck="angebot" className="mb-3" />
            {ansprechpartnerListe.length > 0 && (
              <label className="mb-2 block text-sm">Ansprechpartner<select className={feld} value={kontaktWahl} onChange={(e) => waehleAnsprechpartner(e.target.value)} data-testid="fa-ansprechpartner">
                <option value="">– Firma allgemein –</option>
                {ansprechpartnerListe.map((a) => <option key={a.id} value={a.id}>{a.id === 'baustelle' ? 'Baustelle: ' : ''}{[a.anrede, a.name].filter(Boolean).join(' ')}{a.email ? ` (${a.email})` : ' (ohne E-Mail)'}</option>)}
              </select><span className="block text-xs text-slate-500">Die Auswahl setzt Empfänger und Anrede der Mail; der Ansprechpartner steht auch im Angebot.</span></label>
            )}
            <label className="mb-2 block text-sm">An<input type="email" className={feld} value={mail.to} onChange={(e) => setMail({ ...mail, to: e.target.value })} /></label>
            <label className="mb-2 block text-sm">Betreff<input className={feld} maxLength={200} value={mail.betreff} onChange={(e) => setMail({ ...mail, betreff: e.target.value })} /></label>
            <label className="mb-2 block text-sm">Nachricht<textarea rows={9} className={feld} maxLength={6000} value={mail.nachricht} onChange={(e) => setMail({ ...mail, nachricht: e.target.value })} /></label>
            <div className="mb-3 rounded-md border border-slate-300 bg-slate-50 p-3 text-sm" data-testid="fa-anhaenge">
              <p className="mb-1 font-semibold">Anhänge ({1 + (gespeichert?.anlage_name && !ohneAngebotsAnlage ? 1 : 0) + anfrageAnlagen.filter((a) => !ohneAnlagen.includes(a.id)).length})</p>
              <ul className="space-y-1">
                <li>📎 {pdfName(gespeichert?.nummer || '')} <span className="text-xs text-slate-500">(das Angebot)</span></li>
                {gespeichert?.anlage_name && (
                  <li className={ohneAngebotsAnlage ? 'text-slate-400 line-through' : ''}>📎 {gespeichert.anlage_name}{' '}
                    <button type="button" className="text-xs text-red-700 underline" onClick={() => setOhneAngebotsAnlage((v) => !v)} data-testid="fa-anhang-entfernen-angebot">{ohneAngebotsAnlage ? 'Doch mitsenden' : 'Entfernen'}</button></li>
                )}
                {anfrageAnlagen.map((a) => (
                  <li key={a.id} className={ohneAnlagen.includes(a.id) ? 'text-slate-400 line-through' : ''}>📎 <a href={`/api/projekt-anlage?id=${kopf.projektId}&anlage=${a.id}`} target="_blank" rel="noopener noreferrer" className="text-[#e8590c] underline" data-testid="fa-anhang-ansehen">{a.name}</a> <span className="text-xs text-slate-500">(Anlage der Anfrage, zum Ansehen anklicken)</span>{' '}
                    <button type="button" className="text-xs text-red-700 underline" onClick={() => setOhneAnlagen((l) => l.includes(a.id) ? l.filter((x) => x !== a.id) : [...l, a.id])} data-testid="fa-anhang-entfernen">{ohneAnlagen.includes(a.id) ? 'Doch mitsenden' : 'Entfernen'}</button></li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-slate-500">Prüfe, ob jeder Anhang zum Kunden gehört. „Entfernen“ nimmt einen Anhang nur aus dieser Mail; er bleibt in der Anfrage gespeichert.</p>
            </div>
            <p className="mb-3 text-xs text-slate-500">Die Mail enthält zusätzlich einen Knopf, über den der Kunde das Angebot online ansehen und annehmen kann (gilt 60 Tage). Gesendet wird erst mit dem Klick auf „Jetzt senden“.</p>
            <div className="flex gap-3">
              <button type="button" disabled={!!arbeit} onClick={() => void sende()} className="rounded-md bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d9480f] disabled:opacity-50" data-testid="fa-senden">{arbeit || 'Jetzt senden'}</button>
              <button type="button" disabled={!!arbeit} className={knopf} onClick={() => setMail(null)}>Abbrechen</button>
            </div>
          </div>
        </div>
      )}

      {annahme && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Auftrag festhalten">
          <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-lg bg-white p-4 shadow-xl" data-testid="fa-annahme-dialog">
            <h2 className="mb-1 text-base font-semibold">Auftrag festhalten</h2>
            <p className="mb-3 text-sm text-slate-600">Wie hat der Kunde den Auftrag erteilt? Das wird beim Angebot gespeichert.</p>
            <label className="mb-2 block text-sm">Wie wurde der Auftrag erteilt?
              <select className={feld} value={annahme.art} onChange={(e) => setAnnahme({ ...annahme, art: e.target.value })} data-testid="fa-annahme-art">
                <option value="email">Per E-Mail</option><option value="telefon">Telefonisch</option><option value="persoenlich">Persönlich</option><option value="schriftlich">Schriftlich (Brief, Fax, unterschriebene Auftragsbestätigung)</option>
              </select>
            </label>
            <div className="mb-2 grid grid-cols-1 gap-2 md:grid-cols-2">
              <label className="block text-sm">Wer hat den Auftrag erteilt?{annahme.art === 'telefon' ? ' (Pflicht)' : ''}<input className={feld} maxLength={120} value={annahme.durch} onChange={(e) => setAnnahme({ ...annahme, durch: e.target.value })} data-testid="fa-annahme-durch" /></label>
              <label className="block text-sm">Datum der Auftragserteilung<input type="date" className={feld} value={annahme.datum} onChange={(e) => setAnnahme({ ...annahme, datum: e.target.value })} data-testid="fa-annahme-datum" /></label>
            </div>
            <label className="mb-2 block text-sm">Notiz (z. B. was besprochen wurde)<textarea rows={3} className={feld} maxLength={1000} value={annahme.notiz} onChange={(e) => setAnnahme({ ...annahme, notiz: e.target.value })} data-testid="fa-annahme-notiz" /></label>
            <label className="mb-3 block text-sm">{annahme.art === 'email' ? 'Auftrags-Mail ablegen (als PDF, .eml oder .msg gespeichert, höchstens 3 MB)' : 'Datei ablegen (optional, höchstens 3 MB)'}<input type="file" accept=".pdf,.eml,.msg,.png,.jpg,.jpeg,.txt" className="mt-1 block w-full text-sm" onChange={(e) => setAnnahme({ ...annahme, datei: e.target.files?.[0] ?? null })} data-testid="fa-annahme-datei" /></label>
            {kopf.projektId && <NachunternehmerBeauftragen projectId={kopf.projektId} baustelle={kopf.objekt || null} />}
            <EinplanungFelder wert={annahme.plan} onChange={(plan) => setAnnahme({ ...annahme, plan })} ohneBaustelle={!kopf.projektId} />
            <div className="flex gap-3">
              <button type="button" className="rounded-md bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={!!arbeit} onClick={() => void bestaetigeAnnahme()} data-testid="fa-annahme-ok">Als angenommen speichern</button>
              <button type="button" className="rounded-md border border-slate-300 px-4 py-2 text-sm" disabled={!!arbeit} onClick={() => setAnnahme(null)}>Abbrechen</button>
            </div>
          </div>
        </div>
      )}

      {abDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Auftragsbestätigung senden">
          <div className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-lg bg-white p-4 shadow-xl" data-testid="fa-ab-dialog">
            <h2 className="mb-1 text-base font-semibold">Auftragsbestätigung {gespeichert?.ab_nummer} an den Kunden senden</h2>
            <p className="mb-3 text-sm text-slate-600">Das Angebot ist angenommen. Die Auftragsbestätigung wird als PDF angehängt.</p>
            <label className="mb-2 block text-sm">Bestellnummer des Kunden (falls vorhanden)<input className={feld} maxLength={80} value={bestellnummer} onChange={(e) => setBestellnummer(e.target.value)} data-testid="fa-ab-bestellnr" /></label>
            <AbsenderWahl zweck="angebot" className="mb-3" />
            {ansprechpartnerListe.length > 0 && (
              <label className="mb-2 block text-sm">Ansprechpartner<select className={feld} value={abKontaktWahl} onChange={(e) => waehleAbAnsprechpartner(e.target.value)} data-testid="fa-ab-ansprechpartner">
                <option value="">– Firma allgemein (Rechnungs-E-Mail des Kunden) –</option>
                {ansprechpartnerListe.map((a) => <option key={a.id} value={a.id}>{a.id === 'baustelle' ? 'Baustelle: ' : ''}{[a.anrede, a.name].filter(Boolean).join(' ')}{a.email ? ` (${a.email})` : ' (ohne E-Mail)'}</option>)}
              </select></label>
            )}
            <label className="mb-2 block text-sm">An<input type="email" className={feld} value={abDialog.to} onChange={(e) => setAbDialog({ ...abDialog, to: e.target.value })} data-testid="fa-ab-an" /></label>
            <label className="mb-2 block text-sm">Betreff<input className={feld} maxLength={200} value={abDialog.betreff} onChange={(e) => setAbDialog({ ...abDialog, betreff: e.target.value })} /></label>
            <label className="mb-2 block text-sm">Nachricht<textarea rows={8} className={feld} maxLength={6000} value={abDialog.nachricht} onChange={(e) => setAbDialog({ ...abDialog, nachricht: e.target.value })} /></label>
            <MailDateienWahl dateien={abDateien} onChange={setAbDateien} onFehler={(t) => setMeldung(t ? { ok: false, text: t } : null)} disabled={!!arbeit} />
            <p className="mb-3 mt-2 text-xs text-slate-500">Anhang: {gespeichert?.ab_nummer ? abPdfName(gespeichert.ab_nummer) : 'Auftragsbestätigung.pdf'}. Gesendet wird erst mit „Jetzt senden“. „Später“ schließt das Fenster; die Auftragsbestätigung kannst du jederzeit unter „5. Annahme, Auftragsbestätigung und Rechnung“ senden.</p>
            <div className="flex gap-3">
              <button type="button" disabled={!!arbeit} onClick={() => void sendeAb()} className="rounded-md bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d9480f] disabled:opacity-50" data-testid="fa-ab-senden">{arbeit || 'Jetzt senden'}</button>
              <button type="button" disabled={!!arbeit} className={knopf} onClick={() => void zeigeAbVorschau()} data-testid="fa-ab-dialog-vorschau">Vorschau</button>
              <button type="button" disabled={!!arbeit} className={knopf} onClick={() => setAbDialog(null)}>Später</button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
