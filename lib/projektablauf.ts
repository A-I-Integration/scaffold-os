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
  const v = normalisiereVereinbarung(d.vorhaltung)
  const rechnungen = e.rechnungen ?? 0

  const anfrage = c.schritte[0].fertig
  const masseErfasst = c.fassaden.length > 0 && c.erfasst === c.fassaden.length
  // Aufmaß als Positionsliste: vollständig, sobald jede Zeile Text und Menge hat
  const liste = leseZeilen(d.schnellaufmass)
  const listeFertig = liste.length > 0 && pruefeZeilen(liste) === ''
  const aufmass = masseErfasst || listeFertig || !!fa
  const angebotRaus = ['versendet', 'gelesen', 'korrektur', 'angenommen'].includes(status) || (!!fa && fa.status !== 'entwurf')
  const beauftragt = status === 'angenommen' || fa?.status === 'angenommen' || phaseAb(e.dispoPhase, 'beauftragt')
  const heute = e.heute || new Date().toISOString().slice(0, 10)
  // Der Beginn der Vorhaltung kann vorab eingetragen sein: aufgebaut ist erst ab diesem Tag
  const steht = !!(v && istIso(v.beginn) && v.beginn <= heute)
  const aufgebaut = steht || phaseAb(e.dispoPhase, 'standzeit')
  const abgerechnet = e.dispoPhase === 'abgerechnet'

  const schritt = (nr: number, fertig: boolean, stand: string): AblaufSchritt => ({ nr, name: ABLAUF_SCHRITTE[nr - 1], fertig, stand })
  const schritte: AblaufSchritt[] = [
    schritt(1, anfrage, c.schritte[0].stand),
    schritt(2, aufmass, masseErfasst ? c.schritte[1].stand : listeFertig ? `${liste.length} ${liste.length === 1 ? 'Position' : 'Positionen'} erfasst` : fa ? 'Ohne Aufmaß: freies Angebot' : liste.length ? 'Positionsliste unvollständig' : c.schritte[1].stand),
    schritt(3, angebotRaus, angebotRaus ? (fa && !status ? `Angebot ${fa.nummer || ''} ${fa.status}`.replace(/\s+/g, ' ').trim() : `Angebot ${status || 'versendet'}`) : status === 'erstellt' || fa ? 'Angebot erstellt, noch nicht versendet' : 'Noch kein Angebot'),
    schritt(4, beauftragt, beauftragt ? 'Auftrag erteilt' : 'Wartet auf die Zusage des Kunden'),
    schritt(5, aufgebaut, aufgebaut ? (steht && v ? `Gerüst steht seit ${v.beginn.slice(8, 10)}.${v.beginn.slice(5, 7)}.${v.beginn.slice(0, 4)}` : 'Gerüst steht') : 'Noch nicht aufgebaut'),
    schritt(6, abgerechnet, abgerechnet ? 'Abgerechnet' : rechnungen > 0 ? `${rechnungen} ${rechnungen === 1 ? 'Rechnung' : 'Rechnungen'} erstellt` : 'Noch keine Rechnung'),
  ]
  const naechster = schritte.find((s) => !s.fertig) ?? null
  // Stückliste aus der Materialberechnung (dieselben Stellen wie im Materialmanager)
  const ki = (o: unknown) => { const l = obj(obj(o).kiResult).materialList ?? obj(obj(o).ki_result).materialList; return Array.isArray(l) && l.length > 0 }
  const hatMaterial = ki(d.step4) || ki(d) || leseLadeliste(d.ladeliste).length > 0

  const id = e.projektId
  const zumAngebot: AblaufAktion = fa && !status
    ? { art: 'link', text: `Angebot ${fa.nummer || ''} öffnen`.replace(/\s+/g, ' '), href: `/freies-angebot/${fa.id}` }
    : { art: 'link', text: 'Zum Angebot', href: `/aufmass/schritt6?id=${id}` }
  const faktura: AblaufAktion = e.customerId
    ? { art: 'link', text: 'Rechnung schreiben (Abschlag oder Schluss)', href: `/kunden/${e.customerId}?baustelle=${id}&tab=rechnungen` }
    : { art: 'link', text: 'Rechnungen', href: '/rechnungen' }
  let aktionen: AblaufAktion[] = []
  switch (naechster?.nr) {
    case 1: aktionen = [{ art: 'link', text: 'Kunde und Baustelle eintragen', href: `/aufmass/schritt1?id=${id}` }]; break
    case 2: aktionen = [{ art: 'link', text: 'Aufmaß erfassen', href: '#cockpit-aufmass' }, { art: 'link', text: 'Ohne Aufmaß: Angebot frei schreiben (z. B. 1 psch.)', href: '/freies-angebot/neu' }]; break
    case 3: aktionen = listeFertig && !fa && !status ? [{ art: 'link', text: 'Angebot aus der Positionsliste erstellen', href: '#cockpit-aufmass' }, zumAngebot] : [zumAngebot]; break
    // Angebot aus dem Aufmaß: die Annahme wird im Angebot gesetzt, weil dort Lager-Reservierung und Transport mit ausgelöst werden
    case 4: aktionen = fa && !status ? [{ art: 'beauftragen', text: 'Kunde hat angenommen: Auftrag erteilen' }, zumAngebot] : [{ art: 'link', text: 'Kunde hat angenommen: im Angebot auf „angenommen“ setzen', href: `/aufmass/schritt6?id=${id}` }]; break
    case 5: aktionen = [
      ...(fa && fa.status === 'angenommen' && !fa.abErstellt ? [{ art: 'link', text: 'Auftragsbestätigung erstellen', href: `/freies-angebot/${fa.id}` } as AblaufAktion] : []),
      hatMaterial ? { art: 'link', text: 'Materialliste für das Lager (Verladeliste)', href: `/materialmanager?projekt=${id}` } : { art: 'link', text: 'Ladeliste für das Lager schreiben', href: '#cockpit-ladeliste' },
      { art: 'link', text: 'Aufbau einplanen (Disposition)', href: '/disposition?bereich=baustellen' },
    ]; break
    case 6: aktionen = [faktura]; break
    default: aktionen = [faktura]
  }
  const links = [`/aufmass/schritt1?id=${id}`, '#cockpit-aufmass', zumAngebot.art === 'link' ? zumAngebot.href : '', zumAngebot.art === 'link' ? zumAngebot.href : '', '/disposition?bereich=baustellen', faktura.art === 'link' ? faktura.href : '']
  return { schritte, links, naechster, aktionen }
}
