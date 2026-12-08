import { istIso } from '@/lib/miete'
import { parseBetrag } from '@/lib/eingangsrechnung'

// ============================================================
// SCAFFOLD OS – Fremdgeräte beim Lieferanten bestellen (z. B. Bauaufzug)
// Das Büro legt die Bestellung an der Baustelle an und gibt dem Lieferanten einen Link.
// Der Lieferant bestätigt ohne Konto und trägt Liefertermin, Gerätenummer und Preis selbst ein.
// Reine Logik ohne Datenbank.
// ============================================================

export type BestellStatus = 'angefragt' | 'bestaetigt' | 'abgelehnt' | 'storniert'
export const STATUS_TEXT: Record<BestellStatus, string> = { angefragt: 'Angefragt – wartet auf den Lieferanten', bestaetigt: 'Vom Lieferanten bestätigt', abgelehnt: 'Vom Lieferanten abgelehnt', storniert: 'Storniert' }
export const EINHEITEN = ['woche', 'monat', 'tag', 'pauschal'] as const
export type PreisEinheit = typeof EINHEITEN[number]
export const EINHEIT_TEXT: Record<PreisEinheit, string> = { woche: 'pro Woche', monat: 'pro Monat', tag: 'pro Tag', pauschal: 'pauschal' }
export const GUELTIG_TAGE = 60

export interface Bestellung {
  id: string; project_id: string; token: string; lieferant: string; geraet: string; menge: number
  wunsch_von: string; wunsch_bis: string | null; hinweis: string | null; status: BestellStatus
  antwort_von: string | null; antwort_am: string | null; liefertermin: string | null; geraete_nr: string | null
  preis_netto: number | null; preis_einheit: PreisEinheit | null; antwort_hinweis: string | null
  created_at: string; expires_at: string
}

const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '')

export interface BestellEingabe { lieferant: string; geraet: string; menge: number; wunsch_von: string; wunsch_bis: string | null; hinweis: string | null }
export function pruefeBestellung(b: Record<string, unknown>): { ok: true; werte: BestellEingabe } | { ok: false; fehler: string } {
  const lieferant = txt(b.lieferant, 200)
  if (!lieferant) return { ok: false, fehler: 'Bitte den Lieferanten angeben.' }
  const geraet = txt(b.geraet, 200)
  if (!geraet) return { ok: false, fehler: 'Bitte angeben, was bestellt wird (z. B. Bauaufzug 500 kg).' }
  const menge = b.menge === undefined || b.menge === null || b.menge === '' ? 1 : Number(b.menge)
  if (!Number.isInteger(menge) || menge < 1 || menge > 999) return { ok: false, fehler: 'Die Anzahl muss eine ganze Zahl ab 1 sein.' }
  const von = typeof b.wunsch_von === 'string' ? b.wunsch_von : ''
  if (!istIso(von)) return { ok: false, fehler: 'Bitte den gewünschten Liefertermin als Datum eintragen.' }
  const bis = typeof b.wunsch_bis === 'string' ? b.wunsch_bis : ''
  if (bis && !istIso(bis)) return { ok: false, fehler: 'Das Datum „voraussichtlich bis“ ist ungültig.' }
  if (bis && bis < von) return { ok: false, fehler: '„Voraussichtlich bis“ liegt vor dem Liefertermin.' }
  return { ok: true, werte: { lieferant, geraet, menge, wunsch_von: von, wunsch_bis: bis || null, hinweis: txt(b.hinweis, 1000) || null } }
}

export interface AntwortWerte { status: 'bestaetigt' | 'abgelehnt'; antwort_von: string; liefertermin: string | null; geraete_nr: string | null; preis_netto: number | null; preis_einheit: PreisEinheit | null; antwort_hinweis: string | null }
/** Antwort des Lieferanten. Bestätigung braucht Namen und Liefertermin; Ablehnung braucht Namen und einen kurzen Grund. */
export function pruefeAntwort(b: Record<string, unknown>): { ok: true; werte: AntwortWerte } | { ok: false; fehler: string } {
  const status = b.entscheidung
  if (status !== 'bestaetigt' && status !== 'abgelehnt') return { ok: false, fehler: 'Bitte bestätigen oder ablehnen.' }
  const name = txt(b.name, 120)
  if (name.length < 2) return { ok: false, fehler: 'Bitte Ihren Namen angeben.' }
  const hinweis = txt(b.hinweis, 1000) || null
  if (status === 'abgelehnt') {
    if (!hinweis) return { ok: false, fehler: 'Bitte kurz angeben, warum die Bestellung nicht möglich ist.' }
    return { ok: true, werte: { status, antwort_von: name, liefertermin: null, geraete_nr: null, preis_netto: null, preis_einheit: null, antwort_hinweis: hinweis } }
  }
  const termin = typeof b.liefertermin === 'string' ? b.liefertermin : ''
  if (!istIso(termin)) return { ok: false, fehler: 'Bitte den Liefertermin als Datum eintragen.' }
  let preis: number | null = null
  let einheit: PreisEinheit | null = null
  if (b.preis !== undefined && b.preis !== null && String(b.preis).trim() !== '') {
    preis = parseBetrag(b.preis)
    if (preis === null || preis < 0 || preis > 10_000_000) return { ok: false, fehler: 'Der Preis ist keine gültige Zahl.' }
    preis = Math.round(preis * 100) / 100
    einheit = (EINHEITEN as readonly unknown[]).includes(b.einheit) ? (b.einheit as PreisEinheit) : null
    if (!einheit) return { ok: false, fehler: 'Bitte angeben, worauf sich der Preis bezieht (pro Woche, pro Monat, pro Tag oder pauschal).' }
  }
  return { ok: true, werte: { status, antwort_von: name, liefertermin: termin, geraete_nr: txt(b.geraete_nr, 80) || null, preis_netto: preis, preis_einheit: einheit, antwort_hinweis: hinweis } }
}

