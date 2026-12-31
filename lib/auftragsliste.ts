// ============================================================
// SCAFFOLD OS – Auftragsliste (reine Logik, kein UI)
//
// Eine Zeile je Projekt, zusammengesetzt aus dem, was SCAFFOLD OS ohnehin speichert:
//   Status-Haken  Angebot  = ein Angebotswert ist hinterlegt
//                 Aufmaß   = Schritt 2 des Aufmaßes hat Daten
//                 Aufbau   = Beginn der Vorhaltung ist gesetzt
//                 Miete    = Vorhaltevereinbarung ist aktiv
//                 Abbau    = Abbaudatum ist gesetzt
//   VH-Beginn   = Beginn der Vorhaltung; GVH-Ende = Tag vor Beginn der kostenpflichtigen Vorhaltung (Beginn + freie Tage − 1)
//   Freimeldung = Freigabe zum Abbau (falls erfasst)
//   Werte       = Angebot netto, fakturiert netto (ohne stornierte Rechnungen, Vorhaltungsrechnungen getrennt), noch offen
// Nachträge sind hier nicht eingerechnet (siehe Auftragsstand im Kundenordner).
// ============================================================
import { nichtBeauftragtAusData, nbText, type NbGrund } from '@/lib/nicht-beauftragt'
import { leseAbgelaufenAm, leseAngebotGueltigBis } from '@/lib/angebot-haltefrist'
import { vertragsStand, vertragspruefungAusData, type VertragsStand } from '@/lib/vertragspruefung'
import { objektartAusData } from '@/lib/objektart'
import { anfrageStandAusData, anfrageStandText } from '@/lib/anfrage-stand'
import { angebotNettoAusProjekt } from '@/lib/auftragsstand'
import { PHASEN_LABEL } from '@/lib/disposition/konstanten'
import { istIso, kostenpflichtigAb, normalisiereVereinbarung, plusTage } from '@/lib/vorhaltung'

export interface ListenProjekt {
  id: string
  customer_id?: string | null
  name?: string | null
  adresse?: string | null
  status?: string | null
  /** Zeitpunkt der Archivierung (nach Schlussrechnung); leer = nicht archiviert, auch wenn die Spalte in der Datenbank fehlt */
  archiviert_am?: string | null
  /** Phase aus der Disposition (anfrage, angebot, beauftragt …); leer, wenn die Spalte in der Datenbank fehlt */
  dispo_phase?: string | null
  /** Abgabe-/Submissionstermin (nur Anfragen & Angebote); leer, wenn die Spalte in der Datenbank fehlt */
  abgabedatum?: string | null
  abgabe_uhrzeit?: string | null
  data?: unknown
  created_at?: string | null
  updated_at?: string | null
}
/** Freies Angebot (ohne Aufmaß) an einem Projekt */
export interface ListenFreiesAngebot { id: string; nummer?: string | null; project_id?: string | null; netto?: number | string | null; status?: string | null; datum?: string | null }
const FREI_RANG: Record<string, number> = { angenommen: 3, versendet: 2, entwurf: 1 }
/** Das maßgebliche freie Angebot je Projekt: angenommen vor versendet vor Entwurf, bei gleichem Stand das neueste. Abgelehnte zählen nicht. */
export function freiesAngebotJeProjekt(liste: ListenFreiesAngebot[]): Map<string, ListenFreiesAngebot> {
  const m = new Map<string, ListenFreiesAngebot>()
  for (const a of liste) {
    if (!a.project_id || !FREI_RANG[a.status || '']) continue
    const alt = m.get(a.project_id)
    const besser = !alt || FREI_RANG[a.status!] > FREI_RANG[alt.status!] || (FREI_RANG[a.status!] === FREI_RANG[alt.status!] && String(a.datum || '') > String(alt.datum || ''))
    if (besser) m.set(a.project_id, a)
  }
  return m
}
const FREI_STAND: Record<string, string> = { entwurf: 'Freies Angebot erstellt', versendet: 'Angebot versendet', angenommen: 'Angebot angenommen' }
/** Stand des Angebots einer Baustelle für die Kundenseite: zuerst der Status aus dem Aufmaß/CAD, sonst das freie Angebot; null = noch kein Angebot. */
const FREMD_STAND: Record<string, string> = { entwurf: 'Sub-Angebot erstellt', beauftragt: 'Sub-Angebot beauftragt', freigemeldet: 'Sub-Angebot freigemeldet' }
/** Stand des Angebots an einer Baustelle: eigener Angebotsstatus (Aufmaß/CAD) vor freiem Angebot vor eingelesenem Nachunternehmer-Angebot (Sub-Angebot). */
export function angebotsStand(status: string | null | undefined, frei: ListenFreiesAngebot | null | undefined, labels: Record<string, string>, fremd?: Pick<ListenFremdAngebot, 'status' | 'angebotsnummer'> | null): string | null {
  if (status) return labels[status] || status
  if (frei) {
    const text = FREI_STAND[frei.status || ''] || 'Freies Angebot'
    return frei.nummer ? `${text} (${frei.nummer})` : text
  }
  if (!fremd) return null
  const text = FREMD_STAND[fremd.status || ''] || 'Sub-Angebot'
  return fremd.angebotsnummer ? `${text} (${fremd.angebotsnummer})` : text
}
/** Angebot aus einem Nachunternehmer-Angebot (PDF des Lieferanten eingelesen, mit Aufschlag) an einem Projekt */
export interface ListenFremdAngebot { id: string; project_id?: string | null; bezeichnung?: string | null; angebotsnummer?: string | null; status?: string | null; /** Verkaufssumme netto in Euro (Positionen mit Aufschlag) */ netto?: number | null; created_at?: string | null }
/** Je Projekt das neueste Nachunternehmer-Angebot; die Summe aller Angebote des Projekts steht in `netto`. */
export function fremdAngebotJeProjekt(liste: ListenFremdAngebot[]): Map<string, ListenFremdAngebot & { anzahl: number }> {
  const m = new Map<string, ListenFremdAngebot & { anzahl: number }>()
  for (const a of liste) {
    if (!a.project_id) continue
    const alt = m.get(a.project_id)
    const neuer = !alt || String(a.created_at || '') > String(alt.created_at || '')
    m.set(a.project_id, { ...(neuer ? a : alt!), netto: runde(zahl(alt?.netto) + zahl(a.netto)), anzahl: (alt?.anzahl ?? 0) + 1 })
  }
  return m
}
export interface ListenRechnung { project_id?: string | null; status?: string | null; net_amount?: number | string | null; positions?: { art?: string }[] | null }

