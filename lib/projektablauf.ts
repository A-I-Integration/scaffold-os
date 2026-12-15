// ============================================================
// SCAFFOLD OS – Projektablauf: die sechs Arbeitsschritte eines Projekts in der Reihenfolge des Büros
// (Anfrage → Aufmaß → Angebot → Auftrag → Aufbau → Abrechnung) samt dem nächsten sinnvollen Schritt.
// Reine Auswertung vorhandener Daten: Projektdaten, Phase der Disposition, freies Angebot, Rechnungen. Es wird nichts gespeichert.
// ============================================================
import { cockpitAus } from '@/lib/aufmass-cockpit'
import { normalisiereVereinbarung, istIso } from '@/lib/vorhaltung'
import { PHASEN } from '@/lib/disposition/konstanten'
import { leseZeilen, pruefeZeilen } from '@/lib/schnellaufmass'
import { leseLadeliste } from '@/lib/ladeliste'
import { leseAbRuecklauf, AB_STAND_TEXT, type AbStand } from '@/lib/ab-ruecklauf'
import { leseAngebotVersand } from '@/lib/angebot-versand'

export { AB_STAND_TEXT }
export const ABLAUF_SCHRITTE = ['Anfrage', 'Aufmaß', 'Angebot', 'Auftrag', 'Aufbau', 'Abrechnung'] as const

export interface AblaufEingabe {
  projektId: string
  name?: unknown
  adresse?: unknown
  data?: unknown
  /** Phase aus der Disposition (anfrage, angebot, beauftragt …) */
  dispoPhase?: string | null
  customerId?: string | null
  /** maßgebliches freies Angebot (ohne Aufmaß) an diesem Projekt */
  freiesAngebot?: { id: string; nummer?: string; status: string; /** Auftragsbestätigung schon erstellt */ abErstellt?: boolean } | null
  /** Angebot aus einem Nachunternehmer-Angebot (PDF des Lieferanten mit Aufschlag); der Versand an den Kunden wird dort nicht erfasst */
  fremdAngebot?: { status: string; nummer?: string } | null
  /** Anzahl nicht stornierter Rechnungen zu diesem Projekt */
  rechnungen?: number
  /** heutiges Datum JJJJ-MM-TT (für Tests einstellbar) */
  heute?: string
}
export interface AblaufSchritt { nr: number; name: string; fertig: boolean; stand: string }
export type AblaufAktion =
  | { art: 'link'; text: string; href: string }
  /** Auftrag erteilen: setzt das freie Angebot auf „angenommen“ (falls vorhanden) und das Projekt auf „Beauftragt“ */
  | { art: 'beauftragen'; text: string }
  /** Stand von Hand festhalten: setzt die Phase des Projekts (z. B. „Angebot“, wenn das Angebot beim Kunden ist und der Versand nicht erfasst wird) */
  | { art: 'phase'; phase: 'angebot'; text: string }
  /** Auftragsbestätigung zum angenommenen Angebot aus dem Aufmaß erstellen (PDF, im Projekt vermerkt) */
  | { art: 'ab'; text: string }
  /** Rücklauf der Auftragsbestätigung eintragen (beim Kunden / unterschrieben zurück) */
  | { art: 'abRuecklauf'; stand: Exclude<AbStand, 'erstellt'>; text: string }
export interface Ablauf {
  schritte: AblaufSchritt[]
  /** Sprungziel je Schritt (Index 0 = Schritt 1) */
  links: string[]
  /** erster offener Schritt; null = alles erledigt */
  naechster: AblaufSchritt | null
  /** was jetzt zu tun ist (zum nächsten Schritt), die wichtigste Aktion zuerst */
  aktionen: AblaufAktion[]
}

const obj = (v: unknown): Record<string, unknown> => {
  if (typeof v === 'string') { try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : {} } catch { return {} } }
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
}
const phaseAb = (phase: string | null | undefined, ab: (typeof PHASEN)[number]) => {
  const i = (PHASEN as readonly string[]).indexOf(phase || '')
  return i >= 0 && i >= (PHASEN as readonly string[]).indexOf(ab)
}