export type LinkZustand = 'offen' | 'beantwortet' | 'storniert' | 'abgelaufen'
/** Was der Lieferant über den Link noch tun kann. Eine Bestätigung darf er bis zum Ablauf korrigieren. */
export function linkZustand(b: Pick<Bestellung, 'status' | 'expires_at'>, jetzt: Date = new Date()): LinkZustand {
  if (b.status === 'storniert') return 'storniert'
  const ende = new Date(b.expires_at).getTime()
  if (!Number.isFinite(ende) || ende <= jetzt.getTime()) return 'abgelaufen'
  return b.status === 'angefragt' ? 'offen' : 'beantwortet'
}
export const darfAntworten = (z: LinkZustand) => z === 'offen' || z === 'beantwortet'

/** Was der Lieferant sieht: nur die Bestellung, die Lieferadresse und den Besteller; kein Kundenname, keine internen Nummern. */
export function oeffentlicheSicht(b: Bestellung, adresse: string | null, firma: { name: string | null; ort: string | null; telefon: string | null }, jetzt: Date = new Date()) {
  return {
    zustand: linkZustand(b, jetzt),
    bestellung: { geraet: b.geraet, menge: b.menge, wunsch_von: b.wunsch_von, wunsch_bis: b.wunsch_bis, hinweis: b.hinweis, lieferadresse: adresse },
    besteller: firma,
    antwort: b.status === 'angefragt' ? null : { status: b.status, antwort_von: b.antwort_von, antwort_am: b.antwort_am, liefertermin: b.liefertermin, geraete_nr: b.geraete_nr, preis_netto: b.preis_netto, preis_einheit: b.preis_einheit, antwort_hinweis: b.antwort_hinweis },
    gueltigBis: b.expires_at,
  }
}

export function preisText(b: Pick<Bestellung, 'preis_netto' | 'preis_einheit'>): string {
  if (b.preis_netto === null || b.preis_netto === undefined) return 'kein Preis angegeben'
  const eur = Number(b.preis_netto).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${eur} € netto ${b.preis_einheit ? EINHEIT_TEXT[b.preis_einheit] : ''}`.trim()
}

/** Vorbelegung der externen Rechnung aus einer bestätigten Bestellung: Lieferant und eine Notiz mit Gerät, Gerätenummer und zugesagtem Preis. Beträge trägt das Büro von der Rechnung ein. */
export function rechnungVorbelegung(b: Pick<Bestellung, 'lieferant' | 'geraet' | 'menge' | 'geraete_nr' | 'preis_netto' | 'preis_einheit'>): { lieferant: string; notiz: string } {
  const teile = [`${b.menge} × ${b.geraet}`, b.geraete_nr ? `Gerät ${b.geraete_nr}` : '', b.preis_netto !== null && b.preis_netto !== undefined ? `zugesagt ${preisText(b)}` : '']
  return { lieferant: b.lieferant, notiz: teile.filter(Boolean).join(', ') }
}

// ---------- Übersicht über alle Baustellen ----------
export const STATUS_REIHE: readonly BestellStatus[] = ['angefragt', 'bestaetigt', 'abgelehnt', 'storniert']
export const STATUS_KURZ: Record<BestellStatus, string> = { angefragt: 'Angefragt', bestaetigt: 'Bestätigt', abgelehnt: 'Abgelehnt', storniert: 'Storniert' }
export function zaehleStatus(liste: Pick<Bestellung, 'status'>[]): Record<BestellStatus, number> {
  const z: Record<BestellStatus, number> = { angefragt: 0, bestaetigt: 0, abgelehnt: 0, storniert: 0 }
  for (const b of liste) if (b.status in z) z[b.status]++
  return z
}
/** Reihenfolge der Übersicht: zuerst, was noch auf den Lieferanten wartet, dann nach gewünschtem Liefertermin (frühester oben). */
export function sortiereUebersicht<T extends Pick<Bestellung, 'status' | 'wunsch_von'>>(liste: T[]): T[] {
  const rang = (s: BestellStatus) => STATUS_REIHE.indexOf(s)
  return [...liste].sort((a, b) => rang(a.status) - rang(b.status) || a.wunsch_von.localeCompare(b.wunsch_von))
}