export interface AuftragsZeile {
  id: string
  name: string
  kunde: string
  /** Ansprechpartner aus Aufmaß Schritt 1 (leer = nicht eingetragen) */
  ansprechpartner: string
  einsatzort: string
  status: 'entwurf' | 'active' | 'completed'
  archiviert: boolean
  /** Phase aus der Disposition; '' = unbekannt */
  phase: string
  angebot: boolean
  aufmass: boolean
  aufbau: boolean
  miete: boolean
  abbau: boolean
  vhBeginn: string
  gvhEnde: string
  freimeldung: string
  abbauDatum: string
  /** Abgabetermin der Anfrage (ISO, '' = keiner) und Uhrzeit */
  abgabedatum: string
  abgabeUhrzeit: string
  /** Anfrage ohne Auftrag beendet (Grund, Notiz); leer = nicht so beendet */
  nichtBeauftragt?: { grund: NbGrund; text: string; notiz: string; am: string; wettbewerber?: string; preisabstandProzent?: number }
  /** Angebotsstatus aus dem Aufmaß (erstellt, versendet, angenommen …) und je Angebot gesetztes „Gültig bis“ (ISO, '' = keins) */
  angebotsStatus: string
  angebotGueltigBis: string
  /** Datum, an dem das Büro das Angebot als abgelaufen gekennzeichnet hat; leer = nicht gekennzeichnet */
  angebotAbgelaufenAm: string
  /** Stand der Vertragsprüfung (Checkliste an der Anfrage) */
  vertragsStand: VertragsStand
  /** Objektart (Schlüssel aus lib/objektart.ts); '' = nicht angegeben */
  objektart: string
  /** Bearbeitungsstand der Anfrage („Anfrage in Bearbeitung · Name“); leer = keiner gesetzt */
  anfrageStand?: string
  angebotNetto: number
  /** Kunde der Anfrage (für die Vorbelegung eines neuen Angebots) */
  kundeId?: string
  /** freies Angebot (ohne Aufmaß) an diesem Projekt, falls vorhanden */
  freiesAngebot?: { id: string; nummer: string; status: string }
  /** Angebot aus einem Nachunternehmer-Angebot an diesem Projekt; `kundeId` für den Sprung in die Kundenakte */
  fremdAngebot?: { id: string; bezeichnung: string; nummer: string; anzahl: number; kundeId: string }
  fakturiert: number
  vorhaltungNetto: number
  offen: number
  angelegt: string
  geaendert: string
}

