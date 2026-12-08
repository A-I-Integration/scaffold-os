// ============================================================
// SCAFFOLD OS – Monatsabrechnung: Übersicht „Rechnungen, die noch geschrieben werden müssen" und Umsatz-Cockpit (reine Logik)
//
// 1. Miete (Vorhaltung): je Auftrag mit aktiver Vorhalte-Vereinbarung der bis Monatsende abrechenbare Zeitraum,
//    berechnet mit derselben Logik wie die Vorhaltungs-Abrechnung am Auftrag (faelligeVorhaltung).
// 2. Gerüst gestellt, noch keine Rechnung: aktiver Auftrag, dessen Beginn erreicht ist und zu dem es noch keine Rechnung gibt
//    (reine Vorhaltungsrechnungen zählen nicht). Dazu, was für die Rechnung noch fehlt (Angebot, Aufmaß, offene Regieberichte, Kunde).
// 3. Cockpit: im Monat fakturierter Netto-Umsatz, fällige Miete und noch nicht abgerechnete Angebotswerte.
// ============================================================
import { faelligeVorhaltung, normalisiereVereinbarung, normalisierePerioden, vorhaltungStand, istIso, type VorhaltungPosition } from '@/lib/vorhaltung'
import { angebotNettoAusProjekt } from '@/lib/auftragsstand'

const runde = (n: number) => Math.round(n * 100) / 100
const zahl = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
function dataObjekt(raw: unknown): Record<string, any> {
  if (typeof raw === 'string') { try { const o = JSON.parse(raw); return o && typeof o === 'object' ? o : {} } catch { return {} } }
  return raw && typeof raw === 'object' ? (raw as Record<string, any>) : {}
}

export interface MonatsProjekt { id: string; name?: string | null; adresse?: string | null; status?: string | null; data?: unknown; customer_id?: string | null }
export interface MonatsRechnung { project_id?: string | null; status?: string | null; invoice_type?: string | null; invoice_date?: string | null; net_amount?: number | string | null; positions?: { art?: string }[] | null }

/** Monat (YYYY-MM), erster und letzter Tag zu einem Datum. */
export function monatsGrenzen(heute: string): { monat: string; erster: string; letzter: string } {
  const [j, m] = heute.split('-').map(Number)
  const letzterTag = new Date(Date.UTC(j, m, 0)).getUTCDate()
  const mm = String(m).padStart(2, '0')
  return { monat: `${j}-${mm}`, erster: `${j}-${mm}-01`, letzter: `${j}-${mm}-${String(letzterTag).padStart(2, '0')}` }
}

/** Stichtag, bis zu dem die Vorhaltung abgerechnet werden soll: nie vor heute, nie nach dem Ende des laufenden Monats. */
export function gueltigerStichtag(stichtag: unknown, heute: string): string {
  if (!istIso(stichtag)) return heute
  return stichtag >= heute && stichtag <= monatsGrenzen(heute).letzter ? stichtag : heute
}

const istVorhaltungsRechnung = (r: MonatsRechnung) => Array.isArray(r.positions) && r.positions.length > 0 && r.positions.every((p) => p?.art === 'miete')
const zaehlt = (r: MonatsRechnung) => r.status !== 'storniert'

export interface MietVorschlag {
  projectId: string; name: string; kunde: string; adresse: string; von: string; bis: string; intervalle: number; netto: number
  positionen: VorhaltungPosition[]; stand: string; stichtag: string
}
export function baueMietVorschlaege(projekte: MonatsProjekt[], heute: string): MietVorschlag[] {
  const { letzter } = monatsGrenzen(heute)
  const liste: MietVorschlag[] = []
  for (const p of projekte) {
    if (p.status === 'completed' || p.status === 'entwurf') continue
    const data = dataObjekt(p.data)
    const v = normalisiereVereinbarung(data.vorhaltung)
    if (!v || !v.aktiv) continue
    const perioden = normalisierePerioden(data.vorhaltePerioden)
    const f = faelligeVorhaltung(v, perioden, letzter)
    if (!f || f.netto <= 0) continue
    liste.push({ projectId: p.id, name: text(p.name) || 'Unbenannt', kunde: text((data.step1 || data.s1 || {}).name), adresse: text(p.adresse), von: f.von, bis: f.bis, intervalle: f.intervalle.length, netto: f.netto, positionen: f.positionen, stand: vorhaltungStand(v, perioden), stichtag: letzter })
  }
  return liste.sort((a, b) => a.kunde.localeCompare(b.kunde, 'de') || a.name.localeCompare(b.name, 'de'))
}