export function projektAblauf(e: AblaufEingabe): Ablauf {
  const d = obj(e.data)
  const c = cockpitAus({ name: e.name, adresse: e.adresse, data: d })
  const fa = e.freiesAngebot && e.freiesAngebot.status !== 'abgelehnt' ? e.freiesAngebot : null
  const status = typeof d.angebotsStatus === 'string' ? d.angebotsStatus : ''
  // Auftragsbestätigung zum Aufmaß-Angebot schon erstellt (projects.data.abErstelltAm, siehe /api/auftragsbestaetigung)
  const abErstellt = typeof d.abErstelltAm === 'string' && d.abErstelltAm.length > 0
  const abStand = leseAbRuecklauf(d)
  const datumDe = (iso?: string) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '')
  const v = normalisiereVereinbarung(d.vorhaltung)
  const rechnungen = e.rechnungen ?? 0

  const anfrage = c.schritte[0].fertig
  const masseErfasst = c.fassaden.length > 0 && c.erfasst === c.fassaden.length
  // Aufmaß als Positionsliste: vollständig, sobald jede Zeile Text und Menge hat
  const liste = leseZeilen(d.schnellaufmass)
  const listeFertig = liste.length > 0 && pruefeZeilen(liste) === ''
  const fr = e.fremdAngebot ?? null
  // Ist der Nachunternehmer beauftragt oder freigemeldet, hat der Kunde das Angebot angenommen
  const frBeauftragt = !!fr && (fr.status === 'beauftragt' || fr.status === 'freigemeldet')
  const aufmass = masseErfasst || listeFertig || !!fa || !!fr
  const angebotRaus = ['versendet', 'gelesen', 'korrektur', 'angenommen'].includes(status) || (!!fa && fa.status !== 'entwurf') || frBeauftragt || (!!fr && phaseAb(e.dispoPhase, 'angebot'))
  const beauftragt = status === 'angenommen' || fa?.status === 'angenommen' || frBeauftragt || phaseAb(e.dispoPhase, 'beauftragt')
  const heute = e.heute || new Date().toISOString().slice(0, 10)
  // Der Beginn der Vorhaltung kann vorab eingetragen sein: aufgebaut ist erst ab diesem Tag
  const steht = !!(v && istIso(v.beginn) && v.beginn <= heute)
  const aufgebaut = steht || phaseAb(e.dispoPhase, 'standzeit')
  const abgerechnet = e.dispoPhase === 'abgerechnet'

  const angebotVersand = leseAngebotVersand(d)
  const schritt = (nr: number, fertig: boolean, stand: string): AblaufSchritt => ({ nr, name: ABLAUF_SCHRITTE[nr - 1], fertig, stand })
  const schritte: AblaufSchritt[] = [
    schritt(1, anfrage, c.schritte[0].stand),
    schritt(2, aufmass, masseErfasst ? c.schritte[1].stand : listeFertig ? `${liste.length} ${liste.length === 1 ? 'Position' : 'Positionen'} erfasst` : fa ? 'Ohne Aufmaß: freies Angebot' : fr ? 'Ohne Aufmaß: Angebot aus Nachunternehmer-Angebot' : liste.length ? 'Positionsliste unvollständig' : c.schritte[1].stand),
    schritt(3, angebotRaus, angebotRaus ? (fa && !status ? `Angebot ${fa.nummer || ''} ${fa.status}`.replace(/\s+/g, ' ').trim() : (status === 'versendet' && angebotVersand ? `Angebot versendet am ${datumDe(angebotVersand.am)}` : `Angebot ${status || 'versendet'}`)) : status === 'erstellt' || fa ? 'Angebot erstellt, noch nicht versendet' : fr ? 'Angebot erstellt, Versand nicht erfasst' : 'Noch kein Angebot'),
    schritt(4, beauftragt, beauftragt ? (abStand?.stand === 'unterschrieben' ? `Auftrag erteilt, AB zurück ${datumDe(abStand.unterschriebenAm)}` : abStand?.stand === 'versendet' ? 'Auftrag erteilt, AB beim Kunden' : abStand ? 'Auftrag erteilt, AB erstellt' : 'Auftrag erteilt') : 'Wartet auf die Zusage des Kunden'),
    schritt(5, aufgebaut, aufgebaut ? (steht && v ? `Gerüst steht seit ${v.beginn.slice(8, 10)}.${v.beginn.slice(5, 7)}.${v.beginn.slice(0, 4)}` : 'Gerüst steht') : 'Noch nicht aufgebaut'),
    schritt(6, abgerechnet, abgerechnet ? 'Abgerechnet' : rechnungen > 0 ? `${rechnungen} ${rechnungen === 1 ? 'Rechnung' : 'Rechnungen'} erstellt` : 'Noch keine Rechnung'),
  ]
  const naechster = schritte.find((s) => !s.fertig) ?? null
  // Stückliste aus der Materialberechnung (dieselben Stellen wie im Materialmanager)
  const ki = (o: unknown) => { const l = obj(obj(o).kiResult).materialList ?? obj(obj(o).ki_result).materialList; return Array.isArray(l) && l.length > 0 }
  const hatBerechnung = ki(d.step4) || ki(d)
  const hatMaterial = hatBerechnung || leseLadeliste(d.ladeliste).length > 0
  // Angebot aus dem Aufmaß liegt berechnet vor (projects.data.kiResult)
  const hatAngebot = !!d.kiResult && typeof d.kiResult === 'object'

  const id = e.projektId
  // Freies Angebot (z. B. 1 psch.) bleibt beim Projekt: Kunde und Baustelle sind dort schon vorbelegt
  const freiesAngebotNeu = `/freies-angebot/neu?projekt=${id}${e.customerId ? `&kunde=${e.customerId}` : ''}`
  const zuNachunternehmer: AblaufAktion | null = fr && !fa && !status && e.customerId ? { art: 'link', text: `Angebot ${fr.nummer || ''} öffnen (Nachunternehmer-Angebote)`.replace(/\s+/g, ' '), href: `/kunden/${e.customerId}?baustelle=${id}&tab=subangebote` } : null
  const zumAngebot: AblaufAktion = zuNachunternehmer ?? (fa && !status
    ? { art: 'link', text: `Angebot ${fa.nummer || ''} öffnen`.replace(/\s+/g, ' '), href: `/freies-angebot/${fa.id}` }
    // Angebot aus dem Aufmaß: berechnet → Block „Angebot“ im Projekt (ansehen, PDF, versenden); ohne Berechnung → Schritt 6
    : hatAngebot ? { art: 'link', text: 'Zum Angebot', href: '#cockpit-angebot' } : { art: 'link', text: 'Angebot berechnen', href: `/aufmass/schritt6?id=${id}` })
  // Abrechnung im Projekt (Block „Abrechnung“ im Cockpit); die Kundenseite bleibt als zweiter Weg
  const faktura: AblaufAktion = { art: 'link', text: 'Rechnung schreiben (Abschlag oder Schluss)', href: '#cockpit-abrechnung' }
  const fakturaKunde: AblaufAktion | null = e.customerId ? { art: 'link', text: 'Faktura beim Kunden öffnen', href: `/kunden/${e.customerId}?baustelle=${id}&tab=rechnungen` } : null
  let aktionen: AblaufAktion[] = []
  switch (naechster?.nr) {
    case 1: aktionen = [{ art: 'link', text: 'Kunde und Baustelle eintragen', href: `/aufmass/schritt1?id=${id}` }]; break
    case 2: aktionen = [{ art: 'link', text: 'Aufmaß erfassen', href: '#cockpit-aufmass' }, { art: 'link', text: 'Ohne Aufmaß: Angebot frei schreiben (z. B. 1 psch.)', href: freiesAngebotNeu }]; break
    case 3: aktionen = zuNachunternehmer ? [zuNachunternehmer, { art: 'phase', phase: 'angebot', text: 'Angebot ist beim Kunden: als versendet eintragen' }] : listeFertig && !fa && !status ? [{ art: 'link', text: 'Angebot aus der Positionsliste erstellen', href: '#cockpit-aufmass' }, zumAngebot] : [zumAngebot, ...(hatAngebot && status === 'erstellt' ? [{ art: 'link', text: 'Angebot ist schon beim Kunden: als versendet eintragen', href: '#cockpit-angebot' } as AblaufAktion] : [])]; break
    // Angebot aus dem Aufmaß: die Annahme wird im Block „Angebot“ gesetzt; der Server löst Lager-Reservierung und Transport aus
    case 4: aktionen = (fa || fr) && !status ? [{ art: 'beauftragen', text: 'Kunde hat angenommen: Auftrag erteilen' }, zumAngebot] : [{ art: 'link', text: 'Kunde hat angenommen: Auftrag im Angebot erteilen', href: hatAngebot ? '#cockpit-angebot' : `/aufmass/schritt6?id=${id}` }]; break
    case 5: aktionen = [
      ...(fa && fa.status === 'angenommen' && !fa.abErstellt ? [{ art: 'link', text: 'Auftragsbestätigung erstellen', href: `/freies-angebot/${fa.id}` } as AblaufAktion] : []),
      // Angebot aus dem Aufmaß angenommen: die Auftragsbestätigung entsteht hier im Projekt, nicht auf der Kundenseite
      ...(status === 'angenommen' && !abErstellt ? [{ art: 'ab', text: 'Auftragsbestätigung erstellen' } as AblaufAktion] : []),
      // Material bleibt im Projekt: berechnete Stückliste im Block „Material für das Lager“, sonst die Ladeliste von Hand
      hatBerechnung ? { art: 'link', text: 'Materialliste für das Lager (Verladeliste)', href: '#cockpit-material' } : hatMaterial ? { art: 'link', text: 'Ladeliste für das Lager (Verladeliste)', href: '#cockpit-ladeliste' } : { art: 'link', text: 'Ladeliste für das Lager schreiben', href: '#cockpit-ladeliste' },
      { art: 'link', text: 'Aufbau einplanen (Disposition)', href: '/disposition?bereich=baustellen' },
    ]; break
    case 6: aktionen = fakturaKunde ? [faktura, fakturaKunde] : [faktura]; break
    default: aktionen = fakturaKunde ? [faktura, fakturaKunde] : [faktura]
  }
  // Rücklauf der Auftragsbestätigung gilt unabhängig vom nächsten Schritt, solange die unterschriebene AB nicht zurück ist
  if (status === 'angenommen' && abStand && abStand.stand !== 'unterschrieben') {
    if (abStand.stand === 'erstellt') aktionen = [...aktionen, { art: 'abRuecklauf', stand: 'versendet', text: 'Auftragsbestätigung ist beim Kunden: als versendet eintragen' }]
    aktionen = [...aktionen, { art: 'abRuecklauf', stand: 'unterschrieben', text: 'Unterschriebene Auftragsbestätigung ist zurück' }]
  }
  const links = [`/aufmass/schritt1?id=${id}`, '#cockpit-aufmass', zumAngebot.art === 'link' ? zumAngebot.href : '', zumAngebot.art === 'link' ? zumAngebot.href : '', '/disposition?bereich=baustellen', faktura.href]
  return { schritte, links, naechster, aktionen }
}