const runde = (n: number) => Math.round(n * 100) / 100
const zahl = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

function dataObjekt(raw: unknown): Record<string, any> {
  if (typeof raw === 'string') { try { const o = JSON.parse(raw); return o && typeof o === 'object' ? o : {} } catch { return {} } }
  return raw && typeof raw === 'object' ? (raw as Record<string, any>) : {}
}

const hatInhalt = (v: unknown): boolean => {
  if (v == null) return false
  if (Array.isArray(v)) return v.length > 0
  if (typeof v === 'object') return Object.keys(v as object).length > 0
  return true
}

export function baueAuftragsZeilen(projekte: ListenProjekt[], rechnungen: ListenRechnung[], kranSatz = 850, freieAngebote: ListenFreiesAngebot[] = [], fremdAngebote: ListenFremdAngebot[] = []): AuftragsZeile[] {
  const frei = freiesAngebotJeProjekt(freieAngebote)
  const fremd = fremdAngebotJeProjekt(fremdAngebote)
  const nachProjekt = new Map<string, { fakt: number; vorh: number }>()
  for (const r of rechnungen) {
    if (!r.project_id || r.status === 'storniert') continue
    const s = nachProjekt.get(r.project_id) ?? { fakt: 0, vorh: 0 }
    const istVorh = Array.isArray(r.positions) && r.positions.length > 0 && r.positions.every((p) => p?.art === 'miete')
    if (istVorh) s.vorh += zahl(r.net_amount); else s.fakt += zahl(r.net_amount)
    nachProjekt.set(r.project_id, s)
  }
  return projekte.map((p): AuftragsZeile => {
    const data = dataObjekt(p.data)
    const s1 = data.step1 || data.s1 || {}
    const v = normalisiereVereinbarung(data.vorhaltung)
    const ausAufmass = runde(angebotNettoAusProjekt(data, kranSatz))
    const fa = frei.get(p.id)
    // Ohne Angebot aus dem Aufmaß gilt das freie Angebot (Pauschalen, Miete, Fremdleistungen)
    const fr = fremd.get(p.id)
    // Reihenfolge: Angebot aus dem Aufmaß, sonst freies Angebot, sonst Angebot aus dem Nachunternehmer-Angebot
    const angebotNetto = ausAufmass > 0 ? ausAufmass : fa ? runde(zahl(fa.netto)) : fr ? runde(zahl(fr.netto)) : 0
    const summen = nachProjekt.get(p.id) ?? { fakt: 0, vorh: 0 }
    const ab = v ? kostenpflichtigAb(v) : null
    const st = p.status === 'completed' ? 'completed' : p.status === 'entwurf' ? 'entwurf' : 'active'
    return {
      id: p.id,
      name: text(p.name) || 'Unbenannt',
      kunde: text(s1.name),
      ansprechpartner: text(s1.ansprechpartnerName),
      einsatzort: text(s1.adresse) || text(p.adresse),
      status: st,
      archiviert: !!p.archiviert_am,
      phase: text(p.dispo_phase),
      angebot: ausAufmass > 0 || (!!fa && fa.status !== 'entwurf') || (!!fr && zahl(fr.netto) > 0),
      aufmass: hatInhalt(data.step2) || hatInhalt(data.s2),
      aufbau: !!(v && istIso(v.beginn)),
      miete: !!(v && v.aktiv),
      abbau: !!(v && istIso(v.abbauDatum)),
      vhBeginn: v && istIso(v.beginn) ? v.beginn : '',
      gvhEnde: ab ? plusTage(ab, -1) : '',
      freimeldung: v && istIso(v.abbauFreigabe) ? v.abbauFreigabe : '',
      abbauDatum: v && istIso(v.abbauDatum) ? v.abbauDatum : '',
      abgabedatum: istIso(text(p.abgabedatum)) ? text(p.abgabedatum) : '',
      abgabeUhrzeit: text(p.abgabe_uhrzeit),
      angebotNetto,
      ...((nb) => (nb ? { nichtBeauftragt: { grund: nb.grund, text: nbText(nb), notiz: nb.notiz, am: nb.am, ...(nb.wettbewerber ? { wettbewerber: nb.wettbewerber } : {}), ...(nb.preisabstandProzent !== undefined ? { preisabstandProzent: nb.preisabstandProzent } : {}) } } : {}))(nichtBeauftragtAusData(data)),
      angebotsStatus: text(data.angebotsStatus),
      angebotGueltigBis: leseAngebotGueltigBis(data) ?? '',
      angebotAbgelaufenAm: leseAbgelaufenAm(data) ?? '',
      vertragsStand: vertragsStand(vertragspruefungAusData(data)),
      objektart: objektartAusData(data) ?? '',
      ...((st) => (st ? { anfrageStand: anfrageStandText(st) } : {}))(anfrageStandAusData(data)),
      kundeId: text(p.customer_id),
      ...(fa ? { freiesAngebot: { id: fa.id, nummer: text(fa.nummer), status: text(fa.status) } } : {}),
      ...(fr ? { fremdAngebot: { id: fr.id, bezeichnung: text(fr.bezeichnung), nummer: text(fr.angebotsnummer), anzahl: fr.anzahl, kundeId: text(p.customer_id) } } : {}),
      fakturiert: runde(summen.fakt),
      vorhaltungNetto: runde(summen.vorh),
      offen: angebotNetto > 0 ? Math.max(0, runde(angebotNetto - summen.fakt)) : 0,
      angelegt: text(p.created_at).slice(0, 10),
      geaendert: text(p.updated_at || p.created_at).slice(0, 10),
    }
  })
}