export interface OhneRechnung { projectId: string; name: string; kunde: string; beginn: string; angebotNetto: number; fehlt: string[]; /** Kunde der Baustelle, für den Sprung in den Kundenordner */ customerId?: string | null }
/** Aktive Aufträge, deren Gerüst steht (Beginn erreicht), aber noch ohne (nicht stornierte) Rechnung außer reiner Vorhaltung. */
export function baueOhneRechnung(projekte: MonatsProjekt[], rechnungen: MonatsRechnung[], offeneRegie: Map<string, number>, heute: string, kranSatz = 850, offeneGenehmigungen: Map<string, number> = new Map()): OhneRechnung[] {
  const mitRechnung = new Set(rechnungen.filter((r) => r.project_id && zaehlt(r) && r.invoice_type !== 'gutschrift' && !istVorhaltungsRechnung(r)).map((r) => r.project_id as string))
  const liste: OhneRechnung[] = []
  for (const p of projekte) {
    if (p.status === 'completed' || p.status === 'entwurf' || mitRechnung.has(p.id)) continue
    const data = dataObjekt(p.data)
    const s1 = data.step1 || data.s1 || {}
    const v = normalisiereVereinbarung(data.vorhaltung)
    const kandidaten = [s1.projektbeginn, v?.beginn].filter(istIso)
    if (kandidaten.length === 0) continue
    const beginn = kandidaten.sort()[0]
    if (beginn > heute) continue
    const angebotNetto = runde(angebotNettoAusProjekt(data, kranSatz))
    const hatInhalt = (x: unknown) => x != null && (Array.isArray(x) ? x.length > 0 : typeof x === 'object' ? Object.keys(x as object).length > 0 : true)
    const fehlt: string[] = []
    if (angebotNetto <= 0) fehlt.push('Angebot')
    if (!hatInhalt(data.step2) && !hatInhalt(data.s2)) fehlt.push('Aufmaß')
    if (!p.customer_id && !text(s1.name)) fehlt.push('Kunde')
    const regie = offeneRegie.get(p.id) || 0
    if (regie > 0) fehlt.push(`${regie} Regiebericht${regie === 1 ? '' : 'e'} noch nicht abgerechnet`)
    const gen = offeneGenehmigungen.get(p.id) || 0
    if (gen > 0) fehlt.push(`${gen} Genehmigungsgebühr${gen === 1 ? '' : 'en'} noch nicht abgerechnet`)
    liste.push({ projectId: p.id, name: text(p.name) || 'Unbenannt', kunde: text(s1.name), beginn, angebotNetto, fehlt, customerId: p.customer_id || null })
  }
  return liste.sort((a, b) => a.beginn.localeCompare(b.beginn))
}

export interface Cockpit {
  monat: string
  fakturiertMiete: number; fakturiertSonstige: number; fakturiert: number
  mieteFaellig: number
  erwartet: number
  potenzialOhneRechnung: number
}
/** Netto-Umsatz des Monats: Rechnungsdatum im Monat, ohne Stornos; Gutschriften werden abgezogen. */
export function baueCockpit(rechnungen: MonatsRechnung[], vorschlaege: MietVorschlag[], ohne: OhneRechnung[], heute: string): Cockpit {
  const { monat, erster, letzter } = monatsGrenzen(heute)
  let miete = 0, sonst = 0
  for (const r of rechnungen) {
    const d = text(r.invoice_date).slice(0, 10)
    if (!zaehlt(r) || d < erster || d > letzter) continue
    const netto = zahl(r.net_amount) * (r.invoice_type === 'gutschrift' ? -1 : 1)
    if (istVorhaltungsRechnung(r)) miete += netto; else sonst += netto
  }
  const mieteFaellig = runde(vorschlaege.reduce((s, x) => s + x.netto, 0))
  return {
    monat, fakturiertMiete: runde(miete), fakturiertSonstige: runde(sonst), fakturiert: runde(miete + sonst), mieteFaellig,
    erwartet: runde(miete + sonst + mieteFaellig),
    potenzialOhneRechnung: runde(ohne.reduce((s, x) => s + x.angebotNetto, 0)),
  }
}

/** Ab diesem Tag des Monats weist das Dashboard auf die Monatsabrechnung hin. */
export const HINWEIS_AB_TAG = 25
export const hinweisAktiv = (heute: string) => Number(heute.slice(8, 10)) >= HINWEIS_AB_TAG