export interface ListenFilter {
  suche: string
  status: 'alle' | 'entwurf' | 'active' | 'completed'
  /** anfragen = Anfrage/Angebot (noch nicht bestätigt), auftraege = ab „Beauftragt“ (und ohne Phasenangabe) */
  phase: 'alle' | 'anfragen' | 'auftraege'
  /** ohne = Archiv ausblenden (Standard), nur = nur Archiv, alle = beides */
  archiv: 'ohne' | 'nur' | 'alle'
  /** nur Zeilen mit diesem Haken (leer = egal) */
  hakenAn: ('angebot' | 'aufmass' | 'aufbau' | 'miete' | 'abbau')[]
  /** nur Zeilen ohne diesen Haken */
  hakenAus: ('angebot' | 'aufmass' | 'aufbau' | 'miete' | 'abbau')[]
}
export const LEERER_FILTER: ListenFilter = { suche: '', status: 'alle', phase: 'alle', archiv: 'ohne', hakenAn: [], hakenAus: [] }

/** projekte = bestätigte Aufträge (Standard der Projektliste), anfragen = Anfragen & Angebote (eigene Seite, Phase fest) */
export type ListenModus = 'projekte' | 'anfragen'
export const startFilterFuer = (modus: ListenModus): ListenFilter => ({ ...LEERER_FILTER, phase: modus === 'anfragen' ? 'anfragen' : 'auftraege' })

/** Noch nicht vom Kunden bestätigt: Phase Anfrage oder Angebot. Ohne Phasenangabe gilt die Zeile wie bisher als Auftrag. */
export const istAnfragePhase = (phase: string): boolean => phase === 'anfrage' || phase === 'angebot'

export function filtereZeilen(z: AuftragsZeile[], f: ListenFilter): AuftragsZeile[] {
  const q = f.suche.trim().toLowerCase()
  return z.filter((x) => {
    if (f.archiv === 'ohne' && x.archiviert) return false
    if (f.archiv === 'nur' && !x.archiviert) return false
    if (f.status !== 'alle' && x.status !== f.status) return false
    if (f.phase !== 'alle' && istAnfragePhase(x.phase) !== (f.phase === 'anfragen')) return false
    if (f.hakenAn.some((h) => !x[h])) return false
    if (f.hakenAus.some((h) => x[h])) return false
    if (q && ![x.name, x.kunde, x.einsatzort].some((t) => t.toLowerCase().includes(q))) return false
    return true
  })
}

export type SortSchluessel = keyof Pick<AuftragsZeile, 'name' | 'kunde' | 'einsatzort' | 'abgabedatum' | 'vhBeginn' | 'gvhEnde' | 'angebotNetto' | 'fakturiert' | 'offen' | 'angelegt' | 'geaendert'>

/** Sortiert stabil; leere Werte stehen immer am Ende, egal in welcher Richtung. */
export function sortiereZeilen(z: AuftragsZeile[], key: SortSchluessel, aufsteigend: boolean): AuftragsZeile[] {
  const leer = (v: unknown) => v === '' || v == null
  return z.map((x, i) => ({ x, i })).sort((a, b) => {
    const va = a.x[key], vb = b.x[key]
    if (leer(va) && leer(vb)) return a.i - b.i
    if (leer(va)) return 1
    if (leer(vb)) return -1
    const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'de', { numeric: true, sensitivity: 'base' })
    return c !== 0 ? (aufsteigend ? c : -c) : a.i - b.i
  }).map((e) => e.x)
}

export interface ListenSummen { anzahl: number; angebotNetto: number; fakturiert: number; vorhaltungNetto: number; offen: number }
export function summiereListe(z: AuftragsZeile[]): ListenSummen {
  const s = z.reduce((a, x) => ({ anzahl: a.anzahl + 1, angebotNetto: a.angebotNetto + x.angebotNetto, fakturiert: a.fakturiert + x.fakturiert, vorhaltungNetto: a.vorhaltungNetto + x.vorhaltungNetto, offen: a.offen + x.offen }), { anzahl: 0, angebotNetto: 0, fakturiert: 0, vorhaltungNetto: 0, offen: 0 })
  return { anzahl: s.anzahl, angebotNetto: runde(s.angebotNetto), fakturiert: runde(s.fakturiert), vorhaltungNetto: runde(s.vorhaltungNetto), offen: runde(s.offen) }
}

/** CSV für Excel (Semikolon, deutsche Zahlen, mit BOM beim Speichern). */
export function zeilenAlsCsv(z: AuftragsZeile[]): string {
  const de = (n: number) => n.toFixed(2).replace('.', ',')
  const dat = (iso: string) => (iso ? iso.split('-').reverse().join('.') : '')
  const feld = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const kopf = ['Bezeichnung', 'Kunde', 'Einsatzort', 'Status', 'Phase', 'Angebot', 'Aufmaß', 'Aufbau', 'Miete', 'Abbau', 'VH-Beginn', 'GVH-Ende', 'Freimeldung', 'Angebot netto', 'Fakturiert netto', 'Vorhaltung netto', 'Offen netto']
  const ja = (b: boolean) => (b ? 'ja' : '')
  const phaseText = (p: string) => PHASEN_LABEL[p] ?? p
  const stText = { entwurf: 'Entwurf', active: 'Aktiv', completed: 'Abgeschlossen' } as const
  const zeilen = z.map((x) => [x.name, x.kunde, x.einsatzort, stText[x.status], phaseText(x.phase), ja(x.angebot), ja(x.aufmass), ja(x.aufbau), ja(x.miete), ja(x.abbau), dat(x.vhBeginn), dat(x.gvhEnde), dat(x.freimeldung), de(x.angebotNetto), de(x.fakturiert), de(x.vorhaltungNetto), de(x.offen)].map(feld).join(';'))
  return [kopf.join(';'), ...zeilen].join('\r\n')
}


/** Text der Sicherheitsabfrage vor dem Löschen mehrerer Projekte; warnt besonders bei Angebot oder Rechnung. */
export function loeschBestaetigung(ziel: Pick<AuftragsZeile, 'name' | 'angebotNetto' | 'fakturiert'>[]): string {
  const namen = ziel.slice(0, 8).map((z) => `• ${z.name || 'Ohne Bezeichnung'}`).join('\n') + (ziel.length > 8 ? `\n… und ${ziel.length - 8} weitere` : '')
  const mitGeld = ziel.filter((z) => z.angebotNetto > 0 || z.fakturiert > 0).length
  const warnung = mitGeld > 0 ? `\n\nAchtung: ${mitGeld} davon ${mitGeld === 1 ? 'hat' : 'haben'} ein Angebot oder eine Rechnung.` : ''
  return `${ziel.length === 1 ? 'Dieses Projekt wirklich löschen?' : `Diese ${ziel.length} Projekte wirklich löschen?`}\n\n${namen}${warnung}\n\nDas kann nicht rückgängig gemacht werden. Verknüpfte Projekte (z. B. mit Touren, Zeiten) werden von der Datenbank abgelehnt und bleiben stehen.`
}
